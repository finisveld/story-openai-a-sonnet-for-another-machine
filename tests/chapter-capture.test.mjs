// Opt-in offline smoke test. Does not read or modify any production render.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {openStudio, checkState, stageReader} from '../scripts/chapter-studio.mjs';
import {picture} from '../src/lib/film-format.mjs';
import {encode, probe} from '../scripts/chapter-media.mjs';

test('studio stages only the exact reader bytes at a private file: URL', () => {
  const bytes = Buffer.from('<!doctype html>\r\n验');
  for (const unsafe of ['../sonnet-reader.html', 'c:\\sonnet-reader.html', 'other.html']) {
    assert.throws(() => stageReader(unsafe, bytes), /Invalid studio snapshot/);
  }
  const copy = stageReader('sonnet-reader-en.html', bytes);
  const url = new URL(copy.url);
  const path = fileURLToPath(url);
  const dir = dirname(path);
  try {
    assert.equal(url.protocol, 'file:');
    assert.equal(url.search, '?studio');
    assert.deepEqual(readdirSync(dir), ['sonnet-reader-en.html']);
    assert.deepEqual(readFileSync(path), bytes);
    writeFileSync(path, 'changed');
    assert.throws(copy.verify, /snapshot changed/);
    writeFileSync(path, bytes);
    const saved = join(dir, 'original');
    renameSync(path, saved);
    try {
      writeFileSync(path, 'replacement', {flag: 'wx'});
      assert.throws(copy.verify, /location changed/);
      assert.throws(copy.cleanup, /location changed/);
      assert.equal(readFileSync(path, 'utf8'), 'replacement');
    } finally {
      unlinkSync(path);
      renameSync(saved, path);
    }
    copy.verify();
  } finally {
    copy.cleanup();
  }
  assert.equal(existsSync(dir), false);
});

function fixture(cssURL) {
  const columns = 128 * picture.scale;
  const stripes = Array.from({length: columns / 2}, (_, i) => `M${2 * i} 0h1v32h-1z`).join('');
  return Buffer.from(`<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="${cssURL}">
<div id="register"><nav><a href="#start"><span>Start</span></a></nav></div>
<main id="camera"><input type="checkbox" id="box"></main>
<div class="class-trip" style="position:absolute;top:150vh"><input type="checkbox"></div>
<div style="position:absolute;top:120px;overflow:hidden;height:16px;width:120px">
  <div class="class-trip" style="position:relative;top:48px"><input type="checkbox"></div>
</div>
<div style="position:fixed;top:520px;left:0;width:1200px;height:160px;
  background:linear-gradient(to right,black 0 400px,#808080 400px 800px,white 800px)"></div>
<svg style="position:absolute;top:360px;left:128px" width="128" height="32"
     viewBox="0 0 ${columns} 32" preserveAspectRatio="none"><path d="${stripes}"/></svg>
<canvas style="position:absolute;top:400px;left:128px;width:128px;height:32px"></canvas>
<script>
  const chart = document.querySelector('canvas');
  chart.width = 128 * window.sonnetRasterScale;
  chart.height = 32 * window.sonnetRasterScale;
  const ink = chart.getContext('2d');
  for (let x = 0; x < chart.width; x += 2) ink.fillRect(x, 0, 1, chart.height);
  if (location.protocol !== 'file:' || !new URLSearchParams(location.search).has('studio')) throw new TypeError();
  if (getComputedStyle(document.documentElement).getPropertyValue('--cross-file')) throw new RangeError();
  window.sonnetTiming = () => ({durationMs: 400, epoch: 0, events: [], holds: []});
  window.sonnetChapters = () => [{id: 'start', ms: 0}];
  window.sonnetDirectorFrame = ms => {
    if (ms >= 300) throw new TypeError('do not log this message');
    document.getElementById('camera').style.transform = 'translateX(' + (ms >= 100 ? 50 : 0) + 'px)';
    document.getElementById('box').checked = ms >= 200;
    // Visiting frame 3 leaves stale poses/controls at frame 6. The direct seek
    // on a fresh worker must still match the sequential reference.
    if (ms >= 100 && ms < 200) for (const trip of document.querySelectorAll('.class-trip')) {
      trip.style.transform = 'translateX(20px)';
      trip.querySelector('input').checked = true;
    }
  };
</script>`);
}

function checkPicture(file) {
  // Inspect the decoded Y plane without a second range conversion. Retagging
  // full samples as TV (or converting twice) must fail even if ffprobe says tv.
  const decoded = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file',
    '-f', 'mov', '-i', file, '-frames:v', '1', '-threads', '1', '-pix_fmt', 'yuv420p',
    '-f', 'rawvideo', 'pipe:1'], {shell: false, windowsHide: true, timeout: 15_000,
    killSignal: 'SIGKILL', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore']});
  assert.equal(decoded.status, 0);
  assert.equal(decoded.stdout.length, picture.width * picture.height * 3 / 2);
  for (const [x, expected] of [[200, 16], [600, 126], [1000, 235]]) {
    const value = decoded.stdout[(600 * picture.width + x) * picture.scale];
    assert.ok(Math.abs(value - expected) <= 4, `Expected Y near ${expected}, got ${value}`);
  }
  // Each line pair occupies exactly two output pixels. An enlarged HD raster
  // can have the right dimensions but cannot resolve the alternating values.
  for (const [kind, y] of [['SVG', 376], ['canvas', 416]]) {
    const start = (y * picture.width + 128) * picture.scale;
    const strip = decoded.stdout.subarray(start + 16, start + 112 * picture.scale);
    let contrast = 0;
    for (let x = 0; x < strip.length; x += 2) contrast += strip[x + 1] - strip[x];
    assert.ok(contrast / (strip.length / 2) > 160, `Lost single-pixel detail in ${kind}`);
  }
}

test('isolated studio, matched poses, native detail, TV range and JS redaction', {
  skip: process.env.CHAPTER_CAPTURE_SMOKE === '1' ? false : 'set CHAPTER_CAPTURE_SMOKE=1 for Chrome + FFmpeg',
  timeout: 120_000,
}, async t => {
  const folder = mkdtempSync(join(tmpdir(), 'chapter-smoke-'));
  const controller = new AbortController();
  const job = {signal: controller.signal, stop: error => controller.abort(error)};
  const css = join(folder, 'outside.css');
  t.after(() => {
    for (const path of [css, join(folder, 'sample.mp4'), join(folder, 'bad.part.mp4')]) {
      if (existsSync(path)) unlinkSync(path);
    }
    rmdirSync(folder);
  });
  writeFileSync(css, ':root{--cross-file:loaded}', {flag: 'wx'});
  const html = fixture(pathToFileURL(css).href);
  const studio = await openStudio('sonnet-reader.html', html, job.signal, job.stop);
  try {
    const reference = await studio.visit('reference');
    const at0 = await reference.seek(0, true);
    const at3 = await reference.seek(3, true);
    const at6 = await reference.seek(6, true);
    assert.throws(() => checkState(at0, at3, 3), /Camera mismatch/);
    assert.throws(() => checkState(at3, at6, 6), /Form mismatch/);
    const worker = await studio.visit('worker');
    assert.deepEqual(worker.timing, reference.timing);
    checkState(at6, await worker.seek(6, true), 6);
    checkState(at0, await worker.seek(0, true), 0);
    await reference.close();
    let captures = 0;
    const page = {...worker, capture() { captures++; return worker.capture(); }};
    const file = join(folder, 'sample.mp4');
    const chunk = {start: 3, end: 9, runs: [{frame: 3, repeat: 3}, {frame: 6, repeat: 3}]};
    await encode(file, chunk, page, new Map([[3, at3], [6, at6]]), job);
    assert.equal(captures, 2);
    assert.ok(await probe(file, 6, job));
    checkPicture(file);
    assert.equal(await probe(file, 5, job), false);
    // Fault inside an active encoder: the promise must reject *after* child close.
    await assert.rejects(encode(join(folder, 'bad.part.mp4'), {runs: [{frame: 9, repeat: 1}]},
      page, new Map(), job), error => /^Page JS TypeError /.test(error.message)
        && !error.message.includes('do not log'));
  } finally {
    await studio.close();
  }
});
