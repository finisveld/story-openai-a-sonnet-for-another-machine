import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOTAL, INKED, SHIFT, tidePrefix, tideCount, tideFrame, tideMarks, markTransform,
  tidePlate, tideSample, tideBand, mountWorkTide,
} from './work-tide.mjs';

const numbers = transform => transform.match(/-?\d+(?:\.\d+)?/g).map(Number);

// The paths fit in a 12 by 7 box. Use the actual SVG matrices, including the
// shear of the curled paper, to check the clearance between successive rows.
function box(transform) {
  const args = numbers(transform);
  const [sx, skew, , sy, x, y] = args.length === 2 ? [1, 0, 0, 1, ...args] : args;
  const h = Math.abs(skew) * 6 + sy * 3.5;
  return { x, left: x - sx * 6, right: x + sx * 6, top: y - h, bottom: y + h };
}

test('the static forme has 1,119 distinct positions, with 905 inked and 214 blind', () => {
  const marks = tideMarks();
  assert.deepEqual(marks, tideMarks());
  assert.equal(marks.length, 1119);
  assert.equal(TOTAL, marks.length);
  assert.equal(INKED, 905);
  assert.equal(marks.filter(m => m.layer === 0).length, INKED);
  assert.equal(marks.filter(m => m.layer === 1).length, 214);
  const positions = new Set();
  for (const [i, mark] of marks.entries()) {
    assert.equal(mark.index, i);
    assert.ok(Number.isInteger(mark.cut) && mark.cut >= 0 && mark.cut < 5);
    positions.add(markTransform(i, tideFrame(0).front));
  }
  assert.equal(positions.size, TOTAL);
});

test('the meter counts each centre crossing, including all half-step ties', () => {
  const start = tideFrame(0).front;
  const travel = tideFrame(1).front - start;
  for (let i = 0; i < TOTAL; i++) {
    const at = (i + 0.5 - start) / travel;
    const before = tideFrame(at - 0.01 / travel);
    const tie = tideFrame(at);
    const after = tideFrame(at + 0.01 / travel);
    assert.equal(before.count, i);
    assert.equal(tie.count, i + 1);
    assert.equal(after.count, i + 1);
    const offset = frame => box(markTransform(i, frame.front)).x - numbers(frame.parts.bend)[0];
    assert.ok(offset(before) < 0 && offset(after) > 0);
    assert.ok(Math.abs(offset(tie)) < 0.0011);
  }
});

test('the printed field clears both spindles, stays legible over the bend and conserves paper', () => {
  for (let step = 0; step <= 40; step++) {
    const { parts, count, front } = tideFrame(step / 40);
    const feed = numbers(parts.feed)[0] * 64;
    const take = numbers(parts.take)[0] * 64;
    const fold = numbers(parts.bend)[0];
    // Radii have been rounded as SVG scale factors, to 0.001.
    assert.ok(Math.abs(feed ** 2 + take ** 2 - 74 ** 2 - 44 ** 2) < 8);
    assert.ok(numbers(parts.supply)[2] > 0 && numbers(parts.receive)[2] < 0);
    const rows = [];
    let received = 0;
    for (let i = 0; i < TOTAL; i++) {
      const mark = box(markTransform(i, front));
      if (mark.x >= fold - 0.0011) received++;
      assert.ok(mark.left > 108 + feed && mark.right < 1172 - take);
      assert.ok(mark.top > 100 && mark.bottom < 434);
      const row = i % 28;
      if (rows[row]) assert.ok(mark.right < rows[row].left);
      if (row) assert.ok(mark.top > rows[row - 1].bottom);
      rows[row] = mark;
    }
    assert.equal(received, count);
  }
});

test('build inputs are repeatable and fragment names do not depend on render order', () => {
  const render = instance => JSON.stringify([tidePrefix(instance), tideCount(TOTAL), tidePlate(), tideBand(tideFrame(0).front)]);
  const first = render();
  const extra = render('spread-2');
  assert.equal(tidePrefix(), 'work-tide-');
  assert.equal(tidePrefix(0), 'work-tide-0-');
  assert.notEqual(first, extra);
  assert.equal(render('spread-2'), extra);
  assert.equal(render(), first);
  assert.match(tidePrefix('卷一) #b'), /^[A-Za-z0-9_-]+$/);
  assert.notEqual(tidePrefix(' '), tidePrefix('_20_'));
  assert.deepEqual([0, 905, 999, 1000, 1119].map(tideCount), ['0', '905', '999', '1,000', '1,119']);
});

// Read the anchors in the actual compound SVG strings. Every M (absolute)
// starts one sort; the remaining m's are local strokes, including the hole.
function anchors(d) {
  return d.split('M').slice(1).map(glyph => {
    const i = glyph.indexOf('m');
    const [x, y] = numbers(glyph.slice(0, i));
    return { x, y, outline: glyph.slice(i) };
  });
}

function edgeAt(d) {
  const [, top, x0, x1, bottom] = numbers(d);
  return y => x0 + (x1 - x0) * (y - top) / (bottom - top);
}

test('both flat clips and the curved band partition the same 905/214 slots at every column change', () => {
  const columns = tidePlate();
  const marks = tideMarks();
  const flats = [0, 1].map(layer => columns.flatMap(column => anchors(column[layer])));
  const blind = anchors(tideSample(1))[0].outline;
  assert.deepEqual(flats.map(layer => layer.length), [905, 214]);
  assert.ok(flats[1].every(g => g.outline === blind));
  assert.equal(new Set(flats[0].map(g => g.outline)).size, 5);
  assert.ok(flats[0].every(g => g.outline !== blind));

  const fronts = [tideFrame(0).front, tideFrame(0.5).front, tideFrame(1).front];
  for (let col = 0; col <= 40; col++) {
    for (const edge of [28 * col - 40, 28 * col + 40]) fronts.push(edge - 0.01, edge, edge + 0.01);
  }
  const centre = (x, y) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
  for (const front of fronts) {
    const { paths, clips } = tideBand(front);
    const [left, right] = clips.map(edgeAt);
    const visible = new Map();
    let moving = 0;
    for (const layer of [0, 1]) {
      const sorts = anchors(paths[layer]);
      moving += sorts.length;
      for (const { x, y, outline } of sorts) {
        if (layer === 1) assert.equal(outline.split('z').length, 3, 'blind sort retains its counter');
        visible.set(centre(x, y), layer);
      }
      let count = sorts.length;
      for (const { x, y } of flats[layer]) {
        // Corners reach at most 6 + 3.5 * (19.2 / 28) / 11 from the centre line.
        assert.ok(Math.min(Math.abs(x - left(y)), Math.abs(x - right(y))) > 6.25);
        if (x < left(y)) { visible.set(centre(x, y), layer); count++; }
        if (x > right(y)) { visible.set(centre(x + SHIFT, y), layer); count++; }
      }
      assert.equal(count, layer === 0 ? 905 : 214);
    }
    assert.ok(moving <= 4 * 28);
    assert.equal(visible.size, TOTAL);
    for (const mark of marks) {
      const [x, y] = numbers(markTransform(mark.index, front)).slice(-2);
      assert.equal(visible.get(centre(x, y)), mark.layer);
    }
  }
});

class Element {
  listeners = new Set();
  writes = 0;
  _text = '0';
  _disabled = true;
  get textContent() { return this._text; }
  set textContent(text) { this._text = text; this.writes++; }
  get disabled() { return this._disabled; }
  set disabled(flag) { this._disabled = flag; this.writes++; }
  constructor(attributes = {}) { this.attributes = attributes; }
  getAttribute(key) { return this.attributes[key]; }
  setAttribute(key, value) { this.attributes[key] = String(value); this.writes++; }
  addEventListener(type, handler) { assert.equal(type, 'click'); this.listeners.add(handler); }
  removeEventListener(type, handler) { assert.equal(type, 'click'); this.listeners.delete(handler); }
  click() { if (!this.disabled) this.listeners.forEach(handler => handler()); }
}

function plate(...flags) {
  const initial = tideFrame(0);
  const initialBand = tideBand(initial.front);
  const classes = new Set(flags);
  const counter = new Element();
  const keys = [0, 1].map(() => new Element({ 'aria-pressed': 'false' }));
  const layers = initial.light.density.map(d => new Element({ opacity: String(d) }));
  const parts = Object.fromEntries(Object.entries(initial.parts).map(([name, transform]) => [name, new Element({ transform })]));
  const clips = initialBand.clips.map(d => new Element({ d }));
  const paths = initialBand.paths.map(d => new Element({ d }));
  const root = {
    ownerDocument: { documentElement: { classList: { contains: name => classes.has(name) } } },
    querySelectorAll: selector => ({
      '[data-wt-key]': keys, '[data-wt-layer]': layers, '[data-wt-clip]': clips, '[data-wt-band]': paths,
    })[selector],
    querySelector: selector => selector === '[data-wt-count]' ? counter : parts[selector.match(/part="(\w+)"/)[1]],
  };
  const pressed = () => keys.map(key => key.getAttribute('aria-pressed'));
  const density = () => layers.map(layer => Number(layer.getAttribute('opacity')));
  const all = [counter, ...keys, ...layers, ...clips, ...paths, ...Object.values(parts)];
  const writes = () => all.reduce((sum, el) => sum + el.writes, 0);
  const slotWrites = () => [...paths, ...clips].reduce((sum, el) => sum + el.writes, 0);
  const snapshot = () => JSON.stringify([counter.textContent, keys.map(key => key.disabled), all.map(el => el.attributes)]);
  function verify(t) {
    const expected = tideFrame(t);
    assert.equal(counter.textContent, expected.count.toLocaleString('en-US'));
    assert.deepEqual(pressed(), [0, 1].map(i => String(expected.light.selected === i)));
    assert.deepEqual(density(), expected.light.density);
    for (const [name, part] of Object.entries(parts)) assert.equal(part.getAttribute('transform'), expected.parts[name]);
    const expectedBand = tideBand(expected.front);
    assert.deepEqual(clips.map(el => el.getAttribute('d')), expectedBand.clips);
    assert.deepEqual(paths.map(el => el.getAttribute('d')), expectedBand.paths);
  }
  return { root, classes, keys, counter, pressed, density, writes, slotWrites, snapshot, verify };
}

test('arbitrary seeks, backward travel and repeated end samples match a direct render', () => {
  const scene = plate();
  const tide = mountWorkTide(scene.root);
  for (const t of [0, -1, 1, 1.2, 0.31, 0.94, 0.04, 0.5, 0.499, 0, 1, 0]) {
    tide.paint(t);
    scene.verify(t);
  }
  assert.equal(scene.counter.textContent, '0');
  tide.paint(1);
  assert.equal(scene.counter.textContent, '1,119');
  tide.paint(0.5);
  assert.equal(scene.counter.textContent, '560');
  const previous = scene.slotWrites();
  tide.paint(0.5001);
  scene.verify(0.5001);
  assert.equal(scene.slotWrites() - previous, 2, 'only two paths move within a column');
  tide.destroy();
});

test('a manual choice survives repeat samples, then scrolling resumes the two automatic highlights', () => {
  const scene = plate();
  const tide = mountWorkTide(scene.root);
  tide.paint(0.24);
  assert.deepEqual(scene.pressed(), ['true', 'false']);
  const ink = scene.density();
  const writes = scene.slotWrites();
  scene.keys[0].click();
  tide.paint(0.24);
  assert.deepEqual(scene.pressed(), ['true', 'false']);
  scene.keys[0].click();
  assert.deepEqual(scene.pressed(), ['false', 'false']);
  scene.keys[1].click();
  tide.paint(0.24);
  assert.equal(scene.slotWrites(), writes);
  tide.paint(0.24 + Number.EPSILON);
  assert.deepEqual(scene.pressed(), ['false', 'true']);
  assert.ok(scene.density()[0] < ink[0] && scene.density()[1] > ink[1]);
  tide.paint(0.239);
  scene.verify(0.239);
  tide.paint(0.72);
  assert.deepEqual(scene.pressed(), ['false', 'true']);
  scene.keys[0].click();
  tide.paint(0.72);
  assert.deepEqual(scene.pressed(), ['true', 'false']);
  tide.paint(0.73);
  scene.verify(0.73);
  tide.destroy();
});

test('moving permits input; directing overrides it even on entry at exactly the same sample', () => {
  const scene = plate('moving');
  const tide = mountWorkTide(scene.root);
  tide.paint(0.3);
  scene.keys[1].click();
  tide.paint(0.3);
  assert.deepEqual(scene.pressed(), ['false', 'true']);
  const manual = scene.snapshot();
  const writes = scene.slotWrites();
  scene.classes.add('directing');
  tide.paint(0.3);
  assert.ok(scene.keys.every(key => key.disabled));
  scene.keys[1].click();
  scene.verify(0.3);
  scene.classes.delete('directing');
  tide.paint(0.3);
  assert.equal(scene.snapshot(), manual, 'leaving a still shot restores the reader choice');
  assert.equal(scene.slotWrites(), writes);

  scene.classes.add('directing');
  for (const t of [0.3, 1, 0.91, 0.5, 0, 0.24, 0.9, 0.3]) {
    tide.paint(t);
    const fresh = plate('directing');
    const direct = mountWorkTide(fresh.root);
    direct.paint(t);
    assert.equal(scene.snapshot(), fresh.snapshot());
    direct.destroy();
  }
  scene.classes.delete('directing');
  tide.paint(0.3);
  scene.verify(0.3); // actual travel cleared the old choice
  tide.destroy();
});

test('a constant sample does zero DOM writes, including the counter, keys and opacity', () => {
  const scene = plate('moving');
  const tide = mountWorkTide(scene.root);
  for (const t of [0, 0.48, 0.74, 1]) {
    tide.paint(t);
    scene.keys[0].click();
    for (const director of [false, true]) {
      if (director) scene.classes.add('directing');
      tide.paint(t);
      const before = scene.writes();
      const still = scene.snapshot();
      for (let i = 0; i < 250; i++) tide.paint(t);
      assert.equal(scene.writes(), before);
      assert.equal(scene.snapshot(), still);
    }
    scene.classes.delete('directing');
    tide.paint(t);
  }
  tide.destroy();
});

test('a full round trip has symmetric bounded cost; even end-to-end jumps touch only two clips', () => {
  const scene = plate('moving', 'directing');
  const tide = mountWorkTide(scene.root);
  function cost(t) {
    const before = scene.writes();
    const slots = scene.slotWrites();
    tide.paint(t);
    const total = scene.writes() - before;
    const field = scene.slotWrites() - slots;
    assert.ok(total <= 18); // 9 mechanical transforms, 4 field paths, 4 cue attributes, 1 counter
    assert.ok(field <= 4);
    return { total, field };
  }
  const start = scene.snapshot();
  const forward = [];
  const slots = scene.slotWrites();
  for (let i = 1; i <= 240; i++) forward.push(cost(i / 240));
  for (let i = 239; i >= 0; i--) assert.deepEqual(cost(i / 240), forward[i]);
  assert.equal(scene.snapshot(), start);
  // Two active paths per step + two cuts crossing 40 columns in each direction.
  assert.ok(scene.slotWrites() - slots <= 2 * 480 + 2 * 40 * 2);
  for (let i = 0; i < 20; i++) {
    assert.equal(cost(1).field, 2);
    assert.equal(cost(0).field, 2);
  }
  assert.equal(scene.snapshot(), start);
  tide.destroy();
});

test('destroy restores the static plate, detaches once, and leaves another instance untouched', () => {
  const a = plate();
  const b = plate();
  const first = mountWorkTide(a.root);
  const second = mountWorkTide(b.root);
  first.paint(0.6);
  second.paint(1);
  a.keys[0].click();
  first.destroy();
  first.destroy();
  first.paint(0.9);
  a.verify(0);
  b.verify(1);
  assert.ok(a.keys.every(key => key.disabled && key.listeners.size === 0));
  assert.ok(b.keys.every(key => !key.disabled && key.listeners.size === 1));
  const next = mountWorkTide(a.root);
  a.keys[1].click();
  next.paint(0);
  assert.deepEqual(a.pressed(), ['false', 'true']);
  next.destroy();
  a.verify(0);
  second.destroy();
});
