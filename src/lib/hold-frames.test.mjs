import test from 'node:test';
import assert from 'node:assert/strict';
import { holdFrames } from './hold-frames.mjs';

function hold(start, end, pick = start) {
  return { id: start, start, end, pick };
}

test('30 fps strips preserve order, repeated ids and absolute picks without changing the input', () => {
  const holds = Object.freeze([
    Object.freeze({ id: 'reading', start: 1407, end: 1740, pick: 1573 }),
    Object.freeze({ id: 'reading', start: 2235, end: 2466, pick: 2388 }),
  ]);
  const expected = [
    { id: 'reading', start: 1407, end: 1740, frames: [1347, 1392, 1407, 1573, 1739, 1755, 1800] },
    { id: 'reading', start: 2235, end: 2466, frames: [2175, 2220, 2235, 2388, 2465, 2481, 2526] },
  ];
  assert.deepEqual(holdFrames(holds, 3000), expected);
  assert.deepEqual(holdFrames(holds, 3000, 30), expected);
});

test('film edges, a one-frame film and coincident first/last picks', () => {
  assert.deepEqual(holdFrames([], 1), []);
  assert.deepEqual(holdFrames([hold(0, 1)], 1), [{ id: 0, start: 0, end: 1, frames: [0] }]);
  assert.deepEqual(holdFrames([hold(0, 7, 4)], 7)[0].frames, [0, 4, 6]);
  const [opening, closing] = holdFrames([hold(0, 5), hold(995, 1000, 999)], 1000);
  assert.deepEqual(opening.frames, [0, 4, 20, 65]);
  assert.deepEqual(closing.frames, [935, 980, 995, 999]);
});

test('touching holds have no intervening shoulder; short gaps can serve both strips', () => {
  const holds = [hold(0, 2, 1), hold(2, 5, 3), hold(6, 7), hold(9, 10), hold(14, 16, 15)];
  assert.deepEqual(holdFrames(holds, 16).map(strip => strip.frames), [
    [0, 1],
    [2, 3, 4, 5],
    [5, 6, 7, 8],
    [7, 8, 9, 12, 13],
    [10, 11, 14, 15],
  ]);
});

test('sub-frame offsets still select the two nearest free frames on each side when possible', () => {
  for (const fps of [Number.MIN_VALUE, 0.1, 0.25, 0.5, 0.75 - 2 ** -53]) {
    assert.deepEqual(holdFrames([hold(10, 15, 12)], 30, fps)[0].frames,
      [8, 9, 10, 12, 14, 15, 16], `fps=${fps}`);
    assert.deepEqual(holdFrames([hold(1, 2)], 3, fps)[0].frames, [0, 1, 2]);
  }
  // At exactly 0.75 fps the two-second offset rounds up from 1.5 to 2.
  assert.deepEqual(holdFrames([hold(10, 15, 12)], 30, 0.75)[0].frames,
    [8, 9, 10, 12, 14, 15, 17]);
});

test('fractional rates round offsets before arbitrary large seeks, including either side of a tie', () => {
  const start = 2 ** 52 + 1;
  const end = start + 20;
  const ulp = 2 ** -48; // Spacing of binary64 values between 16 and 32.
  for (const [fps, near, far] of [
    [24_000 / 1001, 12, 48], [30_000 / 1001, 15, 60],
    [23.25 - ulp, 12, 46], [23.25, 12, 47], [23.25 + ulp, 12, 47],
    [25 - ulp, 12, 50], [25, 13, 50], [25 + ulp, 13, 50],
  ]) {
    const [strip] = holdFrames([hold(start, end, start + 1)], end + 100, fps);
    assert.deepEqual(strip.frames, [start - far, start - near, start, start + 1, end - 1,
      end + near, end + far], `fps=${fps}`);
  }
});

test('clamps distances before addition at the safe-integer limit', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const [tail] = holdFrames([hold(max - 6, max - 2, max - 4)], max);
  assert.deepEqual(tail.frames, [max - 66, max - 21, max - 6, max - 4, max - 3, max - 2, max - 1]);
  const [first] = holdFrames([hold(0, 1)], max, max / 2);
  const [last] = holdFrames([hold(max - 1, max)], max, max / 2);
  assert.deepEqual(first.frames, [0, 1 + 2 ** 51, max - 1]);
  assert.deepEqual(last.frames, [0, max - 1 - 2 ** 51, max - 1]);
});

test('all picks in a short hold stay ordered and confined to the immediate gaps', () => {
  for (const gap of [0, 1, 2, 14, 15, 16, 59, 60, 61]) {
    const start = 3 + gap;
    const end = start + 5;
    for (let pick = start; pick < end; pick++) {
      const holds = [hold(1, 3), hold(start, end, pick), hold(end + gap, end + gap + 2)];
      const [, strip] = holdFrames(holds, end + gap + 10);
      const samples = strip.frames;
      assert.ok(samples.every((frame, i) => Number.isSafeInteger(frame) &&
        frame >= 3 && frame < end + gap && (!i || frame > samples[i - 1])));
      assert.equal(samples.filter(frame => frame < start).length, Math.min(2, gap));
      assert.equal(samples.filter(frame => frame >= end).length, Math.min(2, gap));
      assert.deepEqual(samples.filter(frame => frame >= start && frame < end),
        [...new Set([start, pick, end - 1])]);
    }
  }
});

test('rejects invalid film lengths and unsafe rates even with no holds', () => {
  for (const frames of [0, -1, 1.2, NaN, Infinity, 2 ** 53, '30', undefined]) {
    assert.throws(() => holdFrames([], frames), RangeError);
  }
  for (const fps of [0, -1, NaN, Infinity, 2 ** 52, Number.MAX_VALUE, '30', null]) {
    assert.throws(() => holdFrames([], 10, fps), RangeError);
  }
});

test('rejects malformed, unsorted or overlapping holds and picks outside [start, end)', () => {
  for (const holds of [null, {}, new Array(1), [null], [[]], [{}], [{ ...hold(1, 2), id: '  ' }]]) {
    assert.throws(() => holdFrames(holds, 10), TypeError);
  }
  for (const holds of [
    [hold(-1, 3)], [hold(2, 2)], [hold(3, 2)], [hold(8, 11)],
    [{ ...hold(1, 3, 2), start: 1.5 }], [hold(1, 3.5)],
    [hold(1, 4, 0)], [hold(1, 4, 4)], [hold(1, 4, 1.5)], [hold(1, 4, NaN)], [hold(1, 4, '2')],
    [hold(0, 5), hold(4, 6)], [hold(4, 6), hold(1, 2)], [hold(1, 4), hold(1, 4)],
  ]) {
    assert.throws(() => holdFrames(holds, 10), RangeError);
  }
});
