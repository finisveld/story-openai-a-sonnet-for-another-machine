import {FPS, RATE} from './chapter-finish.mjs';

function ratio(value) {
  const [n, d] = String(value).split('/').map(Number);
  if (!(n > 0 && d > 0 && Number.isFinite(n / d))) throw Error('Invalid media time base');
  return n / d;
}

function near(actual, expected, tolerance) {
  return Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;
}

function videoInfo(streams, countField) {
  const videos = streams.filter(s => s.codec_type === 'video');
  const v = videos[0];
  const frames = Number(v?.[countField]);
  if (videos.length !== 1 || !v.codec_name || !v.pix_fmt || ![720,1080,2160].includes(v.height) || v.width*9!==v.height*16 ||
      v.start_pts !== 0 || ratio(v.avg_frame_rate) !== FPS || !Number.isSafeInteger(frames) || frames <= 0 ||
      (v.nb_frames != null && Number(v.nb_frames) !== frames) ||
      !near(v.duration_ts * ratio(v.time_base), frames / FPS, 1e-6)) {
    throw Error('Expected one complete 16:9 video at 720p, 1080p or 2160p, 30fps starting at zero. Found '+JSON.stringify({count:videos.length,frames,width:v?.width,height:v?.height,start:v?.start_pts,rate:v?.avg_frame_rate,declared:v?.nb_frames,ticks:v?.duration_ts,clock:v?.time_base}));
  }
  return {v, frames};
}

// The concat demuxer otherwise uses container durations, which may each be
// rounded to milliseconds. Round cumulative frame positions to microseconds.
export function concatReels(probes, expectedFrames) {
  let total = 0;
  let timeUs = 0;
  let format;
  const lines = ['ffconcat version 1.0'];
  for (const [i, {streams}] of probes.entries()) {
    const {v, frames} = videoInfo(streams, 'nb_read_packets');
    format ??= v;
    if (streams.length !== 1 || v.codec_name !== format.codec_name ||
        v.width!==format.width || v.height!==format.height || v.pix_fmt !== format.pix_fmt || v.time_base !== format.time_base) throw Error('Incompatible video reels');
    total += frames;
    const nextUs = Math.round(total * 1e6 / FPS);
    lines.push(`file reel-${i}.mp4`, `duration ${((nextUs - timeUs) / 1e6).toFixed(6)}`);
    timeUs = nextUs;
  }
  if (!format || total !== expectedFrames) throw Error(`Expected ${expectedFrames} reel frames, found ${total}`);
  return {list: lines.join('\n') + '\n', codec: format.codec_name};
}

export function checkMovie({streams, chapters}, sheet, codec, iso, captionCount=1) {
  const {v, frames} = videoInfo(streams, 'nb_read_frames');
  if (frames !== sheet.frames || v.codec_name !== codec) throw Error('Output video mismatch');
  const audio = streams.filter(s => s.codec_type === 'audio');
  const a = audio[0];
  // AAC packets can include priming/padding. The presented MP4 stream, on
  // the 48 kHz edit-list clock, must still have exactly 1600 samples/frame.
  if (audio.length !== 1 || a.codec_name !== 'aac' || a.channels !== 2 || Number(a.sample_rate) !== RATE ||
      a.start_pts !== 0 || !(Number(a.nb_read_frames) > 0) ||
      a.time_base !== `1/${RATE}` || Number(a.duration_ts) !== frames * (RATE / FPS)) {
    throw Error('Output audio format or duration mismatch');
  }
  const subs = streams.filter(s => s.codec_type === 'subtitle');
  if (subs.length !== captionCount || subs.some(sub=>sub.codec_name !== 'mov_text' ||
      sub.tags?.language !== iso || sub.disposition?.default !== 0))
    throw Error('Expected optional localized subtitle tracks');
  if (chapters?.length !== sheet.chapters.length) throw Error('Output chapter count mismatch');
  for (const [i, expected] of sheet.chapters.entries()) {
    const chapter = chapters[i];
    const unit = ratio(chapter.time_base);
    // Compare in seconds: the QT chapter track can use the movie clock
    // (1/48000 here); allow 1 ms rounding for coarser muxer time bases.
    if (chapter.tags?.title !== expected.ids[0].replace(/\r\n?/g, '\n') ||
        !near(chapter.start * unit, expected.start / FPS, 0.001001) ||
        !near(chapter.end * unit, expected.end / FPS, 0.001001)) throw Error(`Output chapter ${i} mismatch`);
  }
}
