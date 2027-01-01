// Exercise real chapter boundaries without editing the portable or shipping a recording.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { analyze, compare, openSession } from '@finisveld/web-film';
import film from '../web-film.config.mjs';
import { digest } from './studio-clock.mjs';
import { prepareCanvas } from '../src/lib/film-format.mjs';

const ids = ['ident', 'textbook', 'lake-year'];
const variant = 'en-full';
const quality = 'preview';
process.env.SEEK2MP4_GPU_RASTER ??= '0';
const project = await film({ variant, quality });
const { shots, reader, viewport, fps } = project;
const html = readFileSync(project.entry, 'utf8');
const raw = resolve(process.env.SONNET_READERS || '.web-film/editions', 'sonnet-reader-en.html');
const temp = mkdtempSync(resolve('.web-film', 'scope-'));
const browser = await chromium.launch(
  process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'chrome' }
);
const summary = {};
const stats = (film) => analyze(film, {}, { quality, encoder: 'x264' }).blocks;
const sampleFrames = ids.flatMap((id) => {
  const { start, end } = shots.find((s) => s.id === id);
  return [start - 1, start, Math.floor((start + end) / 2), end - 1, end];
});
const density = project.width / viewport.width;
const pageUrl = (file) => pathToFileURL(file).href + '?studio';
async function source(file, frames) {
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: viewport.width, height: viewport.height },
    offline: true,
    deviceScaleFactor: 1,
  });
  page.on('pageerror', (e) => errors.push(e.message));
  // Compare the two independent recording paths, including their own raster setup.
  if (file === raw) await prepareCanvas(page, density);
  const start = performance.now();
  try {
    await page.goto(pageUrl(file));
    const measured = await page.evaluate(async (ids) => {
      await document.fonts.ready;
      await Promise.all(
        Array.from(document.images, (img) => {
          img.loading = 'eager';
          return img.decode();
        })
      );
      const duration = await window.sonnetDirectorFrame(0);
      const { holds } = window.sonnetTiming();
      const boxes = ids.map((id) => {
        const section = document.getElementById(id);
        const text = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
        const rects = [];
        while (text.nextNode()) {
          if (!text.currentNode.textContent.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(text.currentNode);
          rects.push(Array.from(range.getClientRects(), (r) => [r.left, r.top, r.width, r.height]));
        }
        return rects;
      });
      const images = Array.from(document.images, (img) => ({
        width: img.naturalWidth,
        height: img.naturalHeight,
        owner: img.closest('section[id]')?.id,
        key: img.src.length + '-' + img.src.slice(0, 160),
      }));
      return { duration, holds, marks: window.sonnetChapters(), boxes, images };
    }, ids);
    const setupMs = Math.round(performance.now() - start);
    const poses = {};
    for (const frame of frames) {
      const camera = await page.evaluate(
        async (ms) => {
          await window.sonnetDirectorFrame(ms);
          await window.sonnetDirectorFrame(ms, true);
          return [window.scrollX, window.scrollY];
        },
        (frame * 1000) / fps
      );
      const hash = digest(await page.screenshot());
      const pose = JSON.stringify([camera, hash]);
      if (poses[frame]) assert.equal(pose, poses[frame], 'Reverse seek at frame ' + frame);
      poses[frame] = pose;
    }
    assert.deepEqual(errors, []);
    return { measured, poses, setupMs, elapsedMs: Math.round(performance.now() - start) };
  } finally {
    await page.close();
  }
}
// An experimental document keeps measured image dimensions. It never supplies a release render.
function neighborHost(images) {
  const keep = new Set();
  for (const id of ids) {
    const at = shots.findIndex((s) => s.id === id);
    for (const s of shots.slice(Math.max(0, at - 1), at + 2)) keep.add(s.id);
  }
  // The director creates additional image nodes. Match the source bytes, never DOM order.
  const smaller = html.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = tag.match(/src="(data:image\/[^"]+)"/)?.[1];
    if (!src) return tag;
    const matches = images.filter((img) => img.key === src.length + '-' + src.slice(0, 160));
    if (!matches.length || matches.some(({ owner }) => !owner || keep.has(owner))) return tag;
    const { width, height } = matches[0];
    const box =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '"></svg>';
    return tag.replace(
      /src="data:image\/[^"]+"/,
      'src="data:image/svg+xml;base64,' + Buffer.from(box).toString('base64') + '"'
    );
  });
  const path = join(temp, 'neighbors.html');
  writeFileSync(path, smaller);
  return { path, bytes: Buffer.byteLength(smaller) };
}

try {
  const unique = [...new Set(sampleFrames)];
  const rawReader = await source(raw, unique);
  const stage = await source(project.entry, [...unique, ...unique.toReversed()]);
  for (const key of ['duration', 'marks', 'holds', 'boxes']) {
    assert.equal(
      digest(JSON.stringify(stage.measured[key])),
      digest(JSON.stringify(rawReader.measured[key])),
      'Reference ' + key + ' changed'
    );
  }
  const differences = (a, b) => unique.filter((f) => a.poses[f] !== b.poses[f]);
  const changed = differences(rawReader, stage);
  console.log('Reference check', unique.length, 'poses, differing frames', changed);
  assert.deepEqual(changed, []);
  summary.reference = { poses: unique.length, reverse: unique.length, setupMs: stage.setupMs };
  const smaller = neighborHost(stage.measured.images);
  const trial = await source(smaller.path, [...unique, ...unique.toReversed()]);
  const same = ['duration', 'marks', 'holds', 'boxes'].every(
    (key) => JSON.stringify(trial.measured[key]) === JSON.stringify(stage.measured[key])
  );
  summary.neighbors = {
    fullBytes: Buffer.byteLength(html),
    trialBytes: smaller.bytes,
    identicalLayout: same,
    differingFrames: differences(stage, trial),
    setupMs: trial.setupMs,
  };
  console.log('Neighbor experiment', summary.neighbors);
  if (process.argv.includes('--video')) {
    // Neither temporary document may populate production objects or advance proof history.
    const options = { quality, encoder: process.env.SONNET_ENCODER || 'auto' };
    const original = openSession(project, options);
    const reduced = openSession({ ...project, entry: smaller.path, reader: undefined }, options);
    summary.video = {};
    try {
      for (const id of ids) {
        const selection = { shot: id, handles: fps, incremental: false, dense: true };
        const before = await original.render({ ...selection, output: join(temp, id + '-before.mp4') });
        const after = await reduced.render({ ...selection, output: join(temp, id + '-after.mp4') });
        const comparison = compare(before.output, after.output, before.outputFrames, before.start);
        summary.video[id] = { comparison, fullMs: before.elapsedMs, trialMs: after.elapsedMs };
        console.log(id, summary.video[id]);
        assert.ok(comparison.exact, 'The experimental host changed ' + id);
      }
    } finally {
      try {
        await original.close();
      } finally {
        await reduced.close();
      }
    }
  }
  if (process.argv.includes('--benchmark')) {
    const runs = [];
    for (let i = 0; i < 3; i++) {
      const row = {};
      for (const key of i % 2 ? ['neighbors', 'full'] : ['full', 'neighbors']) {
        const check = await source(key === 'full' ? project.entry : smaller.path, unique);
        assert.deepEqual(differences(stage, check), [], 'Experimental page changed the reference');
        row[key] = { setupMs: check.setupMs, elapsedMs: check.elapsedMs };
      }
      runs.push(row);
      console.log('Trial', i + 1, row);
    }
    summary.trials = runs;
  }

  const original = stats(project);
  for (const id of ids) {
    const i = shots.findIndex((s) => s.id === id);
    const slot = reader.regions.find(
      (r) => r.id === id && r.kind === 'text' && /[a-zA-Z]/.test(html.slice(r.start, r.end))
    );
    assert.ok(slot, 'No measured text for ' + id);
    const text = html.slice(slot.start, slot.end).replace(/[a-zA-Z]/, (ch) => (ch === 'W' ? 'V' : 'W'));
    const replacement = html.slice(0, slot.start) + text + html.slice(slot.end);
    const entry = join(temp, id + '.html');
    writeFileSync(entry, replacement);
    const blocks = stats({ ...project, entry, reader: { ...reader, source: digest(replacement) } });
    const changed = [
      ...new Set(blocks.filter((b, i) => b.action !== original[i].action).map((b) => b.shots[0])),
    ];
    assert.deepEqual(
      changed,
      shots.slice(Math.max(0, i - 1), i + 2).map((s) => s.id)
    );
    summary[id] = changed;
  }
  const measured = structuredClone(project);
  const heights = measured.reader.layout.heights;
  heights[0] = (heights[0] ?? 0) + 1;
  assert.ok(stats(measured).every((b, i) => b.action !== original[i].action));
  summary.layoutChangedBlocks = original.length;
  console.log(JSON.stringify(summary));
} finally {
  await browser.close();
  rmSync(temp, { recursive: true, force: true });
}
