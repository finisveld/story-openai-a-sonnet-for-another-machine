import assert from 'node:assert/strict';
import test from 'node:test';
import { cardWidth, createTrialStrips } from './trial-strips.mjs';

test('one point per trial, marked first, on the longest group’s grid', () => {
  const { rows } = createTrialStrips([2, 4, 1], [1, 0, 1]);
  assert.equal(cardWidth, 600);
  assert.deepEqual(rows, [
    [{ x: 75, marked: true }, { x: 225, marked: false }],
    [
      { x: 75, marked: false }, { x: 225, marked: false },
      { x: 375, marked: false }, { x: 525, marked: false },
    ],
    [{ x: 75, marked: true }],
  ]);
});

test('empty groups keep their indices without delaying a single trial', () => {
  for (const counts of [[], [0, 0]]) {
    const { rows, sample, sampleInk } = createTrialStrips(counts, counts);
    const empty = counts.map(() => []);
    assert.deepEqual(rows, empty);
    for (const render of [sample, sampleInk]) {
      assert.deepEqual(render(0.5), empty);
      assert.deepEqual(render(1), empty);
    }
  }
  const { rows, sample } = createTrialStrips([0, 1, 0], [0, 1, 0]);
  assert.deepEqual(rows, [[], [{ x: 300, marked: true }], []]);
  assert.deepEqual(sample(0.25), [[], [0.15625], []]);
  assert.deepEqual(sample(0.75), [[], [0.84375], []]);
});

test('rejects mismatched, sparse, non-numeric and impossible counts', () => {
  for (const invalid of [null, '1', {}, new Uint8Array([1])]) {
    assert.throws(() => createTrialStrips(invalid, [0]), TypeError);
    assert.throws(() => createTrialStrips([1], invalid), TypeError);
  }
  assert.throws(() => createTrialStrips([1], []), RangeError);
  assert.throws(() => createTrialStrips([], [0]), RangeError);
  assert.throws(() => createTrialStrips(Array(1), [0]), TypeError);
  assert.throws(() => createTrialStrips([1], Array(1)), TypeError);
  for (const bad of [undefined, null, '1', true, NaN, Infinity, 0.5, 2 ** 53]) {
    assert.throws(() => createTrialStrips([1, bad], [0, 0]), TypeError);
    assert.throws(() => createTrialStrips([1, 2], [0, bad]), TypeError);
  }
  for (const [total, hits] of [[-1, 0], [1, -1], [0, 1], [2, 3], [2 ** 32, 0]]) {
    assert.throws(() => createTrialStrips([total], [hits]), RangeError);
  }
});

test('frames hold the endpoints and stagger both rows and ticks', () => {
  const { sample, sampleInk } = createTrialStrips([2, 2], [0, 2]);
  for (const bad of [undefined, null, '0.5', true, NaN, Infinity, -Infinity]) {
    assert.throws(() => sample(bad), TypeError);
    assert.throws(() => sampleInk(bad), TypeError);
  }
  for (const p of [-1, 0]) assert.deepEqual(sample(p), [[0, 0], [0, 0]]);
  assert.deepEqual(sample(0.25), [[0.5, 0], [0, 0]]);
  assert.deepEqual(sample(0.5), [[1, 0.5], [0.5, 0]]);
  assert.deepEqual(sample(0.75), [[1, 1], [1, 0.5]]);
  for (const p of [1, 2]) assert.deepEqual(sample(p), [[1, 1], [1, 1]]);
});

test('inputs, read-only geometry and returned frames are independent snapshots', () => {
  const totals = [2, 2];
  const marked = [1, 2];
  const { rows, sample, sampleInk } = createTrialStrips(totals, marked);
  const frame = sample(0.5);
  const ink = sampleInk(1);
  totals.length = 0;
  marked.fill(0);
  frame[0][0] = -1;
  frame[1].pop();
  ink[1][0].accent = 0;
  ink[0].pop();
  assert.equal(ink[1][1].accent, 1);
  assert.deepEqual(sampleInk(1).map(row => row.map(tick => tick.accent)), [[1, 0], [1, 1]]);
  assert.throws(() => { rows[0][0].marked = false; }, TypeError);
  assert.throws(() => rows[1].pop(), TypeError);
  assert.throws(() => rows.reverse(), TypeError);
  assert.deepEqual(sample(0.5), [[1, 0.5], [0.5, 0]]);
  assert.deepEqual(rows.map(row => row.filter(point => point.marked).length), [1, 2]);
});

test('every tick grows continuously and seeking backwards replays the same frames', () => {
  const totals = Object.freeze([7, 0, 1, 4]);
  const marked = Object.freeze([3, 0, 1, 0]);
  const { sample } = createTrialStrips(totals, marked);
  const steps = 128;
  const frames = Array.from({ length: steps + 1 }, (_, k) => sample(k / steps));
  for (const frame of frames) assert.deepEqual(frame.map(row => row.length), totals);
  for (let i = 0; i < totals.length; i++) {
    for (let j = 0; j < totals[i]; j++) {
      const values = frames.map(frame => frame[i][j]);
      assert.equal(values[0], 0);
      assert.equal(values[steps], 1);
      for (let k = 1; k <= steps; k++) {
        const delta = values[k] - values[k - 1];
        // Smoothstep's peak slope is 1.5; every tick gets at least half the shot.
        assert.ok(delta >= 0 && delta <= 3 / steps + 1e-12);
      }
    }
  }
  for (let k = steps; k >= 0; k--) assert.deepEqual(sample(k / steps), frames[k]);
  assert.deepEqual(sample(0.37), createTrialStrips(totals, totals).sample(0.37));
});

test('ink holds endpoints and changes from grey to colour at halfway', () => {
  const { sampleInk } = createTrialStrips([0, 1, 0], [0, 1, 0]);
  for (const [t, base, accent] of [
    [-1, 0, 0], [0, 0, 0], [0.125, 0.15625, 0],
    [0.5, 1, 0],
    [0.875, 1, 0.84375], [1, 1, 1], [2, 1, 1],
  ]) {
    assert.deepEqual(sampleInk(t), [[], [{ base, accent }], []]);
  }
});

test('ink stays synchronized and reversible for zero, sparse, dense and all hits', () => {
  const totals = [1, 0, 97, 97, 97, 97, 1];
  const marked = [1, 0, 0, 1, 96, 97, 0];
  const { sampleInk } = createTrialStrips(totals, marked);
  const steps = 64;
  const frames = Array.from({ length: steps + 1 }, (_, k) => sampleInk(k / steps));
  for (let k = steps; k >= 0; k--) {
    const frame = sampleInk(k / steps);
    assert.deepEqual(frame, frames[k]);
    assert.deepEqual(frame.map(row => row.length), totals);
    const { base, accent } = frame[0][0];
    if (k <= steps / 2) assert.equal(accent, 0);
    if (k >= steps / 2) assert.equal(base, 1);
    for (const channel of ['base', 'accent']) {
      const value = frame[0][0][channel];
      assert.ok(value >= 0 && value <= 1);
      if (k > 0) {
        const delta = value - frames[k - 1][0][0][channel];
        assert.ok(delta >= 0 && delta <= 3 / steps);
      }
    }
    frame.forEach((row, i) => row.forEach((tick, j) => {
      assert.equal(tick.base, base);
      assert.equal(tick.accent, j < marked[i] ? accent : 0);
    }));
  }
});

test('19/47 and 0/22: all 69 bases precede any colour in SVG order', () => {
  const { sampleInk } = createTrialStrips([47, 22], [19, 0]);
  for (const [t, base, accent] of [
    [0.25, 0.5, 0], [0.5, 1, 0], [0.75, 1, 0.5], [1, 1, 1],
  ]) {
    const frame = sampleInk(t);
    assert.deepEqual(frame.map(row => row.length), [47, 22]);
    frame.flat().forEach((tick, index) => {
      assert.deepEqual(tick, { base, accent: index < 19 ? accent : 0 });
    });
  }
});

test('fractional pitches leave non-overlapping strokes inside each SVG', () => {
  for (const largest of [1, 7, 97, 1009]) {
    const totals = [1, largest, Math.floor(largest / 2)];
    const marked = totals.map(n => Math.floor(n / 2));
    const { rows } = createTrialStrips(totals, marked);
    const pitch = cardWidth / largest;
    const halfStroke = Math.min(3, 0.6 * pitch) / 2;
    rows.forEach((row, i) => {
      assert.equal(row.length, totals[i]);
      let right = 0;
      row.forEach(({ x, marked: hit }, j) => {
        assert.equal(hit, j < marked[i]);
        assert.equal(x, rows[1][j].x);
        if (j > 0) assert.ok(Math.abs(x - row[j - 1].x - pitch) < 1e-10);
        assert.ok(x - halfStroke > right);
        right = x + halfStroke;
        assert.ok(right < cardWidth);
      });
    });
  }
});
