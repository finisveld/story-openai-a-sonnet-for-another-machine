// node --test tests/class-scenes.test.mjs (no renders, browser, or Playwright installation required)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blockedControls, frameIssues, inventory, linkIssues, motionState, orderIssues, plan, samplingPlan, scrollSteps,
  settingsOverlaps, studioIssues, traceTravel,
} from './class-scenes-support.mjs';

test('default matrix covers both readers and each viewport in all three modes', () => {
  const names = plan([]).runs.map(r => r.name);
  for (const lang of ['zh', 'en']) {
    for (const size of ['1280x720', '390x844', '320x568']) {
      for (const mode of ['scroll', 'studio', 'reduced']) assert.ok(names.includes(`${lang}-${size}-${mode}`));
    }
  }
  assert.equal(names.length, 18);
  assert.equal(new Set(names).size, names.length);
});

test('landscape phone and portrait tablet are opt-in touch viewports, not new defaults', () => {
  const args = ['--lang=zh', '--mode=scroll', '--viewport', '568x320,768x1024', '--viewport=1280x720'];
  assert.deepEqual(plan(args).runs.map(({ width, height, mobile }) => [width, height, mobile]), [
    [568, 320, true], [768, 1024, true], [1280, 720, false],
  ]);
  assert.equal(plan(['--viewport=768x1024']).runs.length, 6);
});

test('CLI selects subsets, deduplicates and never silently accepts an empty run', () => {
  const { runs, motions } = plan(['--lang=en', '--viewport', '320x568,390x844', '--reduced-motion', '--motion=A,B,A']);
  assert.deepEqual(runs.map(r => r.name), ['en-320x568-reduced', 'en-390x844-reduced']);
  assert.deepEqual(motions, ['A', 'B']);
  for (const arg of ['--lang=fr', '--mode=', '--viewport=999x999', '--motion', '--unknown']) {
    assert.throws(() => plan([arg]));
  }
});

const row = { motion: 'press', travel: '13700', stages: 1 };

test('inventory follows the DOM count and keeps DOM indices for filtered screenshots', () => {
  const rows = [row, { ...row, motion: '../CON:proof' }];
  assert.equal(inventory([row]).scenes.length, 1);
  assert.equal(inventory(rows).scenes.length, rows.length);
  const { scenes, issues } = inventory(rows, ['../CON:proof']);
  assert.deepEqual(issues, []);
  assert.equal(scenes[0].index, 1);
  assert.equal(scenes[0].travelMs, 13700);
  assert.match(scenes[0].label, /^002-[\w-]+$/);
  assert.match(inventory(rows, ['lost']).issues.join(), /--motion lost/);
});

test('inventory catches missing attributes, duplicate motions and wrong direct-child counts', () => {
  assert.match(inventory([]).issues.join(), /No .class-trip/);
  const { issues } = inventory([row, { ...row, stages: 2 }, { motion: null, travel: null, stages: 0 }]);
  const text = issues.join('\n');
  assert.match(text, /002-press: duplicate.*001-press/);
  assert.match(text, /002-press: .*found 2/);
  assert.match(text, /003-missing: .*data-motion/);
  assert.match(text, /003-missing: .*found 0/);
  for (const travel of [null, '', '0', '-2', '2s', '13700ms', '13.7', '1.0', '1e3', 'NaN', 'Infinity', '0x10', '9007199254740992']) {
    assert.match(inventory([{ ...row, travel }]).issues.join(), /data-travel/);
  }
});

test('missing or reordered studio shots cannot hide behind a nonempty inventory', () => {
  const reference = ['bind', 'print', 'read'];
  assert.deepEqual(orderIssues(reference, [...reference]), []);
  assert.match(orderIssues(reference, ['bind', 'read']).join(), /scene 2: read, expected print/);
  assert.match(orderIssues(reference, ['print', 'bind', 'read']).join(), /scene 1: print, expected bind/);
  assert.match(orderIssues(reference, [...reference, 'extra']).join(), /scene count 4, expected 3/);
});

test('link diagnostics identify both duplicate IDs and the exact broken reference', () => {
  assert.deepEqual(linkIssues(['ink'], [{ id: 'ink', at: 'use 5' }]), []);
  const text = linkIssues(['ink', 'page', 'ink'], [{ id: 'mask', at: 'scene 4 fill' }]).join('\n');
  assert.match(text, /Duplicate #ink.*1 and 3/);
  assert.match(text, /scene 4 fill: missing target #mask/);
});

function fixture(p, changes = {}) {
  return {
    width: 390, height: 844, docWidth: 390, start: 100.25, distance: 1200.5, scrollY: Math.round(100.25 + 1200.5 * p),
    box: { left: 0, top: -0.25, width: 390, height: 844 }, visible: true, ratio: 0.999,
    position: 'sticky', artCount: 1, visibleArt: true, brokenImages: [], ...changes,
  };
}

test('the host motion gate includes 320px width and 535px height, independently of reduced motion', () => {
  for (const [width, height, moving] of [[319, 534, false], [319, 535, false], [320, 534, false], [320, 535, true]]) {
    const actual = { width, height, reduced: false, motionMedia: moving, movingClass: moving };
    const result = samplingPlan({ width, height, mode: 'scroll' }, actual);
    assert.deepEqual(result.issues, []);
    assert.deepEqual(result.steps, moving ? scrollSteps : [{ name: 'static' }], `${width}x${height}`);
  }
  const desktop = { width: 1280, height: 720, mode: 'reduced' };
  const reduced = samplingPlan(desktop, { ...desktop, reduced: true, motionMedia: false, movingClass: false });
  assert.deepEqual(reduced.issues, []);
  assert.deepEqual(reduced.steps, [{ name: 'static' }]);
});

test('568x320 scroll keeps no-preference and checks a centered static frame, including content and overflow', () => {
  const [run] = plan(['--viewport=568x320', '--mode=scroll', '--lang=en']).runs;
  const actual = { width: 568, height: 320, reduced: false, motionMedia: false, movingClass: false };
  const { steps, issues } = samplingPlan(run, actual);
  assert.deepEqual(issues, []);
  assert.deepEqual(steps, [{ name: 'static' }]);
  const still = fixture(0, { width: 568, height: 320, docWidth: 568, position: 'static', distance: 0,
    box: { left: 0, top: 0, width: 568, height: 320 } });
  const target = { ...steps[0], y: still.scrollY };
  assert.deepEqual(frameIssues(still, target), []);
  const broken = frameIssues({ ...still, visibleArt: false, docWidth: 700, brokenImages: [1] }, target).join();
  assert.match(broken, /document width/);
  assert.match(broken, /no visible graphic/);
  assert.match(broken, /img 1/);
  const wrong = samplingPlan(run, { ...actual, width: 567, reduced: true, motionMedia: true, movingClass: true });
  assert.match(wrong.issues.join(), /viewport\/media.*motion media.*unexpected \.moving/);
});

test('a missing root .moving, mismatched media or collapsed travel cannot turn a normal run static', () => {
  const run = { width: 1280, height: 720, mode: 'scroll' };
  const actual = motionState({
    innerWidth: run.width, innerHeight: run.height,
    matchMedia(query) {
      if (query === '(prefers-reduced-motion: reduce)') return { matches: false };
      assert.equal(query, '(prefers-reduced-motion: no-preference) and (min-height: 535px) and (min-width: 320px)');
      return { matches: true };
    },
    document: { documentElement: { classList: { contains(key) { assert.equal(key, 'moving'); return false; } } } },
  });
  const result = samplingPlan(run, actual);
  assert.match(result.issues.join(), /missing \.moving/);
  assert.deepEqual(result.steps, scrollSteps);
  const wrongMedia = samplingPlan(run, { ...actual, motionMedia: false });
  assert.match(wrongMedia.issues.join(), /motion media.*missing \.moving/);
  assert.deepEqual(wrongMedia.steps, scrollSteps);
  const frame = fixture(0, { position: 'static', distance: 0 });
  const issues = frameIssues(frame, { ...result.steps[0], y: frame.scrollY });
  assert.match(issues.join(), /expected sticky.*no usable scroll travel/);
});

test('short studio is explicitly unsupported, never passed off as a static scroll check', () => {
  const run = { width: 568, height: 320, mode: 'studio' };
  const result = samplingPlan(run, { ...run, reduced: false, motionMedia: false, movingClass: false });
  assert.match(result.unsupported, /studio travel verification unsupported at 568x320.*535px/);
  assert.equal(result.steps, undefined);
  const large = { width: 1280, height: 720, mode: 'studio' };
  const missing = samplingPlan(large, { ...large, reduced: false, motionMedia: true, movingClass: false });
  assert.equal(missing.unsupported, undefined);
  assert.match(missing.issues.join(), /missing \.moving/);
});

test('fractional travel and reverse scrolling use the same positioning contract', () => {
  assert.deepEqual(scrollSteps.map(s => s.p), [0, 0.5, 1, 0.5, 0]);
  let previous;
  for (const { p } of scrollSteps) {
    const frame = fixture(p);
    assert.deepEqual(frameIssues(frame, { p, y: frame.start + p * frame.distance }, previous), []);
    previous = { ...frame, p };
  }
});

test('a stuck, clipped, overflowing or broken frame explains each mismatch', () => {
  const broken = fixture(1, {
    position: 'relative', docWidth: 450, visible: false, ratio: 0.1, visibleArt: false,
    box: { left: -70, top: 40, width: 480, height: 844 }, brokenImages: [2],
  });
  const text = frameIssues(broken, { p: 0.5, y: 700 }, { ...fixture(1), p: 1 }).join('\n');
  for (const part of ['scrollY=', 'document width', 'hidden', 'stage overflow', 'no visible graphic',
    'img 2', 'expected sticky', 'progress=', 'wrong scroll direction', 'sticky top moved']) {
    assert.ok(text.includes(part), part);
  }
});

test('reduced mode accepts a static non-sticky figure but catches retained travel and animation', () => {
  const still = fixture(0, { position: 'relative', distance: 0 });
  const target = { y: still.scrollY };
  assert.deepEqual(frameIssues(still, target), []);
  assert.match(frameIssues({ ...still, artCount: 0, visibleArt: false }, target).join(), /empty stage/);
  const text = frameIssues(fixture(0, { moving: 1 }), target).join();
  assert.match(text, /static layout/);
  assert.match(text, /running animations/);
});

test('button centers only report outside hits, not overlapping markers, invisible or inactive controls', () => {
  const controls = Array.from({ length: 9 }, (_, i) => ({
    matches: () => i === 6, closest: () => null, pointerEvents: i === 7 ? 'none' : 'auto',
    checkVisibility: opts => i !== 0 || !opts.checkOpacity,
    getBoundingClientRect: () => ({ left: i * 20, top: 10, width: 12, height: 10 }),
    contains(el) { return el === this; },
    get textContent() { throw new Error('must not inspect control text'); },
  }));
  const panel = { checkVisibility: () => true };
  const transparent = { checkVisibility: opts => !opts.checkOpacity };
  const layers = new Map([
    [26, [panel, controls[1]]],               // control #2 covered by an outside panel
    [46, [controls[1], controls[2]]],         // intentionally overlapping small markers
    [66, [transparent, controls[3]]],         // opacity:0 overlay
    [86, [panel]],                           // clipped control with no hit area
    [106, [transparent, panel, controls[5]]], // real obstruction behind an invisible layer
  ]);
  const stage = {
    querySelectorAll: () => controls, contains: el => controls.includes(el),
    ownerDocument: {
      defaultView: { innerWidth: 160, innerHeight: 100, getComputedStyle: el => el },
      elementsFromPoint(x, y) {
        assert.equal(y, 15);
        assert.ok(layers.has(x), 'only test visible, interactive centers in the viewport');
        return layers.get(x);
      },
    },
  };
  assert.deepEqual(blockedControls(stage), [2, 6]);
});

// Synthetic line fragments and character cells, in viewport coordinates. The gear is
// centered at (100,100). Use the actual serialized probe, not a copy of its geometry.
const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
function probeText(rows, { width = 180, hiddenGear = false, behind = false } = {}) {
  const viewport = box(0, 0, width, 180);
  const element = (tag, rect = viewport, style = {}) => ({
    localName: tag, nodeType: 1, childNodes: [], style: { overflowX: 'visible', overflowY: 'visible', pointerEvents: 'auto', ...style },
    getBoundingClientRect: () => rect, checkVisibility: () => true, closest: () => null,
    contains(other) { return other === this; },
    matches(selector) { return selector.split(',').includes(tag); },
    get textContent() { throw new Error('must not collect text'); },
  });
  const gear = element('button', box(78, 78, 44, 44));
  gear.checkVisibility = () => !hiddenGear;
  const scene = element('section');
  for (const row of rows) {
    const el = element(row.tag, viewport, row.style);
    el.checkVisibility = () => !row.hidden;
    const data = row.data ?? 'x'.repeat(row.cells.length);
    el.childNodes.push({
      nodeType: 3, length: data.length, row, parentElement: el,
      get data() { throw new Error('must not read the complete text node'); },
      substringData(index, count) { assert.equal(count, 1); return data[index]; },
    });
    if (row.clip) {
      const parent = element('div', row.clip, { overflowX: 'hidden', overflowY: 'hidden' });
      parent.childNodes.push(el);
      el.parentElement = parent;
      parent.parentElement = scene;
      scene.childNodes.push(parent);
    } else {
      el.parentElement = scene;
      scene.childNodes.push(el);
    }
  }
  let text, from, to, ranges = 0, singles = 0;
  scene.ownerDocument = {
    defaultView: { innerWidth: width, innerHeight: 180, getComputedStyle: el => el.style },
    getElementById(id) { assert.equal(id, 'settings'); return gear; },
    createRange() {
      return {
        setStart(node, offset) { text = node; from = offset; },
        setEnd(node, offset) { assert.equal(text, node); to = offset; },
        getClientRects() {
          ranges++;
          if (to - from === 1) singles++;
          if (!from && to === text.length && text.row.lines) return text.row.lines;
          return text.row.cells.slice(from, to);
        },
      };
    },
    elementsFromPoint() {
      if (text.row.clippedOut || text.parentElement.style.pointerEvents === 'none') return [gear];
      return behind ? [text.parentElement, gear] : [gear, text.parentElement];
    },
  };
  const tags = settingsOverlaps(scene);
  return { tags, ranges, singles };
}

const far = box(10, 20, 8, 12), underGear = box(81, 95, 7, 12);
test('gear detects an obscured last character, non-interactive captions, headings and control text; returns only tags', () => {
  const { tags } = probeText([
    { tag: 'figcaption', cells: [far, far, underGear], lines: [box(0, 20, 140, 12), box(0, 95, 88, 12)], style: { pointerEvents: 'none' } },
    { tag: 'h2', cells: [underGear] }, { tag: 'button', cells: [underGear] }, { tag: 'button', cells: [underGear] },
  ]);
  assert.deepEqual(tags, ['figcaption', 'h2', 'button']);
});

test('gear ignores multiline gaps, whitespace, circular corners, SVG, transparency and clipped parts', () => {
  const { tags } = probeText([
    { tag: 'p', data: 'a b', cells: [far, underGear, box(137, 95, 6, 12)], lines: [box(0, 20, 160, 12), box(70, 95, 75, 12)] },
    { tag: 'h3', cells: [box(78, 78, 6, 6)] },
    { tag: 'svg', cells: [underGear] }, { tag: 'span', cells: [underGear], hidden: true },
    { tag: 'small', cells: [underGear], style: { color: 'rgba(0, 0, 0, 0)' } },
    { tag: 'label', cells: [underGear], clip: box(0, 0, 75, 120) },
    { tag: 'button', cells: [underGear], clippedOut: true },
  ]);
  assert.deepEqual(tags, []);
});

test('hidden studio gear short-circuits; viewport clipping and actual stacking order matter', () => {
  const rows = [{ tag: 'p', cells: [box(93, 95, 8, 12)] }];
  assert.deepEqual(probeText(rows, { hiddenGear: true }), { tags: [], ranges: 0, singles: 0 });
  assert.deepEqual(probeText(rows, { width: 85 }).tags, []);
  assert.deepEqual(probeText(rows, { behind: true }).tags, []);
});

test('the range split never divides a supplementary character in a Chinese caption', () => {
  const side = 'x'.repeat(8), cells = Array(8).fill(far);
  const result = probeText([{ tag: 'p', data: `${side}\u{20000}${side}`, cells: [...cells, underGear, underGear, ...cells] }]);
  assert.deepEqual(result.tags, ['p']);
  assert.equal(result.singles, 0); // only the two-unit character is near the gear
});

test('far fragments and most of a long caption need no per-character measurements', () => {
  const result = probeText([{ tag: 'p', cells: Array(256).fill(far) }, { tag: 'h2', cells: [...Array(255).fill(far), underGear] }]);
  assert.deepEqual(result.tags, ['h2']);
  assert.ok(result.singles <= 16);
});

test('studio requires file: plus the studio query, recording mode and both APIs', () => {
  const win = {
    location: { protocol: 'file:', search: '?studio' },
    document: { documentElement: { classList: { contains: name => name === 'recording' } } },
    sonnetDirectorFrame() {}, sonnetShot() {},
  };
  assert.deepEqual(studioIssues(win), []);
  for (const location of [{ protocol: 'https:', search: '?studio' }, { protocol: 'file:', search: '?notstudio' }]) {
    assert.match(studioIssues({ ...win, location }).join(), /file:.*\?studio/);
  }
  win.document.documentElement.classList.contains = () => false;
  const issues = studioIssues({ ...win, sonnetDirectorFrame: null, sonnetShot: undefined });
  assert.match(issues.join(), /recording.*sonnetDirectorFrame.*sonnetShot/);
});

// Synthetic route: unrelated travel, long hold, eased and rounded class travel, hold, exit.
const route = { start: 1200.4, distance: 799.25, travelMs: 2750, durationMs: 9000 };
const begin = 2600.25, end = begin + 2750;
function shot(ms) {
  if (ms < 1000) return { index: 0, holding: false, y: ms * 1.2 };
  if (ms < begin) return { index: 1, holding: true, y: 1200 };
  if (ms < end) return { index: 1, holding: false, y: 1200 + Math.round(800 * ((ms - begin) / 2750) ** 2) };
  if (ms < 6600) return { index: 2, holding: true, y: 2000 };
  return { index: 2, holding: false, y: 2000 + (ms - 6600) / 2 };
}

test('director timing excludes holds and finds geometric midpoint despite easing and pixel plateaus', () => {
  const { frames, issues } = traceTravel(route, shot);
  assert.deepEqual(issues, []);
  assert.deepEqual(frames.map(f => f.p), [0, 0.5, 1]);
  assert.ok(Math.abs(frames[0].ms - begin) < 0.01);
  assert.ok(Math.abs(frames[2].ms - end) < 0.01);
  assert.ok(frames[1].ms > (begin + end) / 2);
  assert.ok(Math.abs(frames[1].y - 1600) <= 1);
});

test('data-travel=13700 reaches the director unchanged and a 3ms discrepancy still fails', () => {
  const { travelMs } = inventory([row]).scenes[0];
  const range = { start: 100, distance: 1370, travelMs, durationMs: 16000 };
  const read = ms => ms < 1000 ? { y: 100, index: 0, holding: true }
    : ms < 14700 ? { y: ms / 10, index: 0, holding: false } : { y: 1470, index: 1, holding: true };
  assert.deepEqual(traceTravel(range, read).issues, []);
  const mismatch = traceTravel({ ...range, travelMs: 13703 }, read);
  assert.match(mismatch.issues.join(), /travel 13700ms, expected 13703ms from data-travel/);
  assert.match(traceTravel({ ...range, travelMs: 13.7 }, read).issues.join(), /Invalid director range/);
});

test('director rejects wrong milliseconds, partial coverage, skipped midpoint and backwards movement', () => {
  const diagnose = (changes, read = shot) => traceTravel({ ...route, ...changes }, read).issues.join('\n');
  assert.match(diagnose({ travelMs: 3000 }), /travel 2750ms, expected 3000ms/);
  assert.match(diagnose({ start: 1300 }), /start: sonnetShot y=1200, expected 1300/);
  assert.match(diagnose({ start: 6000 }), /cannot reach/);
  assert.match(diagnose({}, ms => {
    const s = shot(ms);
    return { ...s, y: s.y <= 1200 ? s.y : Math.max(2000, s.y) };
  }), /middle: sonnetShot/);
  assert.match(diagnose({}, ms => {
    const s = shot(ms);
    if (ms > 3300 && ms < 3500) s.y -= 200;
    return s;
  }), /reversed/);
});

test('bad studio APIs fail closed without copying exception or resource content', () => {
  assert.match(traceTravel(route, null).issues.join(), /sonnetShot is missing/);
  assert.match(traceTravel(route, () => ({ index: 1, y: NaN })).issues.join(), /Invalid/);
  const result = traceTravel(route, () => { throw new Error('private payload'); });
  assert.deepEqual(result.frames, []);
  assert.match(result.issues.join(), /sonnetShot at 0ms/);
  assert.doesNotMatch(result.issues.join(), /payload/);
});
