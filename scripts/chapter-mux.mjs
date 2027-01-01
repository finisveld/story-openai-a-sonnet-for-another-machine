import {execFileSync, spawn} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {RATE} from '../src/lib/chapter-finish.mjs';
import {concatReels, checkMovie} from '../src/lib/chapter-media.mjs';
import {optionalCaptions} from './optional-captions.mjs';
import {checkFormat, picture} from '../src/lib/film-format.mjs';

const fileOnly = ['-protocol_whitelist', 'file'];

function probe(cwd, file, final = false) {
  const entries = 'stream=codec_type,codec_name,pix_fmt,width,height,time_base,start_pts,duration_ts,' +
    'avg_frame_rate,nb_frames,nb_read_packets,nb_read_frames,sample_rate,channels' +
    (final ? ':stream_disposition=default:stream_tags=language:chapter=time_base,start,end:chapter_tags=title' : '');
  return JSON.parse(execFileSync('ffprobe', ['-v', 'error', ...fileOnly, '-f', 'mov', '-threads', '4',
    final ? '-count_frames' : '-count_packets', '-show_entries', entries, '-of', 'json', file],
  {cwd, windowsHide: true, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024}));
}

async function mux(cwd, {iso, lang, title, captionLabel}, pcm, narration) {
  const audio = narration ? [...fileOnly,'-f','mov','-i',narration.audio]
    : ['-f','f32le','-ar',String(RATE),'-ac','2','-i','pipe:0'];
  const dialogue = narration ? [...fileOnly,'-f','webvtt','-i',narration.subtitles] : [];
  const tracks = narration ? ['-map','4:s:0','-disposition:s:1','0','-metadata:s:s:1','language='+iso,
    '-metadata:s:s:1','handler_name='+narration.label,'-metadata:s:a:0','language='+iso] : [];
  const child = spawn('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-n',
    ...fileOnly, '-f', 'concat', '-safe', '1', '-i', 'reels.ffconcat',
    ...audio,
    ...fileOnly, '-f', 'ffmetadata', '-i', 'chapters.ffmetadata',
    ...fileOnly, '-f', 'webvtt', '-i', 'titles.vtt',
    ...dialogue,
    // Keep automatic metadata copying: disabling it loses QT chapter titles on FFmpeg 9.0.1.
    '-map', '0:v:0', '-map', '1:a:0', '-map', '3:s:0', '-map_chapters', '2',
    ...tracks, '-c:v', 'copy', '-video_track_timescale', '90000',
    ...(narration ? ['-c:a','copy'] : ['-c:a','aac','-b:a','192k']),
    '-c:s', 'mov_text', '-disposition:s:0', '0', '-metadata:s:s:0', `language=${iso}`,
    '-metadata:s:v:0', `language=${iso}`, '-metadata:s:s:0', `handler_name=${captionLabel ?? (lang === 'en' ? 'Chapter titles' : '章节标题')}`,
    ...(title ? ['-metadata', 'title=' + title] : []),
    '-movie_timescale', String(RATE), '-use_editlist', '1', '-movflags', '+faststart', 'movie.mp4'],
  {cwd, windowsHide: true, stdio: ['pipe', 'ignore', 'inherit']});
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => code === 0 ? resolve() : reject(Error(`ffmpeg failed: ${signal ?? code}`)));
  });
  try {
    if (narration) {
      child.stdin.end();
      await exit;
    } else {
      await Promise.all([pipeline(pcm, child.stdin), exit]);
    }
  } catch (err) {
    child.kill();
    await exit.catch(() => {});
    throw err;
  }
}

export async function muxChapter(work, {request, reelCount, sheet, captions, pcm, format=picture, narration}) {
  if (Boolean(pcm) === Boolean(narration)) throw Error('Choose one sound source');
  const probes = Array.from({length: reelCount}, (_, i) => probe(work, `reel-${i}.mp4`));
  const reels = concatReels(probes, sheet.frames);
  checkFormat(probes[0].streams[0],format);
  writeFileSync(join(work, 'reels.ffconcat'), reels.list);
  writeFileSync(join(work, 'chapters.ffmetadata'), sheet.metadata);
  const subtitle = join(work, 'titles.vtt');
  writeFileSync(subtitle, captions, {flag: 'wx'});
  await mux(work, request, pcm, narration);
  const movie = join(work, 'movie.mp4');
  const captionCount = narration ? 2 : 1;
  optionalCaptions(movie,captionCount);
  const report = probe(work, 'movie.mp4', true);
  checkMovie(report, sheet, reels.codec, request.iso,captionCount);
  checkFormat(report.streams.find(s=>s.codec_type==='video'),format);
  return {movie, report, subtitle};
}
