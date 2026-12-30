import assert from 'node:assert/strict';
import test from 'node:test';
import { createDuet } from './two-voices-drawing.mjs';

function points(path) {
  assert.match(path, /^M\d+\.\d+,\d+\.\d+(?:L\d+\.\d+,\d+\.\d+)+$/);
  return path.slice(1).split('L').map(pair => pair.split(',').map(Number));
}

const span = values => Math.max(...values) - Math.min(...values);
const distance = ([x, y], [u, v]) => Math.hypot(x - u, y - v);

function smoothJoin(a, b, c) {
  const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
  return dot > 0.99 * distance(a, b) * distance(b, c);
}

test('zero, single, odd and even stroke counts; invalid inputs', () => {
  for (const count of [0, 1, 2, 5, 12]) {
    const { traces, left, right } = createDuet(count)(0.35);
    assert.equal(traces.length, count);
    assert.equal(new Set(traces).size, count);
    assert.ok(left.x < right.x && left.y > right.y);
  }
  for (const count of [-1, 1.5, NaN, Infinity]) {
    assert.throws(() => createDuet(count), RangeError);
  }
  const frame = createDuet(2);
  assert.throws(() => frame(NaN), RangeError);
  assert.throws(() => frame(Infinity), RangeError);
});

test('seven strokes begin as four lower-left and three upper-right shallow bows', () => {
  const { traces, left, right } = createDuet(7)(0);
  assert.ok(left.x < 400 && left.y > 190 && right.x > 400 && right.y < 190);
  traces.map(points).forEach((arc, i) => {
    assert.ok(arc.every(([x, y]) => i < 4 ? x < 400 && y > 190 : x > 400 && y < 190));
    const height = span(arc.map(([, y]) => y));
    assert.ok(height > 4 && height < 25);
    assert.ok(span(arc.map(([x]) => x)) > 220);
  });
});

test('the open strokes bend and turn before their tips meet', () => {
  for (const arc of createDuet(6)(0.4).traces.map(points)) {
    const first = arc[0];
    const last = arc.at(-1);
    assert.ok(span(arc.map(([, y]) => y)) > 100);
    assert.ok(distance(first, last) > 150);
    assert.ok(Math.abs(first[1] - last[1]) > 40);
  }
});

test('dense, smooth paths stay in view without jumping between samples', () => {
  const frame = createDuet(9);
  let previous;
  for (let step = 0; step <= 80; step++) {
    const arcs = frame(step / 100).traces.map(points);
    arcs.forEach((arc, i) => {
      assert.ok(arc.length >= 128);
      arc.forEach(([x, y], j) => {
        assert.ok(x >= 0 && x <= 800 && y >= 0 && y <= 380);
        if (j > 0) assert.ok(distance(arc[j - 1], arc[j]) < 5);
        if (j > 1) assert.ok(smoothJoin(arc[j - 2], arc[j - 1], arc[j]));
        if (previous) assert.ok(distance(previous[i][j], arc[j]) < 25);
      });
    });
    previous = arcs;
  }
});

test('the two moons intersect and close smoothly around the reported centers', () => {
  const { traces, left, right } = createDuet(8)(1);
  const separation = Math.hypot(right.x - left.x, right.y - left.y);
  assert.ok(separation > 24 && separation < 2 * (105 - 12));
  traces.map(points).forEach((arc, i) => {
    const center = i < 4 ? left : right;
    const radii = arc.map(p => distance(p, [center.x, center.y]));
    assert.ok(radii.every(r => Math.abs(r - 105) < 12));
    assert.ok(span(arc.map(([x]) => x)) > 185);
    assert.ok(span(arc.map(([, y]) => y)) > 185);
    assert.ok(distance(arc[0], arc.at(-1)) < 0.02);
    assert.ok(smoothJoin(arc.at(-2), arc[0], arc[1]));
  });
});

test('seeking is reversible, deterministic and stationary outside the motion', () => {
  const frame = createDuet(5);
  const times = [0, 0.11, 0.37, 0.63, 0.8];
  const forward = times.map(frame);
  for (let i = times.length - 1; i >= 0; i--) {
    assert.deepEqual(frame(times[i]), forward[i]);
  }
  assert.deepEqual(createDuet(5)(0.37), forward[2]);
  assert.deepEqual(frame(-1), forward[0]);
  assert.deepEqual(frame(0.9), forward.at(-1));
  assert.deepEqual(frame(1), forward.at(-1));
  assert.deepEqual(frame(2), forward.at(-1));
});

test('26 strokes close at rest and match on repeated and reverse seeks', () => {
  const forward = createDuet(26);
  const moving = forward(0.79);
  const rest = forward(0.8);
  assert.notDeepEqual(moving.traces, rest.traces);
  assert.equal(rest.traces.length, 26);
  for (const arc of rest.traces.map(points)) {
    assert.deepEqual(arc.at(-1), arc[0]);
  }

  const seek = createDuet(26);
  for (const time of [1, 1, 0.9, 0.8, 0.79, 0.79, 0.8, 2]) {
    assert.deepEqual(seek(time), time < 0.8 ? moving : rest);
  }
  assert.throws(() => seek(Infinity), RangeError);
  assert.throws(() => seek(NaN), RangeError);
});

test('mutating the first resting frame or a cache hit cannot affect another frame', () => {
  const frame = createDuet(26);
  const expected = createDuet(26)(1);
  const first = frame(0.8);
  const hit = frame(0.9);

  first.traces[0] = 'M0,0';
  first.left.x = -1;
  first.right.y = -1;
  assert.deepEqual(hit, expected);

  hit.traces.length = 0;
  hit.left.y = -1;
  hit.right.x = -1;
  assert.deepEqual(frame(1), expected);
});

test('equal-progress moving samples and the threshold edge are value-equal and isolated', () => {
  const frame = createDuet(26);
  const progresses = [0.13, 0.37, 0.759, 0.8 - Number.EPSILON];

  for (const progress of progresses) {
    const expected = createDuet(26)(progress);
    const first = frame(progress);
    assert.deepEqual(first, expected);

    first.traces[0] = 'M0.00,0.00';
    first.left.x = -1000;
    first.right.y = -1000;
    assert.deepEqual(frame(progress), expected);
    assert.deepEqual(frame(progress), expected);
  }
});

test('skipped progress and a separate duet instance remain history-independent', () => {
  const primary = createDuet(26);
  const unrelated = createDuet(26);

  const first = primary(0.2);
  assert.deepEqual(first, unrelated(0.2));
  first.traces[0] = 'M0.00,0.00';
  first.left.y = -1000;
  assert.deepEqual(unrelated(0.2), createDuet(26)(0.2));

  // Jump into the settled interval, then seek back to just below its boundary.
  assert.deepEqual(primary(0.8), createDuet(26)(0.8));
  assert.deepEqual(primary(0.8 - Number.EPSILON), createDuet(26)(0.8 - Number.EPSILON));
  assert.deepEqual(unrelated(0.61), createDuet(26)(0.61));
});
