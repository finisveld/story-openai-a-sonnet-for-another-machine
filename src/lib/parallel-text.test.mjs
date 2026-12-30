import assert from 'node:assert/strict';
import test from 'node:test';
import { proofDifference, proofRows } from './parallel-text.mjs';

test('empty paper has no rows, marks, or percentage', () => {
  const { rows, marks, percent, sample } = proofRows(0, 0, 3);
  assert.equal(rows, 0);
  assert.deepEqual(marks, []);
  assert.equal(percent, '—');
  assert.deepEqual(sample(0.5), []);
  assert.throws(() => sample(NaN), TypeError);
});

test('unit cells are centered in row-major order with paired items first', () => {
  const { rows, marks, percent } = proofRows(5, 3, 2);
  assert.equal(rows, 3);
  assert.deepEqual(marks, [
    { x: 0.5, y: 0.5, paired: true },
    { x: 1.5, y: 0.5, paired: true },
    { x: 0.5, y: 1.5, paired: true },
    { x: 1.5, y: 1.5, paired: false },
    { x: 0.5, y: 2.5, paired: false },
  ]);
  assert.equal(percent, '60.0%');
});

test('percent keeps one decimal at both extremes and rounds to nearest tenth', () => {
  assert.equal(proofRows(1, 0, 1).percent, '0.0%');
  assert.equal(proofRows(1, 1, 1).percent, '100.0%');
  assert.equal(proofRows(3, 1, 1).percent, '33.3%');
  assert.equal(proofRows(3, 2, 1).percent, '66.7%');
  assert.equal(proofRows(2000, 3, 50).percent, '0.2%');
});

test('page differences show a smaller sample and a larger paired share', () => {
  const first = { total: 121, paired: 18 };
  const second = { total: 80, paired: 62 };
  assert.deepEqual(proofDifference(first, second), {
    pairedChange: 44, totalChange: -41, pointChange: '+62.6',
  });
  assert.deepEqual(proofDifference(second, first), {
    pairedChange: -44, totalChange: 41, pointChange: '-62.6',
  });
});

test('an empty page suppresses only the point difference', () => {
  const empty = { total: 0, paired: 0 };
  const page = { total: 5, paired: 2 };
  assert.deepEqual(proofDifference(empty, page), {
    pairedChange: 2, totalChange: 5, pointChange: '—',
  });
  assert.deepEqual(proofDifference(page, empty), {
    pairedChange: -2, totalChange: -5, pointChange: '—',
  });
  assert.deepEqual(proofDifference(empty, empty), {
    pairedChange: 0, totalChange: 0, pointChange: '—',
  });
});

test('point differences round only after subtracting the original fractions', () => {
  const third = { total: 3, paired: 1 };
  // Subtracting the displayed 66.7 and 33.3 would give 33.4 instead.
  assert.equal(proofDifference(third, { total: 3, paired: 2 }).pointChange, '+33.3');
  assert.equal(proofDifference(third, { total: 6, paired: 2 }).pointChange, '0.0');
});

test('exact half tenths round away from zero in both directions', () => {
  const half = { total: 2, paired: 1 };
  const higher = { total: 2000, paired: 1003 };
  assert.equal(proofDifference(half, higher).pointChange, '+0.2');
  assert.equal(proofDifference(higher, half).pointChange, '-0.2');
});

test('maximum counts do not require allocating a plot', () => {
  const max = 0xffff_ffff;
  const none = { total: 1, paired: 0 };
  const all = { total: max, paired: max };
  assert.deepEqual(proofDifference(none, all), {
    pairedChange: max, totalChange: max - 1, pointChange: '+100.0',
  });
  assert.equal(proofDifference(all, none).pointChange, '-100.0');
});

test('large cross products distinguish either side of the 0.05 point tie', () => {
  const n = 4_294_966_000;
  const after = { total: n, paired: n / 2 + n / 2000 + 1 };
  // The exact fraction change is 1/2000 + 1/n - 1/total.
  const before = total => ({ total, paired: total / 2 + 1 });
  assert.equal(proofDifference(before(n - 2), after).pointChange, '0.0');
  assert.equal(proofDifference(after, before(n - 2)).pointChange, '0.0');
  assert.equal(proofDifference(before(n), after).pointChange, '+0.1');
  assert.equal(proofDifference(before(n + 2), after).pointChange, '+0.1');
  assert.equal(proofDifference(after, before(n + 2)).pointChange, '-0.1');
});

test('both pages must have valid counts even when the other is empty', () => {
  const empty = { total: 0, paired: 0 };
  for (const invalid of [
    { total: -1, paired: 0 }, { total: 2 ** 32, paired: 0 },
    { total: 1, paired: 2 }, { total: 1, paired: 0.5 }, { total: 1, paired: '1' },
  ]) {
    assert.throws(() => proofDifference(empty, invalid), RangeError);
    assert.throws(() => proofDifference(invalid, empty), RangeError);
  }
});

test('rows fade together within a row and overlap smoothly across rows', () => {
  const { sample } = proofRows(5, 3, 2);
  assert.deepEqual(sample(0.375), [0.84375, 0.84375, 0.15625, 0.15625, 0]);
  assert.deepEqual(sample(0.5), [1, 1, 0.5, 0.5, 0]);
  assert.deepEqual(sample(0.75), [1, 1, 1, 1, 0.5]);
  assert.deepEqual(sample(1), [1, 1, 1, 1, 1]);
  assert.deepEqual(sample(0), [0, 0, 0, 0, 0]);
});

test('a single partial row uses the full progress range and clamps overscroll', () => {
  const { rows, sample } = proofRows(2, 2, 5);
  assert.equal(rows, 1);
  assert.deepEqual(sample(-1), [0, 0]);
  assert.deepEqual(sample(0.25), [0.15625, 0.15625]);
  assert.deepEqual(sample(2), [1, 1]);
});

test('one-column rows reveal monotonically without exceeding opacity bounds', () => {
  const { rows, sample } = proofRows(4, 0, 1);
  assert.equal(rows, 4);
  let previous = [0, 0, 0, 0];
  for (let step = 0; step <= 20; step += 1) {
    const current = sample(step / 20);
    assert.equal(current.length, 4);
    for (let i = 0; i < current.length; i += 1) {
      assert.ok(previous[i] <= current[i] && current[i] <= 1);
      if (i > 0) assert.ok(current[i - 1] >= current[i]);
    }
    previous = current;
  }
});

test('invalid counts and column counts are rejected without coercion', () => {
  for (const value of [-1, 1.5, NaN, Infinity, '1', null, undefined, true]) {
    assert.throws(() => proofRows(value, 0, 1), RangeError);
    assert.throws(() => proofRows(2, value, 1), RangeError);
    assert.throws(() => proofRows(2, 0, value), RangeError);
  }
  assert.throws(() => proofRows(2, 3, 1), RangeError);
  assert.throws(() => proofRows(0, 0, 0), RangeError);
  assert.throws(() => proofRows(2 ** 32, 0, 1), RangeError);
  assert.throws(() => proofRows(2, 0, 2 ** 53), RangeError);
});

test('both samplers require finite progress even for empty paper', () => {
  for (const total of [0, 1]) {
    const { sample, sampleBalanced } = proofRows(total, total, 1);
    for (const value of [NaN, Infinity, -Infinity, '0.5', null, undefined, false]) {
      assert.throws(() => sample(value), TypeError);
      assert.throws(() => sampleBalanced(value), TypeError);
    }
  }
});

function assertClose(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `expected ${expected}, got ${actual}`);
}

test('balanced opacity tracks progress and the exact count ratio, not the rounded label', () => {
  for (const [total, paired, cols] of [
    [121, 18, 11], [80, 62, 11], [7, 1, 3], [7, 6, 3],
    [5, 0, 2], [5, 5, 2], [1, 0, 1], [1, 1, 4], [0, 0, 3],
  ]) {
    const { marks, sample, sampleBalanced } = proofRows(total, paired, cols);
    assert.deepEqual(sampleBalanced(-1), sample(0));
    assert.deepEqual(sampleBalanced(1.5), sample(1));

    for (const t of [0, 0.001, 0.07, 0.25, 1 / 3, 0.5, 0.91, 0.999, 1]) {
      const frame = sampleBalanced(t);
      assert.equal(frame.length, total);
      let pairedSum = 0;
      let unpairedSum = 0;
      for (let i = 0; i < total; i += 1) {
        assert.ok(frame[i] >= 0 && frame[i] <= 1);
        if (marks[i].paired) pairedSum += frame[i];
        else unpairedSum += frame[i];
      }
      const sum = pairedSum + unpairedSum;
      assertClose(sum, total * t);
      assertClose(pairedSum, paired * t);
      assertClose(unpairedSum, (total - paired) * t);
      if (total && t) assertClose(pairedSum / sum, paired / total);
    }
  }
});

test('balanced fades overlap and advance in row-major order within each group', () => {
  const { marks, sampleBalanced } = proofRows(10, 4, 3);
  const middle = sampleBalanced(0.5);
  assert.ok(1 > middle[1] && middle[1] > middle[2] && middle[2] > 0);
  assert.ok(1 > middle[6] && middle[6] > middle[7] && middle[7] > 0);

  let previous = sampleBalanced(0);
  for (let step = 1; step <= 100; step += 1) {
    const frame = sampleBalanced(step / 100);
    for (let i = 0; i < marks.length; i += 1) {
      assert.ok(frame[i] >= previous[i]);
      if (i > 0 && marks[i - 1].paired === marks[i].paired) {
        assert.ok(frame[i - 1] >= frame[i]);
      }
    }
    previous = frame;
  }
});

test('balanced scrubbing is stateless and preserves marks and the original sampler', () => {
  const { marks, sample, sampleBalanced } = proofRows(5, 3, 2);
  const original = marks.map(mark => ({ ...mark }));
  const frame = sampleBalanced(0.37);
  const snapshot = frame.slice();
  assert.deepEqual(sampleBalanced(1), [1, 1, 1, 1, 1]);
  assert.deepEqual(frame, snapshot);
  frame.fill(0);
  assert.deepEqual(sampleBalanced(0.37), snapshot);
  assert.deepEqual(sampleBalanced(0), [0, 0, 0, 0, 0]);
  assert.deepEqual(sampleBalanced(0.37), snapshot);
  assert.deepEqual(marks, original);
  assert.deepEqual(sample(0.5), [1, 1, 0.5, 0.5, 0]);
});
