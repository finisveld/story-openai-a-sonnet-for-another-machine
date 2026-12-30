import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import test from 'node:test';
import { follow, keepPlace, reading, stops } from './reading.mjs';

const question = { pageTurn: 0, titleTurn: 0 };
const reply = { pageTurn: 1, titleTurn: 0 };
const title = { pageTurn: 1, titleTurn: 1 };

test('the three rests include the boundaries and rounded deep links', () => {
  assert.deepEqual(stops, { question: 0, reply: 0.5, title: 1 });
  for (const travel of [319.375, 850, 2401.8]) {
    for (const p of [-2, 0, 0.02]) assert.deepEqual(reading(-p * travel, travel), question);
    for (const p of [0.37, 0.5, 0.63]) assert.deepEqual(reading(-p * travel, travel), reply);
    for (const p of [0.96, 1, 2]) assert.deepEqual(reading(-p * travel, travel), title);
    for (const [name, expected] of Object.entries({ question, reply, title })) {
      for (const round of [Math.floor, Math.ceil]) {
        assert.deepEqual(reading(-round(stops[name] * travel), travel), expected);
      }
    }
  }
});

test('both turns are linear, independent and reversible, even with fractional travel', () => {
  const samples = [0, 0.25, 0.5, 0.75, 1].flatMap(x => [
    [0.02 + 0.35 * x, x, 0], [0.63 + 0.33 * x, 1, x],
  ]);
  for (const travel of [0.75, 1240.625]) {
    for (const [p, page, heading] of [...samples, ...samples.slice().reverse()]) {
      const { pageTurn, titleTurn } = reading(-p * travel, travel);
      assert.ok(Math.abs(pageTurn - page) < 1e-12);
      assert.ok(Math.abs(titleTurn - heading) < 1e-12);
    }
  }
});

test('no usable travel starts at the question instead of producing NaN', () => {
  for (const travel of [0, -1, NaN]) {
    for (const top of [-100, 0, 100]) assert.deepEqual(reading(top, travel), question);
  }
});

// Give each test its own viewport, deferred font layout and manually flushed RAF.
function browser(t, observers = true) {
  const motion = Object.assign(new EventTarget(), { matches: false });
  const win = Object.assign(new EventTarget(), {
    scrollY: 0, innerHeight: 600, visualViewport: new EventTarget(),
    matchMedia(query) {
      assert.equal(query, '(prefers-reduced-motion: reduce)');
      return motion;
    },
  });
  const fonts = new EventTarget();
  const doc = Object.assign(new EventTarget(), {
    fonts, documentElement: { nodeName: 'HTML' }, body: { nodeName: 'BODY' },
  });
  let loaded;
  fonts.ready = new Promise(resolve => { loaded = resolve; });
  const sizes = [], visibility = [], cleanups = [];
  function observer(list) {
    if (!observers) return undefined;
    return class {
      nodes = new Set();
      constructor(update) { this.update = update; list.push(this); }
      observe(node) { this.nodes.add(node); }
      disconnect() { this.nodes.clear(); }
    };
  }

  function sizeFor(node) {
    const matches = sizes.filter(observer => observer.nodes.has(node));
    assert.equal(matches.length, 1, 'expected one active size observer for this node');
    return matches[0];
  }

  let nextId = 0;
  const frames = new Map();
  const globals = {
    window: win, document: doc,
    ResizeObserver: observer(sizes), IntersectionObserver: observer(visibility),
    requestAnimationFrame(callback) { frames.set(nextId, callback); return nextId++; },
    cancelAnimationFrame(id) { frames.delete(id); },
  };
  const previous = new Map();
  for (const [key, value] of Object.entries(globals)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true });
  }
  t.after(() => {
    for (const stop of cleanups) stop();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });

  function elements(start) {
    const section = {
      start, height: 1600, reads: 0,
      getBoundingClientRect() {
        this.reads++;
        return { top: this.start - win.scrollY, height: this.height };
      },
    };
    const sticky = {
      width: 360, height: 600, reads: 0,
      getBoundingClientRect() { this.reads++; return this; },
    };
    return { section, sticky };
  }
  function preserve(start, travel) {
    const { section, sticky } = elements(start);
    const writes = [];
    win.scrollTo = options => {
      writes.push(options);
      scroll(Math.round(options.top)); // simulate a browser that lands on whole pixels
    };
    function layout(distance, width, height) {
      win.innerWidth = sticky.width = width;
      win.innerHeight = sticky.height = height;
      section.height = height + distance;
    }
    layout(travel, 1440, 900);
    const stop = keepPlace(section, sticky);
    cleanups.push(stop);
    function resize(distance, width, height) {
      layout(distance, width, height);
      win.dispatchEvent(new Event('resize'));
      win.visualViewport.dispatchEvent(new Event('resize'));
    }
    return { section, writes, resize, stop };
  }
  function mount(start) {
    const { section, sticky } = elements(start);
    const paints = [];
    const stop = follow(section, sticky, state => paints.push(state));
    cleanups.push(stop);
    return { section, sticky, paints, stop };
  }
  function scroll(y) {
    win.scrollY = y;
    win.dispatchEvent(new Event('scroll'));
  }
  function flush() {
    assert.equal(frames.size, 1);
    const [[id, callback]] = frames;
    frames.delete(id);
    callback();
  }
  return { win, doc, motion, fonts, loaded, sizes, sizeFor, visibility, frames, mount, preserve, scroll, flush };
}

test('keepPlace preserves the rounded reply link from 1440x900 to 1400x600 instantly', t => {
  const b = browser(t);
  b.win.scrollY = 707;
  const { resize, writes } = b.preserve(0, 1413);
  assert.equal(writes.length, 0);
  assert.ok(reading(-707, 942).titleTurn > 0);
  resize(942, 1400, 600);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].behavior, 'instant');
  assert.ok(Math.abs(writes[0].top / 942 - 707 / 1413) < 1e-12);
  assert.equal(b.win.scrollY, 471);
  assert.deepEqual(reading(-b.win.scrollY, 942), reply);
  resize(1413, 1440, 900);
  assert.equal(b.win.scrollY, 707);
});

test('keepPlace avoids cumulative rounding and uses the latest native scroll and section origin', t => {
  const b = browser(t);
  const { section, resize, writes } = b.preserve(120, 1000);
  b.scroll(370);
  for (let n = 1; n <= 20; n++) {
    resize(1000 - n, 1440, 900 - n);
    assert.equal(b.win.scrollY, Math.round(120 + 0.25 * (1000 - n)));
  }
  const before = writes.length;
  b.scroll(610); // halfway through the latest 980px range
  section.start = 180;
  resize(980, 1440, 880); // position changed but not the sizes
  assert.equal(writes.length, before);
  b.scroll(670);
  section.start = 200;
  resize(1200, 880, 1440);
  assert.equal(b.win.scrollY, 800);
});

test('keepPlace distinguishes the exact endpoint from scrolling past it across resizes', t => {
  const b = browser(t);
  b.win.scrollY = 1100;
  const { resize, writes } = b.preserve(100, 1000);
  resize(700, 1400, 600);
  assert.equal(b.win.scrollY, 800);
  resize(900, 1400, 800);
  assert.equal(b.win.scrollY, 1000);
  b.scroll(1001);
  resize(1200, 1400, 1000); // the larger range now covers the reader
  resize(750, 1400, 650);
  assert.equal(writes.length, 2);
  assert.equal(b.win.scrollY, 1001);
  b.scroll(475); // deliberate re-entry
  resize(1000, 1440, 900);
  assert.equal(b.win.scrollY, 600);
});

test('keepPlace leaves ordinary scrolling, positions before the stage and zero travel alone', t => {
  const b = browser(t);
  const { resize, writes } = b.preserve(200, 1000);
  resize(600, 1400, 500);
  b.scroll(200);
  b.scroll(500);
  b.scroll(300);
  resize(600, 1400, 500);
  resize(0, 1400, 300);
  resize(800, 1400, 700);
  assert.deepEqual(writes, []);
  assert.equal(b.win.scrollY, 300);
  resize(1600, 900, 1440);
  assert.equal(b.win.scrollY, 400);
});

test('keepPlace cleanup is independent and leaves no listeners or deferred correction', t => {
  const b = browser(t);
  const { resize, writes, stop } = b.preserve(0, 1000);
  b.scroll(500);
  stop();
  stop();
  for (const target of [b.win, b.win.visualViewport]) {
    assert.equal(getEventListeners(target, 'resize').length, 0);
  }
  resize(600, 1400, 500);
  assert.deepEqual(writes, []);
  assert.equal(b.frames.size, 0);
});

test('initial anchor, fonts, viewport and element resizes use current subpixel dimensions', async t => {
  const b = browser(t);
  b.win.scrollY = 700.25;
  const { section, sticky, paints } = b.mount(200);
  sticky.height = 599.5;
  sticky.width = 360.25;
  b.flush();
  assert.deepEqual(paints, [{ top: -500.25, travel: 1000.5, progress: 0.5, width: 360.25, height: 599.5 }]);

  section.start = 220.25;
  b.loaded();
  await b.fonts.ready;
  b.flush();
  assert.equal(paints.at(-1).top, -480);
  sticky.height = 640;
  b.win.dispatchEvent(new Event('resize'));
  b.flush();
  assert.equal(paints.at(-1).progress, 0.5);
  sticky.width = 390;
  b.win.visualViewport.dispatchEvent(new Event('resize'));
  b.flush();
  assert.equal(paints.at(-1).width, 390);

  const sizes = b.sizeFor(section);
  assert.deepEqual(sizes.nodes, new Set([section, sticky]));
  section.height = sticky.height;
  sizes.update();
  b.flush();
  assert.deepEqual(paints.at(-1), { top: -480, travel: 0, progress: 0, width: 390, height: 640 });
});

test('one document observer refreshes moved scenes once per frame, not on every scroll', t => {
  const b = browser(t);
  b.win.scrollY = 1400;
  const current = b.mount(900), later = b.mount(4300);
  const layout = b.sizeFor(b.doc.body);
  assert.equal(b.sizeFor(b.doc.documentElement), layout);
  b.flush();
  assert.equal(current.paints[0].progress, 0.5);

  // A preceding image gains 200px. Neither section nor sticky changes size.
  current.section.start += 200;
  later.section.start += 200;
  layout.update([{ target: b.doc.body, contentRect: { height: 6800 } }]);
  assert.equal(current.section.reads, 1); // no synchronous layout in the callback
  b.flush();
  assert.equal(current.paints.at(-1).progress, 0.3);
  assert.equal(later.section.reads, 2);
  assert.equal(later.sticky.reads, 1);

  b.scroll(1450); // only the visible scene is queued so far
  layout.update([{ target: b.doc.body, contentRect: { height: 6900 } }]);
  layout.update([{ target: b.doc.documentElement, contentRect: { height: 6900 } }]);
  b.fonts.dispatchEvent(new Event('loadingdone'));
  b.win.dispatchEvent(new Event('resize'));
  b.scroll(1500);
  b.flush();
  assert.deepEqual(current.paints.map(p => p.progress), [0.5, 0.3, 0.4]);
  assert.equal(current.section.reads, 3);
  assert.equal(later.section.reads, 3);

  for (const y of [1550, 1600, 1650]) {
    b.scroll(y);
    b.flush();
  }
  assert.equal(current.section.reads, 6);
  assert.equal(later.section.reads, 3);
  assert.equal(later.paints.length, 1);
});

test('a document-only reflow fixes the offscreen cache before a rapid chapter jump', t => {
  const b = browser(t);
  const { section, paints } = b.mount(4700);
  b.flush();
  section.start = 1500; // still below the viewport; no intersection event
  b.sizeFor(b.doc.documentElement).update([
    { target: b.doc.documentElement, contentRect: { height: 5400 } },
  ]);
  b.flush();
  assert.equal(paints.length, 1);

  // All destinations would be on the same side using the old 4700px start.
  b.scroll(3400);
  b.scroll(0);
  b.scroll(3600);
  b.flush();
  b.scroll(3800);
  assert.equal(b.frames.size, 0);
  b.scroll(0);
  b.flush();
  assert.deepEqual(paints.map(p => p.progress), [0, 1, 0]);
});

test('BFCache restore and reduced-motion style changes refresh geometry without animating', t => {
  const b = browser(t);
  const { sticky, paints } = b.mount(1000);
  b.flush();
  b.win.scrollY = 1400; // restored by the browser, no scroll event
  b.win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  b.flush();
  assert.equal(paints.at(-1).progress, 0.4);

  b.motion.matches = true;
  sticky.height = 800;
  b.motion.dispatchEvent(new Event('change'));
  b.flush();
  assert.equal(paints.at(-1).progress, 0.5);
  assert.equal(b.win.scrollY, 1400);
  b.scroll(1600);
  b.flush();
  assert.deepEqual(paints.map(p => p.progress), [0, 0.4, 0.5, 0.75]);
  assert.equal(b.frames.size, 0);
});

test('without observers or matchMedia, a captured asset load can still refresh layout', t => {
  const b = browser(t, false);
  delete b.win.matchMedia;
  b.win.scrollY = 700;
  const { section, paints, stop } = b.mount(200);
  b.flush();
  section.start = 300;
  b.doc.dispatchEvent(new Event('load'));
  b.flush();
  assert.deepEqual(paints.map(p => p.progress), [0.5, 0.4]);
  stop();
  assert.equal(getEventListeners(b.doc, 'load').length, 0);
});

test('scroll bursts use the latest position and a whole skipped scene settles in either direction', t => {
  const b = browser(t, false);
  const { paints } = b.mount(1000);
  b.flush();
  b.scroll(350);
  assert.equal(b.frames.size, 0);
  b.scroll(2800);
  b.flush();
  b.scroll(3200);
  assert.equal(b.frames.size, 0);
  b.scroll(0);
  b.flush();
  assert.deepEqual(paints.map(p => p.progress), [0, 1, 0]);

  b.scroll(1050);
  b.scroll(1800);
  b.scroll(1500);
  assert.equal(paints.length, 3);
  b.flush();
  b.scroll(1090);
  b.flush();
  b.scroll(2800);
  b.flush();
  assert.deepEqual(paints.slice(3).map(p => p.progress), [0.5, 0.09, 1]);
});

test('a clipped scene ignores scroll but still catches a jump without another intersection', t => {
  const b = browser(t);
  b.win.scrollY = 1000;
  const { paints } = b.mount(1000);
  b.flush();
  b.visibility[0].update([{ isIntersecting: false }]);
  b.flush();
  b.scroll(1500);
  assert.equal(b.frames.size, 0);
  b.scroll(3000);
  b.flush();
  b.scroll(0);
  b.flush();
  assert.deepEqual(paints.map(p => p.progress), [0, 1, 0]);
});

test('scenes share listeners and a frame; disposal cancels pending and late work', async t => {
  const b = browser(t);
  const a = b.mount(0), c = b.mount(1000);
  assert.equal(b.frames.size, 1);
  const layout = b.sizeFor(b.doc.body);
  const listeners = [
    [b.win, 'scroll'], [b.win, 'resize'], [b.win, 'pageshow'], [b.win.visualViewport, 'resize'],
    [b.fonts, 'loadingdone'], [b.motion, 'change'],
  ];
  function checkListeners(expected) {
    for (const [target, type] of listeners) {
      assert.equal(getEventListeners(target, type).length, expected, type);
    }
  }
  checkListeners(1);
  a.stop();
  a.stop();
  b.flush();
  assert.equal(a.paints.length, 0);
  assert.equal(c.paints.length, 1);
  checkListeners(1);
  assert.equal(b.sizeFor(b.doc.body), layout);

  c.section.start = 100;
  b.visibility[1].update([{ isIntersecting: true }]);
  b.flush();
  assert.equal(c.paints.at(-1).top, 100);
  b.scroll(600);
  assert.equal(b.frames.size, 1);
  c.stop();
  checkListeners(0);
  for (const observer of [...b.sizes, ...b.visibility]) {
    assert.equal(observer.nodes.size, 0);
    observer.update([{ isIntersecting: true }]);
  }
  b.scroll(1000);
  assert.equal(b.frames.size, 0);
  assert.equal(c.paints.length, 2);

  // Old queued deliveries must not invalidate a newly mounted group of scenes.
  const oldReady = b.fonts.ready;
  delete b.fonts.ready;
  const next = b.mount(500);
  b.flush();
  checkListeners(1);
  assert.notEqual(b.sizeFor(b.doc.body), layout);
  layout.update([{ target: b.doc.body, contentRect: { height: 4000 } }]);
  b.loaded();
  await oldReady;
  assert.equal(b.frames.size, 0);
  assert.equal(next.paints.length, 1);
  next.stop();
  checkListeners(0);
});
