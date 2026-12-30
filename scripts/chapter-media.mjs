import {spawn} from 'node:child_process';
import {checkJpeg} from '../src/lib/reel-size.mjs';
import {CutError, fps, captureScale, matchesProbe} from '../src/lib/chapter-record.mjs';
import {checkState} from './chapter-studio.mjs';

// Always observe close (including spawn failure), consume diagnostics without logging
// them, and keep a kill handler installed until the child and its pipes have closed.
function start(program, args, {signal, stop}) {
  signal.throwIfAborted();
  const reading = program === 'ffprobe';
  const child = spawn(program, args, {windowsHide: true, shell: false,
    stdio: reading ? ['ignore', 'pipe', 'pipe'] : ['pipe', 'ignore', 'pipe']});
  let output = '';
  let diagnostic = false;
  let closed = false;
  const kill = () => {
    if (!closed && child.pid && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  };
  const fail = () => stop(new CutError(`${program} process or pipe failed`));
  const timer = setTimeout(() => stop(new CutError(`${program} timeout`)), reading ? 60_000 : 900_000);
  const done = new Promise(resolve => {
    child.once('close', code => {
      closed = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', kill);
      resolve({ok: code === 0 && !diagnostic, output});
    });
  });
  signal.addEventListener('abort', kill, {once: true});
  child.on('error', fail);
  // A failed spawn can leave stdio handles unset before the error event.
  child.stderr?.on('error', fail);
  child.stderr?.on('data', () => { diagnostic = true; });
  child.stdout?.on('error', fail);
  child.stdout?.setEncoding('utf8').on('data', text => {
    if (output.length + text.length > 65536) fail();
    else output += text;
  });
  child.stdin?.on('error', fail); // EPIPE can arrive independently of write callbacks.
  return {input: child.stdin, kill, done};
}

export async function probe(file, frames, job) {
  const child = start('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov',
    '-threads', '1', '-count_frames', '-show_entries',
    'stream=codec_name,width,height,pix_fmt,color_range,avg_frame_rate,nb_read_frames,nb_frames',
    '-of', 'json', file], job);
  const {ok, output} = await child.done;
  job.signal.throwIfAborted();
  return ok && matchesProbe(output, frames);
}

// First try the direct worker seek. A long jump between independent reels
// may still have the previous compositor pose on the first animation frame.
// Recreate the reference's approach once, and require the exact same digest.
// A control mismatch or a persistent pose difference is always fatal.
export async function seekForCapture(page, frame, expected) {
  const actual = await page.seek(frame, !!expected);
  if (!expected) return;
  if (actual.camera !== expected.camera && actual.controls === expected.controls && frame > 0) {
    await page.seek(frame - 1);
    const settled = await page.seek(frame, true);
    checkState(expected, settled, frame);
    console.warn('Recovered reference pose at frame ' + frame);
    return;
  }
  checkState(expected, actual, frame);
}

export async function encode(file, chunk, page, references, job) {
  const child = start('ffmpeg', ['-nostdin', '-loglevel', 'error', '-xerror', '-n',
    '-protocol_whitelist', 'pipe', '-threads', '1', '-f', 'image2pipe', '-framerate', String(fps),
    '-vcodec', 'mjpeg', '-i', 'pipe:0', '-an',
    // Chrome JPEG uses full-range JPEG/601 samples. Convert the samples, not just
    // the range flag, then signal the matching HD matrix and range in the bitstream.
    '-vf', 'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
    '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p',
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-video_track_timescale', '90000',
    '-f', 'mp4', file], job);
  try {
    for (const {frame, repeat} of chunk.runs) {
      job.signal.throwIfAborted();
      await seekForCapture(page, frame, references.get(frame));
      const bytes = await page.capture();
      checkJpeg(bytes,1280*captureScale,720*captureScale);
      for (let i = 0; i < repeat; i++) {
        job.signal.throwIfAborted();
        // One outstanding write: backpressure with no drain/exit race.
        await new Promise((resolve, reject) => {
          child.input.write(bytes, error => error ? reject(new CutError('Encoder write failed')) : resolve());
        });
      }
    }
    child.input.end();
    if (!(await child.done).ok) throw new CutError('Encoder exited unsuccessfully');
  } finally {
    child.kill();
    await child.done;
  }
}
