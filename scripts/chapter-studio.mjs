// Local, self-contained studio pages only. Never navigate to the source directory.
import {createHash} from 'node:crypto';
import {closeSync, fstatSync, lstatSync, mkdtempSync, openSync, readFileSync, readdirSync,
  realpathSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {isAbsolute, join, relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {CutError, fps, timingOf, viewport} from '../src/lib/chapter-record.mjs';
import {captureOptions,prepareCanvas,studioDensity} from '../src/lib/film-format.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function localPath(path) {
  if (!isAbsolute(path) || (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(path))) {
    throw new CutError('Studio requires a local temporary directory');
  }
  return path;
}

// Check identity as well as spelling: never follow a swapped junction/link or
// remove a different file which happens to occupy the old snapshot name.
function owned(path, original) {
  const current = lstatSync(path, {bigint: true, throwIfNoEntry: false});
  if (!current || current.isSymbolicLink() || current.dev !== original.dev || current.ino !== original.ino
    || (original.isDirectory() ? !current.isDirectory() : !current.isFile() || current.nlink !== 1n)
    || relative(path, realpathSync.native(path)) !== '') throw new CutError('Studio snapshot location changed');
}

export function stageReader(file, html) {
  if (!['sonnet-reader.html', 'sonnet-reader-en.html'].includes(file) || !Buffer.isBuffer(html) || !html.length) {
    throw new CutError('Invalid studio snapshot');
  }
  const expected = hash(html);
  const root = localPath(realpathSync.native(localPath(tmpdir())));
  const dir = mkdtempSync(join(root, 'chapter-studio-'));
  const folder = lstatSync(dir, {bigint: true});
  const path = join(dir, file);
  let created;
  function verify() {
    owned(dir, folder);
    owned(path, created);
    if (readdirSync(dir).length !== 1 || hash(readFileSync(path)) !== expected) {
      throw new CutError('Studio snapshot changed');
    }
  }
  function cleanup() {
    owned(dir, folder);
    if (created) {
      owned(path, created);
      unlinkSync(path);
    }
    // Non-recursive even if an unexpected file has appeared.
    rmdirSync(dir);
  }
  try {
    owned(dir, folder);
    const fd = openSync(path, 'wx', 0o600);
    try {
      created = fstatSync(fd, {bigint: true});
      writeFileSync(fd, html);
    } finally {
      closeSync(fd);
    }
    verify();
    return {url: pathToFileURL(path).href + '?studio', verify, cleanup};
  } catch (error) {
    cleanup();
    throw error;
  }
}

function jsError(error, stage) {
  // Never forward exceptions verbatim: messages, stacks and URLs can contain page data.
  const kind = /\b(?:Type|Reference|Syntax|Range|URI|Eval|Aggregate)Error\b/.exec(
    `${error?.name} ${error?.message}`)?.[0] ?? 'Error';
  const at = /\.html\?studio:(\d{1,7}:\d{1,7})\b/.exec(error?.stack)?.[1];
  return new CutError(`Page JS ${kind} (${stage})${at ? ' at ' + at : ''}`);
}

async function bounded(operation, stage) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new CutError(`Studio timeout (${stage})`)), 60_000);
  });
  try {
    return await Promise.race([operation, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function evaluate(page, stage, fn, arg) {
  try {
    return await bounded(page.evaluate(fn, arg), stage);
  } catch (error) {
    throw error instanceof CutError ? error : jsError(error, stage);
  }
}

async function initialise() {
  await document.fonts.ready;
  await Promise.all(Array.from(document.images, image => {
    image.loading = 'eager';
    return image.decode();
  }));
  await window.sonnetDirectorFrame(0);
  const {durationMs, epoch, events, holds} = await window.sonnetTiming();
  const marks = await window.sonnetChapters();
  const titles = Object.fromEntries(Array.from(document.querySelectorAll('#register nav a'), a =>
    [a.hash.slice(1), (a.querySelector('span') ?? a).textContent]));
  return {durationMs, epoch, events, holds, marks, titles};
}

// Runs in Chrome. Compare actual post-seek state, not just the requested timestamp.
// At checkpoints only, inspect the CSS/scroll camera and live controls. Only two
// opaque digests leave this page; do not return form contents or DOM snapshots.
async function direct({ms, check, width, height, scale}) {
  // A jump from another reel can cross a sticky scene before the observer
  // has activated it. Flush its layout on the reader's normal two-paint path
  // before taking the same immediate sample as every other frame.
  if (check) await window.sonnetDirectorFrame(ms);
  await window.sonnetDirectorFrame(ms, true);
  if (!check) return {y:scrollY};
  await new Promise(resolve => requestAnimationFrame(resolve));
  if (innerWidth !== width || innerHeight !== height || devicePixelRatio !== scale) throw new RangeError();
  const camera = [[scrollX, scrollY, visualViewport?.scale, visualViewport?.offsetLeft, visualViewport?.offsetTop]];
  const controls = [];
  const cameras = '#camera,.camera,[data-camera],.class-trip,main,section,svg[viewBox]';
  const forms = 'input,textarea,select,option,button';
  const candidates = document.querySelectorAll(`${cameras},${forms},[style*="transform"],[style*="translate"]`);
  // The director intentionally freezes off-screen sections. Intersect with the
  // viewport AND any clipping ancestors before comparing poses in DOM order.
  const visible = new Set();
  if (candidates.length) await new Promise(resolve => {
    const observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting, intersectionRect: rect} of entries) {
        if (isIntersecting && rect.width > 0 && rect.height > 0) visible.add(target);
      }
      observer.disconnect();
      resolve();
    });
    for (const el of candidates) observer.observe(el);
  });
  const visibility = {opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true};
  for (const el of candidates) {
    if (!visible.has(el) || !el.checkVisibility(visibility)) continue;
    const {x, y, width, height} = el.getBoundingClientRect();
    if (el.matches(forms)) {
      const value = el.type === 'password' || el.type === 'file' ? null : el.value;
      controls.push([el.id, el.type, x, y, width, height, el.disabled, el.readOnly, el.indeterminate,
        el.checked, el.selected, el.selectedIndex, value, el === document.activeElement]);
    } else {
      const style = getComputedStyle(el);
      camera.push([el.id, style.transform, style.translate, style.rotate, style.scale, style.perspective,
        style.transformOrigin, el.scrollLeft, el.scrollTop, x, y, width, height, el.getAttribute('viewBox')]);
    }
  }
  async function digest(state) {
    const data = new TextEncoder().encode(JSON.stringify(state));
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join('.');
  }
  return {camera: await digest(camera), controls: await digest(controls), y:scrollY};
}

export function checkState(expected, actual, frame) {
  if (expected.camera !== actual.camera) throw new CutError(`Camera mismatch at frame ${frame}`);
  if (expected.controls !== actual.controls) throw new CutError(`Form mismatch at frame ${frame}`);
}

// file: documents have no HTTP headers. Install the same restrictive policy in
// the new document's head, without editing the staged bytes or the host reader.
function installPolicy() {
  function install() {
    if (!document.head) return;
    observer.disconnect();
    const meta = document.createElement('meta');
    meta.httpEquiv = 'Content-Security-Policy';
    meta.content = "default-src 'none'; script-src 'unsafe-inline' data: blob:; style-src 'unsafe-inline' data:; "
      + "img-src data: blob:; font-src data: blob:; media-src data: blob:; base-uri 'none'; form-action 'none'";
    document.head.prepend(meta);
  }
  const observer = new MutationObserver(install);
  observer.observe(document, {childList: true, subtree: true});
  install();
}

async function loadSnapshot(context, page, cdp, snapshot) {
  const {url} = snapshot;
  await page.addInitScript(installPolicy);
  await context.routeWebSocket('**/*', socket => socket.close());
  let initial = true;
  await context.route('**/*', route => {
    const request = route.request();
    if (initial && request.url() === url && request.isNavigationRequest()
      && request.resourceType() === 'document' && request.frame() === page.mainFrame()) {
      initial = false;
      return route.continue();
    }
    return route.abort();
  });
  // Chrome can load file: subresources without Playwright routing. Block these
  // in the renderer too, including during speculative parsing before the CSP.
  const pathname = new URL(url).pathname.replace(/[\\:*+?{}()]/g, '\\$&');
  await cdp.send('Network.enable');
  await cdp.send('Network.setBlockedURLs', {
    urlPatterns: [{urlPattern: `file://${pathname}?studio`, block: false}],
    urls: ['file:*', 'http:*', 'https:*'],
  });
  snapshot.verify();
  await page.goto(url, {waitUntil: 'load', timeout: 60_000});
  initial = false;
  if (page.url().split('#')[0] !== url) throw new CutError('Unexpected studio location');
}

export async function openStudio(file, html, signal, stop) {
  const {chromium} = await import('playwright-core');
  signal.throwIfAborted();
  const snapshot = stageReader(file, html);
  let browser, closing;
  const abort = () => { close().catch(() => {}); };
  const close = () => closing ??= (async () => {
    signal.removeEventListener('abort', abort);
    try { await browser?.close(); } finally { snapshot.cleanup(); }
  })();
  try {
    browser = await chromium.launch({
      headless: true, channel: 'chrome', chromiumSandbox: true,
      handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false,
      args: [studioDensity, '--enable-gpu-rasterization', '--enable-zero-copy',
        '--disable-background-networking', '--disable-component-update', '--disable-sync',
        '--host-resolver-rules=MAP * ~NOTFOUND', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows'],
    });
    signal.addEventListener('abort', abort, {once: true});
    signal.throwIfAborted();

    async function visit(label) {
      signal.throwIfAborted();
      // Isolate form restoration, cookies and local storage between workers.
      const context = await browser.newContext({viewport, deviceScaleFactor: 1, offline: true,
        serviceWorkers: 'block', acceptDownloads: false});
      const page = await context.newPage();
      await prepareCanvas(page);
      let stage = `${label} init`;
      page.on('pageerror', error => stop(jsError(error, stage)));
      page.on('crash', () => stop(new CutError(`Studio crashed (${stage})`)));
      page.on('popup', () => stop(new CutError('Unexpected studio popup')));
      page.on('framenavigated', frame => {
        if (frame !== page.mainFrame() || frame.url().split('#')[0] !== snapshot.url) {
          stop(new CutError('Unexpected studio navigation'));
        }
      });
      const cdp = await context.newCDPSession(page);
      await loadSnapshot(context, page, cdp, snapshot);
      const timing = timingOf(await evaluate(page, stage, initialise));
      let y = 0;
      return {
        timing,
        async seek(frame, check = false) {
          signal.throwIfAborted();
          stage = `${label} frame ${frame}`;
          const state = await evaluate(page, stage, direct, {ms: frame * 1000 / fps, check, scale:1, ...viewport});
          y = state.y;
          if (check) return {camera:state.camera,controls:state.controls};
        },
        async capture() {
          signal.throwIfAborted();
          const {data} = await bounded(cdp.send('Page.captureScreenshot',captureOptions(y)),stage);
          return Buffer.from(data, 'base64');
        },
        close: () => context.close(),
      };
    }
    return {visit, close, version: browser.version()};
  } catch (error) {
    await close();
    throw error;
  }
}
