import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { timeLetter } from './reading-pace.mjs';
import { mountClassMotion } from './class-motion.mjs';

const scrollY = 125;
function trip({ motion = 'school', travel = '6421', top = 2000, height = 2280, sticky = 800 } = {}) {
  const classList = new Set();
  classList.contains = name => classList.has(name);
  return Object.assign(new EventTarget(), {
    dataset: { motion, travel }, ownerDocument: { defaultView: { scrollY }, documentElement: { classList } },
    stage: { getBoundingClientRect: () => ({ height: sticky }) },
    querySelector(selector) { return selector === ':scope > .class-stage' ? this.stage : null; },
    getClientRects: () => [{}], getBoundingClientRect: () => ({ top: top - scrollY, height }),
    paints: [], destroyed: 0
  });
}

function attach(roots, matches = true) {
  const media = Object.assign(new EventTarget(), { matches });
  function mount(root) {
    root.mounted = (root.mounted ?? 0) + 1;
    root.onMount?.();
    let last; // Scene-private cache, intentionally unaware of manual choices.
    return {
      paint(t) {
        if (last === t) return;
        last = root.pose = t;
        root.paints.push(t);
      },
      destroy: () => root.destroyed++
    };
  }
  const mounts = new Map([['school', mount]]);
  const follow = (root, stage, paint) => {
    assert.equal(stage, root.stage);
    assert.equal(root.frame, undefined);
    root.frame = progress => paint({ progress, travel: 1000 });
    return () => { delete root.frame; };
  };
  const dispose = mountClassMotion(roots, mounts, follow, media);
  return { dispose, move(on) { media.matches = on; media.dispatchEvent(new Event('change')); } };
}

test('scenes are independent, reversible and reach both poses at pixel-rounded stops', () => {
  const a = trip(), b = trip(), unknown = trip({ motion: 'constructor' }), missing = trip();
  missing.stage = null;
  const { dispose } = attach([a, unknown, missing, b]);
  for (const t of [-1, .0004, .3, .3, .9997, 1, .2, 0]) a.frame(t);
  b.frame(.6);
  assert.deepEqual(a.paints, [0, .3, 1, .2, 0]);
  assert.deepEqual(b.paints, [.6]);
  dispose();
  dispose();
  assert.deepEqual([a, b, unknown, missing].map(r => r.destroyed), [1, 1, 0, 0]);
  assert.equal(a.frame, undefined);
});

test('a choice survives layout-only follow callbacks until the next scroll, even at a clamp', () => {
  const root = trip();
  const { dispose } = attach([root]);
  root.frame(0);
  for (const type of ['click', 'input']) {
    root.dispatchEvent(new Event(type));
    const before = root.paints.length;
    root.frame(.1);
    assert.equal(root.paints.length, before);
    root.ownerDocument.defaultView.scrollY++;
    root.frame(0);
    assert.equal(root.paints.length, before + 1);
  }
  dispose();
});

test('live playback keeps the inspected object through its first stationary frame', () => {
  const root = trip();
  const { dispose } = attach([root]);
  root.frame(.32);
  root.dispatchEvent(new Event('click'));
  root.pose = 'manual';
  root.ownerDocument.documentElement.classList.add('directing');
  root.frame(.32);
  assert.equal(root.pose, 'manual');
  assert.equal(root.destroyed, 0);
  root.ownerDocument.defaultView.scrollY += 8;
  root.frame(.34);
  assert.equal(root.pose, .34);
  dispose();
});

for (const mode of ['recording']) {
  test(`${mode} reclaims a stationary first, middle or last frame despite the scene cache`, () => {
    for (const [progress, pose] of [[.0004, 0], [.47, .47], [.9997, 1]]) {
      const root = trip(), other = trip();
      other.ownerDocument = root.ownerDocument;
      const flags = root.ownerDocument.documentElement.classList;
      const { dispose } = attach([root, other]);
      root.frame(progress);
      other.frame(0);
      root.dispatchEvent(new Event('click'));
      root.pose = 'manual';
      root.frame(progress);
      assert.equal(root.pose, 'manual');

      flags.add(mode);
      root.frame(progress);
      assert.equal(root.pose, pose);
      root.frame(progress); // Further refreshes during the hold are idempotent.
      other.frame(0);
      assert.deepEqual(root.paints, [pose, pose]);
      assert.equal(root.destroyed, 1);
      assert.equal(other.destroyed, 0);

      flags.delete(mode);
      root.dispatchEvent(new Event('input'));
      root.pose = 'reader again';
      root.frame(progress);
      assert.equal(root.pose, 'reader again');
      dispose();
      assert.equal(root.destroyed, 2);
    }
  });
}

test('takeover uses the latest measured progress, not the pose before the choice', () => {
  const root = trip();
  const { dispose } = attach([root]);
  root.frame(.32);
  root.dispatchEvent(new Event('input'));
  root.pose = 'manual';
  root.frame(.61);
  assert.equal(root.pose, 'manual');
  root.ownerDocument.documentElement.classList.add('directing');
  root.frame(.61);
  assert.deepEqual(root.paints, [.32, .61]);
  dispose();
});

test('reduced motion paints a completed scene without following; changing modes detaches cleanly', () => {
  const root = trip();
  const { move, dispose } = attach([root], false);
  assert.equal(root.frame, undefined);
  move(true);
  root.frame(.4);
  move(false);
  assert.equal(root.frame, undefined);
  assert.deepEqual(root.paints, [1, .4, 1]);
  dispose();
  move(true);
  assert.equal(root.frame, undefined);
  assert.equal(root.destroyed, 1);
});

// Synthetic 800px viewport, 1800px trips and 800px stages. Delivery is manual:
// even a disconnected observer can send a record captured before a jump.
function mobile(tops) {
  const observers = [];
  class Observer {
    targets = new Set();
    constructor(callback, options) {
      this.callback = callback;
      this.margin = options.rootMargin;
      observers.push(this);
    }
    observe(root) { this.targets.add(root); }
    disconnect() { this.targets.clear(); }
    send(target, isIntersecting) { this.callback([{ target, isIntersecting }], this); }
  }
  const view = Object.assign(new EventTarget(), { scrollY: 0, innerHeight: 800, IntersectionObserver: Observer });
  const doc = trip().ownerDocument;
  doc.defaultView = view;
  const roots = tops.map(y => Object.assign(trip(), {
    ownerDocument: doc, y, height: 1800, reads: 0,
    contains(node) { return node === this; },
    getBoundingClientRect() {
      this.reads++;
      return { top: this.y - view.scrollY, height: this.height };
    }
  }));
  return { roots, view, doc, observers, jump(y) { view.scrollY = y; view.dispatchEvent(new Event('scroll')); } };
}

test('one height-based warm window for 60 trips; jumps paint now, not on the next observer delivery', () => {
  const { roots, observers, jump } = mobile(Array.from({ length: 60 }, (_, i) => -400 + 2600 * i));
  const [first, next] = roots, last = roots.at(-1);
  const { dispose } = attach(roots);
  assert.equal(observers.length, 1);
  const [io] = observers;
  assert.equal(io.margin, '1200px 0px');
  assert.equal(io.targets.size, 60);
  assert.equal(first.pose, .4);
  assert.equal(roots.filter(r => r.frame).length, 1);
  const reads = last.reads;
  jump(250);
  assert.equal(last.reads, reads); // ordinary scroll ticks don't scan the page
  io.send(next, true);
  assert.deepEqual(next.paints, [0]); // 1150px below the viewport
  const stalePaint = first.frame;
  jump(last.y + 625);
  assert.equal(last.pose, .625);
  assert.equal(first.frame, undefined);
  assert.equal(first.destroyed, 1);
  assert.equal(next.destroyed, 1);
  io.send(first, true); // stale enter
  io.send(last, false); // stale exit
  assert.equal(first.mounted, 1);
  assert.equal(last.destroyed, 0);
  jump(0);
  assert.equal(first.mounted, 2);
  assert.equal(first.pose, .4);
  stalePaint(.9);
  assert.deepEqual(first.paints, [.4, .4]);
  dispose();
  assert.ok(roots.every(r => (r.mounted ?? 0) === r.destroyed));
});

test('a fast reverse jump can land across the last sweep before IO catches up', () => {
  const { roots, view, observers, jump } = mobile([2600]);
  const [root] = roots;
  view.scrollY = 1000; // 800px below the viewport, initially warm
  const { dispose } = attach(roots);
  jump(300);
  observers[0].send(root, false);
  assert.equal(root.frame, undefined);
  root.y = 1650; // a layout change followed by a jump across the starting position
  jump(1750);
  assert.equal(root.pose, .1);
  assert.equal(root.mounted, 2);
  dispose();
});

test('live exits release untouched scenes; pointer and keyboard entry wake synchronously, choices stay resident', () => {
  const { roots, doc, observers } = mobile([0, 5000]);
  const { dispose } = attach(roots);
  const [io] = observers;
  for (const [i, root] of roots.entries()) {
    root.y = 5000;
    io.send(root, false);
    assert.equal(root.frame, undefined);
    root.y = -750;
    root.dispatchEvent(new Event(i ? 'focusin' : 'pointerdown'));
    assert.equal(root.pose, .75);
    if (i) {
      doc.activeElement = root;
      root.y = 5000;
      io.send(root, false);
      assert.ok(root.frame);
      doc.activeElement = null;
      root.y = -750;
    }
    root.dispatchEvent(new Event(i ? 'input' : 'click'));
    root.pose = 'chosen';
    const frame = root.frame;
    root.y = 5000;
    io.send(root, false);
    root.y = -700;
    io.send(root, true);
    assert.equal(root.frame, frame);
    assert.equal(root.pose, 'chosen');
    doc.documentElement.classList.add('directing');
    frame(.7);
    assert.equal(root.pose, .7);
    doc.documentElement.classList.delete('directing');
  }
  dispose();
});

test('layout-sensitive mounts run before measurement; changed ranges use post-mount geometry and stay resident', () => {
  const { roots, jump } = mobile([5200, 9000]);
  const [changing, eager] = roots;
  eager.dataset.motionEager = '';
  eager.onMount = () => { changing.y = -500; };
  changing.onMount = () => {
    changing.height = 2800;
    changing.dispatchEvent(new Event('focusin')); // synchronous focus must not recurse
  };
  const { dispose } = attach(roots);
  assert.equal(changing.pose, .25);
  jump(14000);
  jump(0);
  for (const r of roots) {
    assert.equal(r.mounted, 1);
    assert.equal(r.destroyed, 0);
  }
  dispose();
});

test('resize, media switches and disposal invalidate earlier callbacks and remove all host listeners', () => {
  const { roots, view, observers, jump } = mobile([2400]);
  const [root] = roots;
  const { move, dispose } = attach(roots);
  const [old] = observers;
  assert.equal(root.frame, undefined);
  view.innerHeight = 1000;
  view.dispatchEvent(new Event('resize'));
  assert.equal(old.targets.size, 0);
  assert.equal(observers[1].margin, '1500px 0px');
  assert.equal(root.pose, 0);
  root.y = 5000;
  old.send(root, false);
  assert.equal(root.destroyed, 0);
  const stale = root.frame;
  move(false);
  assert.equal(root.frame, undefined);
  assert.equal(root.pose, 1);
  assert.equal(observers[1].targets.size, 0);
  stale(.4);
  assert.equal(root.pose, 1);
  move(true);
  assert.equal(root.destroyed, 1);
  root.y = 0;
  observers[1].send(root, true);
  assert.equal(root.frame, undefined);
  const current = observers.at(-1);
  current.send(root, true);
  assert.equal(root.pose, 0);
  dispose();
  dispose();
  current.send(root, true);
  move(false);
  jump(6000);
  assert.equal(current.targets.size, 0);
  assert.equal(getEventListeners(view, 'scroll').length, 0);
  assert.equal(getEventListeners(view, 'resize').length, 0);
  for (const type of ['pointerdown', 'focusin', 'click', 'input']) {
    assert.equal(getEventListeners(root, type).length, 0);
    root.dispatchEvent(new Event(type));
  }
  assert.equal(root.mounted, 2);
  assert.equal(root.destroyed, 2);
  assert.equal(root.frame, undefined);
});

test('recording has every follow callback ready for immediate arbitrary seeks; reduced motion mounts once', () => {
  const { roots, doc, observers } = mobile([0, 20000, 50000]);
  doc.documentElement.classList.add('recording');
  const { dispose } = attach(roots);
  assert.equal(observers.length, 0);
  for (const t of [.73, 1, 0]) {
    roots.at(-1).frame(t);
    assert.equal(roots.at(-1).pose, t);
  }
  assert.ok(roots.every(root => root.frame));
  dispose();
  doc.documentElement.classList.delete('recording');
  const reduced = attach(roots, false);
  assert.equal(observers.length, 0);
  assert.ok(roots.every(root => !root.frame && root.pose === 1));
  reduced.dispose();
});

// Exercise the shared director through its capture API. Observe the actual stops
// passed to createReadingCut; the publication's interpolation is not needed here.
const director = readFileSync(new URL('./director.mjs', import.meta.url), 'utf8');
async function record(roots, {
  pages = [], moving = true, short = false, content = [], lang = 'zh-Hans',
  flowPace, dwellMs = () => 2000, finalReadMs = () => 2000
} = {}) {
  const noop = () => {};
  const window = { addEventListener: noop };
  const copy = { getClientRects: () => [{}], closest: s => s.includes('.class-trip') && roots[0] };
  const journal = [8000, 9000].map(top => ({
    getClientRects: () => [{}], getBoundingClientRect: () => ({ top: top - scrollY, height: 50 }),
    closest: () => null, classList: { contains: () => false }, innerText: 'entry',
    matches: s => s === '.journal li', querySelector: () => ({ textContent: 'entry' })
  }));
  let stops;
  runInNewContext(director, {
    window, recording: true, isShort: short, screen: { matches: moving }, scrollY, innerHeight: 1000,
    document: {
      documentElement: { lang, scrollHeight: 12000, classList: { add: noop } }, fonts: { ready: Promise.resolve() },
      addEventListener: noop, getElementById: id => id === 'inside' ? copy : null
    },
    $: () => ({ addEventListener: noop }), pageIndex: () => pages,
    all: selector => selector === '.class-trip' ? roots : [...(roots.length ? [copy] : []), ...content, ...journal],
    dwellMs, timeLetter, ...(short ? {} : { flowPace, finalReadMs }),
    journal, times: [0, 3], eventGeometry: () => ({ centers: [8000, 9000], sight: 0 }),
    createDispatchTrack: () => ({ secondsAt: y => (y - 8000) * .003 }),
    scrollTo: noop, onScroll: noop, flush: noop,
    stagedRanges: () => [], performClock: noop,
    createReadingCut(points) {
      stops = Array.from(points, p => ({ ...p }));
      const starts = new Map();
      let durationMs = 0;
      for (const { y, holdMs, travelMs } of stops) {
        starts.set(y, durationMs);
        durationMs += holdMs + travelMs;
      }
      return { durationMs, timeAt: y => starts.get(y), at: () => ({ index: 0, y: 0, holding: false }) };
    }
  });
  await window.sonnetDirectorFrame(0, true);
  return { stops, ...window.sonnetTiming(), chapters: window.sonnetChapters };
}

// One .copy block. Each row is [measured stop Y, text, optional class]; a tag
// between rows remains a sibling even though it generates no director mark.
function copyBlock(rows, flow = true) {
  const children = rows.map(row => {
    if (typeof row === 'string') return { tag: row };
    const [y, innerText, kind] = row;
    return {
      tag: 'p', innerText, classList: { contains: name => name === kind },
      getClientRects: () => [{}], closest: () => null,
      getBoundingClientRect: () => ({ top: y + 220 - scrollY, height: 40 }),
      matches(selector) {
        if (selector === '.copy.flow-copy > p:not(.rubric):not(.fine)') {
          return flow && kind !== 'rubric' && kind !== 'fine';
        }
        return selector.split(',').includes('.' + kind);
      }
    };
  });
  children.forEach((child, i) => {
    child.nextElementSibling = children[i + 1] ?? null;
    child.nextSibling = { nodeType: 3, textContent: '\n  ', nextSibling: child.nextElementSibling };
  });
  return children.filter(child => child.tag === 'p');
}

test('long copy: pace each departure from its own text and measured distance, not the last paragraph', async () => {
  const content = copyBlock([
    [1000, '  灯亮了。  '], [1300, '纸张送进机器。'], [1750, '第一张校样落下。'],
    'time', [2200, '天亮了。'], [2450, '车站开门。']
  ]);
  const calls = [];
  const { stops, holds, epoch } = await record([], {
    content, flowPace(...args) {
      calls.push(args);
      return { holdMs: 90, travelMs: args[2] * 4 };
    }
  });
  assert.deepEqual(calls, [
    ['灯亮了。', 'zh-Hans', 300, 1000], ['纸张送进机器。', 'zh-Hans', 450, 1000], ['天亮了。', 'zh-Hans', 250, 1000]
  ]);
  assert.deepEqual(stops.filter(p => p.flow), [
    { y: 1000, holdMs: 90, action: '', travelMs: 1200, flow: true },
    { y: 1300, holdMs: 90, action: '', travelMs: 1800, flow: true },
    { y: 2200, holdMs: 90, action: '', travelMs: 1000, flow: true }
  ]);
  assert.equal(stops[0].travelMs, 1620);
  assert.equal(stops[3].holdMs, 650);
  assert.equal(stops[5].holdMs, 650);
  assert.equal(holds[2].start - holds[1].end, 1200);
  assert.equal(holds.find(h => h.end - h.start === 3500).start, epoch + 3000);
  assert.ok(stops.every(p => Object.values(p).every(v => typeof v !== 'object')));
});

test('long final paragraphs before a heading or artwork keep uncapped holds through merging', async () => {
  const lead = '开机了。';
  const long = '灯下校样铺满长桌，排字工又读了一遍。'.repeat(32);
  const longer = long + '印完最后一页，他们才收起铅字。'.repeat(12);
  const content = copyBlock([
    [600, lead], [1200, long], 'h2',
    // A 60px gap merges these two. A capped tie would incorrectly keep the first.
    [2000, long], [2060, longer], [2700, '插画', 'score'],
    [3200, longer, 'rubric'], [3600, longer, 'fine']
  ]);
  content.push(...copyBlock([[4000, longer]], false));
  const { stops, holds } = await record([], {
    content, dwellMs: () => 16000,
    finalReadMs(text, language) {
      assert.equal(language, 'zh-Hans');
      assert.ok([lead, long, longer].includes(text));
      return text === longer ? 29000 : text === long ? 22000 : 2000;
    },
    flowPace: () => ({ holdMs: 100, travelMs: 2100 })
  });
  assert.deepEqual(stops.filter(p => p.flow).map(p => [p.y, p.holdMs, p.travelMs]), [[600, 100, 2100]]);
  assert.deepEqual(stops.filter(p => p.y >= 1200 && p.y <= 4000).map(p => [p.y, p.holdMs]), [
    [1200, 20550], [2060, 27550], [2700, 4400], [3200, 14550], [3600, 14550], [4000, 14550]
  ]);
  assert.deepEqual(Array.from(holds, h => h.end - h.start).filter(ms => ms > 16000), [20550, 27550]);
});

test('flow requires both sibling and final cut adjacency after merging, chapters and trip insertion', async () => {
  const content = copyBlock([
    [1000, 'First'], [1040, 'Merged away'], [1300, 'Before chapter'], [1750, 'Before scene'],
    [4000, 'After scene'], [4300, 'Replaced'], [4700, 'Next'], [5050, 'Last']
  ]);
  const pages = [{ id: 'paper-letter', top: 1500 }, { id: 'wedding-rings', top: 4320 }];
  const calls = [];
  const { stops, chapters, holds } = await record([trip()], {
    content, pages, lang: 'en', flowPace(...args) {
      calls.push(args);
      return { holdMs: 0, travelMs: 1370 };
    }
  });
  assert.deepEqual(calls, [['Next', 'en', 350, 1000]]);
  assert.deepEqual(stops.map(p => p.y), [0, 1000, 1300, 1500, 1750, 2000, 3480, 4000, 4320, 4700, 5050, 8000, 9000, 11000]);
  assert.deepEqual(stops.filter(p => p.flow), [{ y: 4700, action: '', holdMs: 0, travelMs: 1370, flow: true }]);
  assert.equal(stops.find(p => p.action === 'class-start').travelMs, 6421);
  assert.equal(stops.find(p => p.action === 'wedding-rings').holdMs, 5667);
  assert.equal(chapters()[0].ms, holds.find(h => h.end - h.start === 5400).start);
});

test('non-stop siblings, captions, standalone art and separate blocks interrupt reading runs', async () => {
  const content = copyBlock([
    [500, 'A'], 'h2', [800, 'B'], 'time', [1100, 'C'], 'figcaption', [1400, 'D'], 'aside',
    [1700, 'E'], [2000, 'Rubric', 'rubric'], [2300, 'F'], [2600, 'Caption', 'fine'],
    [2900, 'G'], [3200, 'Original', 'original'], [3500, 'H'], [3800, 'Score', 'score'],
    [4100, 'I'], [4400, 'J']
  ]);
  content.at(-2).nextSibling.textContent = 'Photo credit';
  content.push(...copyBlock([[4700, 'K']]), ...copyBlock([[5000, 'Ordinary'], [5300, 'Copy']], false));
  const { stops } = await record([], { content, flowPace: () => assert.fail('unexpected flow') });
  assert.equal(stops.some(p => p.flow), false);
  assert.equal(stops.find(p => p.y === 3200).holdMs, 3200);
  assert.equal(stops.find(p => p.y === 3800).holdMs, 4400);
});

test('short copy keeps legacy dwell without flowPace or finalReadMs, even with long-edition markup', async () => {
  const content = copyBlock([[1000, 'One'], [1500, 'Two'], [2000, 'Three']]);
  const { stops } = await record([], { content, short: true, dwellMs: () => 16000 });
  assert.equal(stops.some(p => p.flow), false);
  assert.deepEqual(stops[1], { y: 1000, action: '', holdMs: 14550, travelMs: 1900 });
});

test('capture keeps an uninterrupted measured trip despite nearby, nested and longer chapter stops', async () => {
  const pages = [{ id: 'paper-letter', top: 1980 }, { id: 'middle', top: 2500 },
    { id: 'wedding-rings', top: 3500 }, { id: 'inside', top: 3900 }];
  const { stops, holds } = await record([trip()], { pages });
  assert.deepEqual(stops.map(p => p.y), [0, 2000, 3480, 8000, 9000, 11000]);
  assert.equal(stops[1].travelMs, 6421);
  const start = holds.find(h => h.end - h.start === 900);
  const end = holds.find(h => h.end - h.start === 2000);
  assert.equal(end.start - start.end, 6421);
  assert.equal(stops[3].travelMs, 3000);
});

test('even tiny ranges retain both stops; bad durations fall back to ordinary travel', async () => {
  const { stops } = await record([trip({ height: 810, travel: '1' }), trip({ top: 4500, travel: '0' })]);
  assert.deepEqual(stops.slice(1, 5).map(p => [p.y, p.holdMs]),
    [[2000, 900], [2010, 2000], [4500, 900], [5980, 2000]]);
  assert.equal(stops[1].travelMs, 1);
  assert.equal(stops[3].travelMs, 1480 / 1000 * 3800);
});

test('static layouts get a single stop; short capture still works without any scene library', async () => {
  const reduced = await record([trip()], { moving: false });
  assert.deepEqual(reduced.stops.map(p => p.y), [0, 2000, 8000, 9000, 11000]);
  const short = await record([], { short: true });
  assert.deepEqual(short.stops.map(p => p.y), [0, 8000, 9000, 11000]);
  assert.equal(short.stops.at(-1).holdMs, 11000);
});
