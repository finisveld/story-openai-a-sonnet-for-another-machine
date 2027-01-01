// PowerShell: $env:RUN_CHAPTER_FFMPEG='1'; node --test tests/finish-chapter.ffmpeg.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {muxChapter} from '../scripts/chapter-mux.mjs';
import {cutRequest} from '../src/lib/chapter-finish.mjs';
import {chapterSheet} from '../src/lib/film-sheet.mjs';
import {asVtt} from '../src/lib/caption-press.mjs';

const skip = process.env.RUN_CHAPTER_FFMPEG === '1' ? false : 'Set RUN_CHAPTER_FFMPEG=1 to run ffmpeg and ffprobe';

for (const [lang, iso, titles] of [
  ['zh', 'zho', ['第一章：校舍', '第二章：老师']],
  ['en', 'eng', ['The Schoolhouse', 'The Teacher']],
]) {
  test(`offline MP4: both ${lang} QT chapter titles survive with optional subtitles`, {skip}, async t => {
    const work = mkdtempSync(join(tmpdir(), 'chapter-mux-'));
    t.after(() => rmSync(work, {recursive: true, force: true, maxRetries: 3}));

    // One 12-frame black H.264 reel and exactly 19200 silent stereo frames.
    // Only the two finite lavfi sources feed this fixture; no project media.
    const silence = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-n',
      '-f', 'lavfi', '-i', 'color=c=black:s=1280x720:r=30:d=0.4',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=0.4',
      '-map', '0:v:0', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads:v', '1',
      '-pix_fmt', 'yuv420p', '-video_track_timescale', '90000', 'reel-0.mp4',
      '-map', '1:a:0', '-c:a', 'pcm_f32le', '-f', 'f32le', 'pipe:1'],
    {cwd: work, windowsHide: true});
    assert.equal(silence.length, 19200 * 2 * 4);

    const sheet = chapterSheet(titles.map((id, i) => ({id, ms: i * 200})), 400, 30);
    const captions = asVtt(titles.map((text, i) => ({start: i * 200, end: (i + 1) * 200, text})));
    const {report, subtitle} = await muxChapter(work, {
      format: {width:1280, height:720},
      request: cutRequest([lang, 'schoolhouse', 'teacher']), reelCount: 1, sheet, captions, pcm: [silence],
    });

    assert.equal(readFileSync(subtitle, 'utf8'), captions);
    // Inspect the final probe, after optionalCaptions. The missing-QT-track
    // regression fell back to untitled 1/10000000 Nero chapters on FFmpeg 9.
    assert.deepEqual(report.chapters.map(c => [c.tags?.title, c.time_base, c.start, c.end]), [
      [titles[0], '1/48000', 0, 9600], [titles[1], '1/48000', 9600, 19200],
    ]);
    const subtitles = report.streams.filter(s => s.codec_type === 'subtitle');
    assert.deepEqual(subtitles.map(s => [s.codec_name, s.tags?.language, s.disposition?.default]),
      [['mov_text', iso, 0]]);
  });
}
