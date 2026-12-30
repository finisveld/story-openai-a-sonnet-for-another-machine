// Run from any directory: node tests/class-scenes.mjs --help
import { access, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  blockedControls, frameIssues, inventory, linkIssues, motionState, orderIssues, plan, samplingPlan, settingsOverlaps, studioIssues, traceTravel,
} from './class-scenes-support.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, '.checks', 'class-scenes');
const reader = lang => join(root, '.renders', `sonnet-reader${lang === 'en' ? '-en' : ''}.html`);
const usage = `node tests/class-scenes.mjs [--lang zh,en] [--viewport 1280x720,390x844,320x568]
  [--mode scroll,reduced,studio] [--motion NAME[,NAME...]]
Defaults: both readers, the three sizes above, all modes, all scenes. --reduced-motion selects --mode reduced.
Opt-in: --viewport 568x320,768x1024 (landscape phone, portrait tablet).
Below 320px wide or 535px high, scroll checks the static layout. Studio travel is unsupported there:
  node tests/class-scenes.mjs --viewport 568x320 --mode scroll,reduced
Example: node tests/class-scenes.mjs --lang=en --viewport=320x568 --mode=scroll,studio
Uses BROWSER_PATH or installed Chrome. Screenshots: .checks/class-scenes/<reader-size-mode>/`;

// Executed in Chrome. No markup, URLs, or image payloads are returned to the reporter.
function inspectDocument() {
  const trips = [...document.querySelectorAll('.class-trip')];
  const rows = trips.map(trip => ({
    motion: trip.getAttribute('data-motion'), travel: trip.getAttribute('data-travel'),
    stages: trip.querySelectorAll(':scope > figure.class-stage').length,
  }));
  const orphans = [...document.querySelectorAll('.class-stage')].flatMap((el, i) =>
    el.matches('.class-trip > figure.class-stage') ? [] : [i + 1]);
  const ids = [...document.querySelectorAll('[id]')].map(el => el.id);
  const references = [];
  function fragment(at, id) {
    if (!id) return;
    try { id = decodeURIComponent(id); } catch { /* literal percent in an ID */ }
    references.push({ at, id });
  }
  // Include incoming links from the reader, not just links inside the illustrations.
  document.querySelectorAll('[href],[xlink\\:href]').forEach((el, i) => {
    const href = (el.getAttribute('href') ?? el.getAttribute('xlink:href')).trim();
    if (!href.includes('#') || /^(data|blob):/i.test(href)) return;
    const at = `${el.localName} [href/xlink:href] ${i + 1}`;
    if (href.startsWith('#')) return fragment(at, href.slice(1));
    let url;
    try { url = new URL(href, document.baseURI); } catch { return; }
    if (url.protocol === location.protocol && url.host === location.host && url.pathname === location.pathname) {
      fragment(at, url.hash.slice(1));
    }
  });
  trips.forEach((trip, index) => {
    [trip, ...trip.querySelectorAll('*')].forEach((el, i) => {
      const at = `.class-trip ${index + 1}, element ${i + 1} (${el.localName})`;
      for (const name of ['aria-labelledby', 'aria-describedby', 'aria-controls']) {
        const value = el.getAttribute(name)?.trim();
        if (value) for (const id of value.split(/\s+/)) references.push({ at: `${at} ${name}`, id });
      }
      for (const { name, value } of el.attributes) {
        if (!value.includes('url(')) continue;
        for (const match of value.matchAll(/url\(\s*['"]?#([^'"\s)]+)['"]?\s*\)/g)) {
          fragment(`${at} ${name}`, match[1]);
        }
      }
    });
  });
  return { rows, orphans, ids, references };
}

function bounds(trip) {
  const stage = trip.querySelector(':scope > figure.class-stage');
  const rect = trip.getBoundingClientRect();
  return { start: scrollY + rect.top, distance: rect.height - stage.getBoundingClientRect().height };
}

async function sample(trip, { p, ms, y, motion }) {
  const stage = trip.querySelector(':scope > figure.class-stage');
  const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (ms !== undefined) {
    // Drive the actual studio API, never substitute scrollTo for an unreachable frame.
    await window.sonnetDirectorFrame(ms);
  } else {
    const wrapper = trip.getBoundingClientRect(), rect = stage.getBoundingClientRect();
    if (p === undefined) {
      const center = scrollY + rect.top + (rect.height - innerHeight) / 2;
      y = Math.max(0, Math.min(center, document.documentElement.scrollHeight - innerHeight));
    } else {
      y = scrollY + wrapper.top + (wrapper.height - rect.height) * p;
    }
    window.scrollTo({ top: y, behavior: 'instant' });
  }
  await paint();
  const images = [...stage.querySelectorAll('img')];
  const pending = images.filter(img => !img.complete);
  if (pending.length) {
    await Promise.race([Promise.allSettled(pending.map(img => img.decode())), new Promise(r => setTimeout(r, 4000))]);
    await paint();
  }
  const ratio = await new Promise(resolve => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect();
      resolve(entry.intersectionRatio);
    });
    observer.observe(stage);
  });
  const visible = el => {
    if (getComputedStyle(el).visibility !== 'visible') return false;
    let opacity = 1;
    for (let node = el; node; node = node.parentElement) {
      const css = getComputedStyle(node);
      if (css.display === 'none' || css.contentVisibility === 'hidden') return false;
      opacity *= Number(css.opacity);
    }
    return opacity > 0.03;
  };
  const wrapper = trip.getBoundingClientRect(), rect = stage.getBoundingClientRect();
  const art = [...stage.querySelectorAll('img,svg,canvas,video')].filter(el => !el.closest('defs,symbol,mask,clipPath'));
  function inView(el) {
    const r = el.getBoundingClientRect();
    const w = Math.min(rect.right, r.right, innerWidth) - Math.max(0, rect.left, r.left);
    const h = Math.min(rect.bottom, r.bottom, innerHeight) - Math.max(0, rect.top, r.top);
    return w > 4 && h > 4 && visible(el);
  }
  const css = getComputedStyle(stage);
  // Also accept HTML/CSS illustrations, but not a naked figure or a caption on its own.
  const visibleArt = art.length ? art.some(inView) : css.backgroundImage !== 'none' ||
    [...stage.querySelectorAll('*')].some(el => !el.closest('figcaption') && inView(el)) ||
    ['::before', '::after'].some(pseudo => !['none', 'normal'].includes(getComputedStyle(stage, pseudo).content));
  const spill = (css.overflowX === 'visible' && rect.left + stage.scrollWidth > innerWidth * 1.1) ||
    (css.overflowY === 'visible' && rect.top + stage.scrollHeight > innerHeight * 1.1);
  return {
    targetY: y, sameScene: trip.isConnected && stage.parentElement === trip && trip.dataset.motion === motion,
    width: innerWidth, height: innerHeight, docWidth: document.documentElement.scrollWidth, scrollY,
    start: scrollY + wrapper.top, distance: wrapper.height - rect.height,
    box: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, position: css.position,
    visible: visible(stage), ratio, artCount: art.length, visibleArt,
    spill: spill ? `${stage.scrollWidth}x${stage.scrollHeight}` : null,
    brokenImages: images.flatMap((img, i) => img.complete && img.naturalWidth && img.naturalHeight ? [] : [i + 1]),
    moving: p === undefined ? stage.getAnimations({ subtree: true }).filter(a =>
      a.playState === 'running' && a.playbackRate !== 0).length : 0,
  };
}

const baselines = new Map();
let failures = 0;
function fail(where, reason) {
  failures++;
  console.error(`FAIL [${where}] ${reason}`);
}

// Playwright exception messages and stacks can contain data URIs or entire inline scripts.
function errorKind(error) {
  const code = String(error?.code ?? error?.name ?? 'Error');
  const line = String(error?.stack ?? '').match(/(?:sonnet-reader(?:-en)?\.html(?:\?studio)?|class-scenes(?:-support)?\.mjs):\d+:\d+/)?.[0];
  return `${/^[A-Za-z_]{2,32}$/.test(code) ? code : 'Error'}${line ? ` at ${line}` : ''}`;
}

// Playwright's default timeout does not bound a page.evaluate promise returned by the reader.
class ReaderTimeout extends Error { name = 'ReaderTimeout'; }
async function bounded(promise) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new ReaderTimeout()), 30000);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function checkRun(browser, run, motions) {
  const { name, lang, width, height, mobile, mode } = run;
  const reduced = mode === 'reduced';
  const folder = join(output, name);
  const before = failures;
  let context, where = `${name} create context`;
  try {
    await mkdir(folder, { recursive: true });
    context = await browser.newContext({
      viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1,
      reducedMotion: reduced ? 'reduce' : 'no-preference', offline: true, serviceWorkers: 'block',
    });
    context.setDefaultTimeout(15000);
    await context.route('**/*', route => {
      const request = route.request();
      if (/^(file|data|blob|about):/.test(request.url())) return route.continue();
      fail(where, `blocked non-local ${request.resourceType()} request`);
      return route.abort('blockedbyclient');
    });
    if (context.routeWebSocket) await context.routeWebSocket('**/*', socket => {
      fail(where, 'blocked WebSocket');
      return socket.close();
    });
    const page = await context.newPage();
    page.on('pageerror', error => fail(where, `uncaught ${errorKind(error)}`));
    page.on('requestfailed', request => {
      if (request.url().startsWith('file:')) fail(where, `local ${request.resourceType()} failed to load`);
    });
    where = `${name} load reader`;
    const url = pathToFileURL(reader(lang));
    if (mode === 'studio') url.search = '?studio';
    await page.goto(url.href, { waitUntil: 'load', timeout: 60000 });
    await bounded(page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }));
    where = `${name} motion contract`;
    const sampling = samplingPlan(run, await page.evaluate(motionState));
    for (const issue of sampling.issues) fail(where, issue);
    if (sampling.unsupported) return fail(where, sampling.unsupported);
    let durationMs;
    if (mode === 'studio') {
      where = `${name} studio initialization`;
      const prerequisites = await page.evaluate(studioIssues);
      if (prerequisites.length) return fail(where, prerequisites.join('; '));
      // director.mjs constructs directorRoute lazily on the first frame, before sonnetShot can be used.
      durationMs = await bounded(page.evaluate(() => window.sonnetDirectorFrame(0)));
      if (!(Number.isFinite(durationMs) && durationMs > 0)) return fail(where, 'sonnetDirectorFrame(0) must return positive durationMs');
    }
    where = `${name} inventory`;
    const doc = await page.evaluate(inspectDocument);
    const { scenes, issues } = inventory(doc.rows, motions);
    const order = doc.rows.map(row => row.motion);
    const baseline = baselines.get(lang);
    if (baseline) {
      for (const issue of orderIssues(baseline.order, order)) fail(where, `${issue} (vs ${baseline.name})`);
    } else if (!issues.length) baselines.set(lang, { name, order });
    for (const issue of [...issues, ...linkIssues(doc.ids, doc.references)]) fail(where, issue);
    for (const i of doc.orphans) fail(where, `.class-stage ${i} is not a direct figure child of .class-trip`);
    let captures = 0;
    for (const scene of scenes) {
      const trip = page.locator('.class-trip').nth(scene.index);
      let steps = sampling.steps;
      if (mode === 'studio') {
        where = `${name} ${scene.label} sonnetShot`;
        try {
          const range = await trip.evaluate(bounds);
          const trace = await page.evaluate(traceTravel, { ...range, travelMs: scene.travelMs, durationMs });
          for (const issue of trace.issues) fail(where, issue);
          steps = trace.frames;
        } catch (error) {
          fail(where, errorKind(error));
          continue;
        }
      }
      const stage = trip.locator(':scope > figure.class-stage');
      const reported = new Set();
      let previous;
      for (const step of steps) {
        const key = `${scene.label}-${step.name}`;
        where = `${name} ${key}${step.ms === undefined ? '' : ` t=${step.ms.toFixed(2)}ms`}`;
        try {
          const frame = await bounded(trip.evaluate(sample, { ...step, motion: scene.motion }));
          if (!frame.sameScene) fail(where, 'scene changed or detached during sampling');
          for (const issue of frameIssues(frame, { p: step.p, y: frame.targetY }, previous)) fail(where, issue);
          previous = { box: frame.box, scrollY: frame.scrollY, p: step.p };
          for (const tag of await trip.evaluate(settingsOverlaps)) {
            fail(where, `#settings overlap: tag=${tag}`);
          }
          for (const ordinal of await stage.evaluate(blockedControls)) {
            if (!reported.has(ordinal)) fail(scene.label, `blocked control #${ordinal}`);
            reported.add(ordinal);
          }
        } catch (error) {
          if (error instanceof ReaderTimeout) throw error; // abandon this context, not the rest of the matrix
          fail(where, `sample: ${errorKind(error)}`);
        }
        try {
          await page.screenshot({ path: join(folder, `${key}.png`), fullPage: false });
          captures++;
        } catch (error) {
          fail(where, `screenshot: ${errorKind(error)}`);
        }
      }
    }
    console.log(`${name}${sampling.moving ? '' : ' (static)'}: ${scenes.length} scenes, ${captures} screenshots, ${failures - before} failures`);
  } catch (error) {
    fail(where, errorKind(error));
  } finally {
    if (context) await context.close();
  }
}

async function main(argv) {
  if (argv.includes('--help')) return console.log(usage);
  let selection;
  try { selection = plan(argv); } catch (error) { return fail('CLI', `${error.message}\n${usage}`); }
  let browser, where = 'input';
  try {
    for (const lang of new Set(selection.runs.map(run => run.lang))) {
      where = `${lang} reader in .renders`;
      await access(reader(lang));
    }
    where = 'load project playwright-core';
    const { chromium } = await import('playwright-core');
    const executablePath = process.env.BROWSER_PATH;
    where = executablePath ? 'launch BROWSER_PATH' : 'launch channel chrome';
    browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : { channel: 'chrome' }) });
    for (const run of selection.runs) {
      where = run.name;
      await checkRun(browser, run, selection.motions);
    }
  } catch (error) {
    fail(where, errorKind(error));
  } finally {
    if (browser) await browser.close();
  }
}

try { await main(process.argv.slice(2)); } catch (error) { fail('cleanup', errorKind(error)); }
if (failures) process.exitCode = 1;
