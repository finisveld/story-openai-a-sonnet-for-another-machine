import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mountClassMotion } from './class-motion.mjs';
import { mountPaperWitness } from './paper-witness.mjs';

// Supply just the scene's DOM boundary. Keep the real driver for the cases
// where an identical progress value may or may not represent a new frame.
function fixture() {
  const props = new Map();
  const stage = {};
  const page = { style: {
    setProperty: (key, value) => props.set(key, value),
    removeProperty: key => props.delete(key),
  } };
  const marks = [0, 1, 2].map(i => Object.assign(new EventTarget(), {
    pressed: String(i === 2),
    setAttribute(key, value) {
      assert.equal(key, 'aria-pressed');
      this.pressed = value;
    },
  }));
  const columns = [0, 1].map(i => Object.assign(new EventTarget(), {
    dataset: { pwColumn: String(i) }, hidden: true,
    toggleAttribute(name, value) {
      assert.equal(name, 'data-pw-focused');
      this.focused = value;
    },
  }));
  const flags = new Set();
  const view = Object.assign(new EventTarget(), { scrollY: 42 });
  const root = Object.assign(new EventTarget(), {
    ownerDocument: { defaultView: view, documentElement: { classList: { contains: key => flags.has(key) } } },
    dataset: { motion: 'witness' },
    querySelector: selector => ({ '.pw-frame': page, ':scope > .class-stage': stage })[selector],
    querySelectorAll: selector => ({ 'button.pw-mark': marks, '[data-pw-column]': columns })[selector] ?? [],
  });
  function state() {
    const pressed = marks.map(mark => mark.pressed);
    assert.equal(pressed.filter(value => value === 'true').length, 1);
    return { selected: pressed.indexOf('true'), style: Object.fromEntries(props) };
  }
  function click(i, targets = marks) {
    root.dispatchEvent(new Event('click'));
    targets[i].dispatchEvent(new Event('click'));
  }
  return { root, stage, flags, view, columns, click, tap: i => click(i, columns), state,
    value: name => parseFloat(props.get(`--pw-${name}`)) };
}

function clock(view) {
  let next = 0;
  const pending = new Map();
  const reduced = { matches: false };
  view.matchMedia = () => reduced;
  view.requestAnimationFrame = fn => { pending.set(next, fn); return next++; };
  view.cancelAnimationFrame = id => pending.delete(id);
  function tick(time) {
    assert.equal(pending.size, 1);
    const [id, fn] = pending.entries().next().value;
    pending.delete(id);
    fn(time);
  }
  return { pending, reduced, tick };
}

test('template, SVG references and CSS agree with the mounted scene', () => {
  const source = readFileSync(new URL('../components/PaperWitness.astro', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../paper-witness.css', import.meta.url), 'utf8');
  assert.match(source, /---\s*<div class="class-trip" data-motion="witness" data-travel="34500">\s*<figure class="class-stage">/);
  assert.match(source, /<\/figure>\s*<\/div>\s*$/);
  assert.doesNotMatch(source, /<(script|link|style)\b|\bimport\s/);
  assert.equal(source.match(/class="pw-frame"/g)?.length, 1);
  assert.equal(source.match(/class="pw-print"/g)?.length, 2);
  const sheet = source.slice(source.indexOf('class="pw-sheet"'), source.indexOf('class="pw-mail pw-over"'));
  assert.deepEqual([...sheet.matchAll(/data-pw-column="(\d)"[^>]* hidden/g)].map(m => m[1]), ['0', '1']);
  assert.match(css, /\[data-pw-column\]:not\(\[hidden\]\)[^{]*\{[^}]*pointer-events: auto/);
  assert.match(source, /labels\.map\(\(label, i\) => \(\s*<button type="button" class="pw-mark" aria-pressed=/);
  const ids = [...source.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.ok(ids.length > 0 && ids.every(id => id.startsWith('pw-')));
  assert.equal(ids.length, new Set(ids).size);
  for (const [, id] of source.matchAll(/(?:href="#|url\(#)([\w-]+)/g)) assert.ok(ids.includes(id), id);
  const f = fixture();
  const scene = mountPaperWitness(f.root);
  scene.paint(1);
  for (const key of Object.keys(f.state().style)) assert.ok(css.includes(`var(${key},`), key);
  scene.destroy();
});

test('envelope clears before the hinge opens; no leaf or letter is ever mirrored', () => {
  const f = fixture();
  const scene = mountPaperWitness(f.root);
  const v = f.value;
  scene.paint(0);
  assert.deepEqual([v('mail'), v('lid'), v('lining'), v('verso'), v('face')], [1, 1, 0, 1, 0]);
  scene.paint(.24);
  assert.deepEqual([v('lid'), v('lining'), v('verso'), v('face')], [0, 1, 1, 0]);
  assert.ok(v('mail-y') > 60 && v('y') < -40);
  let previous = 0;
  for (let i = 0; i <= 1000; i++) {
    scene.paint(i / 1000);
    for (const [key, value] of Object.entries(f.state().style)) {
      assert.ok(Number.isFinite(parseFloat(value)), key);
    }
    for (const [front, back] of [['lid', 'lining'], ['face', 'verso']]) {
      assert.ok(v(front) >= 0 && v(back) >= 0);
      assert.ok(v(front) + v(back) <= 1);
      assert.equal(v(front) * v(back), 0);
    }
    assert.ok(v('face') >= previous && v('face') - previous < .04);
    if (v('face') > 0) assert.ok(v('mail-y') > 100);
    if (v('focus') > 0) assert.equal(v('face'), 1);
    previous = v('face');
  }
  assert.deepEqual([v('mail'), v('face'), v('x'), v('y'), v('scale'), v('coda')], [0, 1, 0, 0, 1, 1]);
  scene.destroy();
});

test('both close-ups center a column; the pan keeps its lens and brightens the valve', () => {
  const f = fixture();
  const scene = mountPaperWitness(f.root);
  let lastX = Infinity;
  let lastHeat = 0;
  for (let i = 54; i <= 82; i++) {
    scene.paint(i / 100);
    const zoom = f.value('scale');
    assert.ok(Math.abs(zoom - 1.52) < 1e-9);
    const project = y => .5 + (y - .5 + f.value('y') / 100) * zoom;
    assert.ok(project(.19) >= -.001 && project(.92) < 1.12);
    assert.ok(f.value('x') <= lastX && f.value('heat') >= lastHeat);
    lastX = f.value('x');
    lastHeat = f.value('heat');
  }
  assert.equal(lastHeat, 1);
  const poses = [.56, .79, 1].map((t, index) => {
    scene.paint(t);
    assert.equal(f.state().selected, index);
    assert.equal(f.value('x'), [24, -24, 0][index]);
    return f.state();
  });
  for (const i of [1, 2, 0, 0, 1]) {
    f.click(i);
    assert.deepEqual(f.state(), poses[i]);
  }
  scene.destroy();
  f.click(0);
  assert.deepEqual(f.state(), { selected: 2, style: {} });
});

test('seeking backwards, skipping frames and re-painting after input are history independent', () => {
  const f = fixture();
  const scene = mountPaperWitness(f.root);
  const times = Array.from({ length: 121 }, (_, i) => i / 120);
  const expected = times.map(t => { scene.paint(t); return f.state(); });
  for (let i = times.length - 1; i >= 0; i--) {
    scene.paint(times[i]);
    assert.deepEqual(f.state(), expected[i]);
    f.click(i % 3);
    scene.paint(times[(i * 47) % times.length]);
    scene.paint(times[i]);
    assert.deepEqual(f.state(), expected[i]);
  }
  scene.destroy();
});

test('only an unfolded sheet accepts column hits; the same column toggles, the other selects', () => {
  const f = fixture();
  const scene = mountPaperWitness(f.root);
  for (const t of [0, .35, .395, .396, 1, .2]) {
    scene.paint(t);
    const before = f.state();
    assert.ok(f.columns.every(column => column.hidden === (t < .396)));
    f.tap(0);
    if (t < .396) {
      assert.deepEqual(f.state(), before);
      continue;
    }
    assert.equal(f.state().selected, 0);
    f.root.ownerDocument.documentElement.clientWidth = 1280;
    f.view.innerHeight = 720;
    f.columns[1].dispatchEvent(Object.assign(new Event('click'), { clientX: 1240, clientY: 685 }));
    assert.equal(f.state().selected, 0);
    f.tap(1);
    assert.equal(f.value('x'), -24);
    assert.deepEqual(f.columns.map(column => column.focused), [false, true]);
    f.tap(1);
    assert.equal(f.value('coda'), 1);
    f.click(0);
    f.tap(0);
    assert.equal(f.state().selected, 2);
  }
  scene.destroy();
});

test('retarget from the displayed pose without replaying the pan or accepting stale callbacks', () => {
  const f = fixture();
  const { tick, pending } = clock(f.view);
  const scene = mountPaperWitness(f.root);
  scene.paint(1);
  const whole = f.state();
  f.tap(0);
  assert.deepEqual(f.state().style, whole.style);
  tick(0);
  tick(180);
  const midway = f.state().style;
  assert.ok(f.value('x') > 0 && f.value('x') < 24);
  const stale = pending.values().next().value;
  f.tap(1);
  stale(900);
  tick(200);
  assert.deepEqual(f.state().style, midway);
  tick(900);
  assert.equal(f.value('x'), -24);
  f.click(0);
  tick(950);
  tick(1500);
  assert.equal(f.value('x'), 24);
  f.tap(0);
  tick(1550);
  tick(1770);
  assert.ok(f.value('x') > 0 && f.value('x') < 24);
  tick(2200);
  assert.deepEqual(f.state(), whole);
  assert.equal(pending.size, 0);
  scene.destroy();
});

test('scroll reversal, absolute paints, control takeover and destroy cancel pending motion', () => {
  const f = fixture();
  const { tick, pending, reduced } = clock(f.view);
  const scene = mountPaperWitness(f.root);
  scene.paint(.625);
  const recorded = f.state();
  f.tap(1);
  tick(0);
  tick(100);
  f.view.scrollY++;
  f.view.dispatchEvent(new Event('scroll'));
  f.view.scrollY--;
  f.view.dispatchEvent(new Event('scroll'));
  assert.equal(pending.size, 0);
  assert.deepEqual(f.state(), recorded);
  f.tap(0);
  scene.paint(.625);
  assert.equal(pending.size, 0);
  assert.deepEqual(f.state(), recorded);
  f.tap(1);
  f.flags.add('recording');
  tick(200);
  assert.deepEqual(f.state(), recorded);
  f.tap(1);
  assert.equal(f.value('x'), -24);
  assert.equal(pending.size, 0);
  f.flags.clear();
  reduced.matches = true;
  f.tap(1);
  assert.equal(f.value('coda'), 1);
  assert.equal(pending.size, 0);
  reduced.matches = false;
  f.tap(0);
  const stale = pending.values().next().value;
  scene.destroy();
  stale(500);
  f.click(1);
  f.tap(0);
  f.view.scrollY++;
  f.view.dispatchEvent(new Event('scroll'));
  assert.equal(pending.size, 0);
  assert.ok(f.columns.every(column => column.hidden));
  assert.deepEqual(f.state(), { selected: 2, style: {} });
});

test('class-motion protects stationary choices but scroll and recording take over, including holds', () => {
  const f = fixture();
  const media = Object.assign(new EventTarget(), { matches: false });
  let sample;
  const cleanup = mountClassMotion([f.root], new Map([['witness', mountPaperWitness]]), (root, stage, next) => {
    assert.equal(root, f.root);
    assert.equal(stage, f.stage);
    sample = progress => next({ progress, travel: 1000 });
    return () => { sample = undefined; };
  }, media);
  assert.equal(f.value('coda'), 1);
  f.click(0);
  assert.equal(f.state().selected, 0);
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  sample(.79);
  const right = f.state();
  f.tap(0);
  sample(.79);
  assert.equal(f.state().selected, 0);
  f.view.scrollY++;
  sample(.79);
  assert.deepEqual(f.state(), right);
  f.click(2);
  f.view.scrollY++;
  sample(.56);
  assert.equal(f.state().selected, 0);
  f.click(1);
  f.flags.add('recording');
  sample(.56);
  assert.equal(f.state().selected, 0);
  media.matches = false;
  media.dispatchEvent(new Event('change'));
  assert.equal(sample, undefined);
  assert.equal(f.value('coda'), 1);
  cleanup();
  f.click(0);
  assert.deepEqual(f.state(), { selected: 2, style: {} });
});
