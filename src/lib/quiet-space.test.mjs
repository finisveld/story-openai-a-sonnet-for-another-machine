import assert from 'node:assert/strict';
import test from 'node:test';
import { mixBed, quietSpace } from './quiet-space.mjs';

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
}

test('one-second example: half-cosine fades at the clip and silence edges', () => {
  const at = quietSpace(1000, [{ start: 400, end: 600 }], 100);
  for (const ms of [-1, 0, 400, 500, 600, 1000, 1001]) assert.equal(at(ms), 0);
  for (const ms of [100, 200, 300, 700, 800, 900]) assert.equal(at(ms), 1);
  for (const ms of [25, 375, 625, 975]) close(at(ms), (2 - Math.SQRT2) / 4);
  for (const ms of [50, 350, 650, 950]) close(at(ms), 0.5);
  for (const ms of [75, 325, 675, 925]) close(at(ms), (2 + Math.SQRT2) / 4);
});

test('zero fade uses exact half-open boundaries without rounding milliseconds', () => {
  const at = quietSpace(5, [{ start: 1.25, end: 2.5 }], 0);
  assert.deepEqual([-0.01, 0, 1.249, 1.25, 2.499, 2.5, 4.999, 5].map(at),
    [0, 1, 1, 0, 0, 1, 1, 0]);
});

test('unsorted, nested, duplicate, overlapping and adjacent silences form one union', () => {
  const intervals = [
    { start: 60, end: 70 }, { start: 20, end: 50 },
    { start: 25, end: 30 }, { start: 40, end: 60 }, { start: 20, end: 50 },
  ];
  const at = quietSpace(100, intervals, 10);
  assert.equal(intervals[0].start, 60);
  intervals[0].end = 95;
  intervals.length = 0;
  for (let ms = 20; ms <= 70; ms += 0.25) assert.equal(at(ms), 0);
  close(at(15), 0.5);
  close(at(75), 0.5);
  assert.equal(at(80), 1);
});

test('short gaps combine both fades smoothly instead of peaking at full gain', () => {
  const at = quietSpace(100, [{ start: 55, end: 100 }, { start: 0, end: 45 }], 10);
  for (const ms of [0, 10, 45, 55, 90, 100]) assert.equal(at(ms), 0);
  close(at(47.5), 0.125);
  close(at(50), 0.25);
  close(at(52.5), 0.125);
  for (let ms = 0; ms <= 100; ms += 0.125) {
    const gain = at(ms);
    assert.ok(gain >= 0 && gain <= 0.25);
  }
});

test('empty and fully muted clips, including fades longer than the clip', () => {
  const silent = quietSpace(10, [{ start: 0, end: 10 }], 0);
  for (const ms of [-1, 0, 5, 9.99, 10]) assert.equal(silent(ms), 0);
  assert.equal(quietSpace(10, [], 0)(0), 1);
  close(quietSpace(10, [], 20)(5), ((2 - Math.SQRT2) / 4) ** 2);
  const max = Number.MAX_VALUE;
  close(quietSpace(max, [], max)(max / 2), 0.25);
});

test('queries can seek among many gaps in either direction without changing results', () => {
  const intervals = Array.from({ length: 64 }, (_, i) => ({ start: i * 10 + 4, end: i * 10 + 6 }));
  const at = quietSpace(640, intervals.reverse(), 2);
  for (let i = 0; i < 64; i++) {
    const base = i * 10;
    assert.equal(at(base + 2), 1);
    close(at(base + 3), 0.5);
    assert.equal(at(635 - base), 0);
    close(at(base + 7), 0.5);
    assert.equal(at(base + 2), 1);
  }
});

test('rejects invalid durations, fades and sample times', () => {
  const at = quietSpace(10, [], 1);
  for (const value of [NaN, Infinity, -Infinity, '5', null, undefined]) {
    assert.throws(() => quietSpace(value, [], 1), TypeError);
    assert.throws(() => quietSpace(10, [], value), TypeError);
    assert.throws(() => at(value), TypeError);
  }
  assert.throws(() => quietSpace(0, [], 1), RangeError);
  assert.throws(() => quietSpace(-1, [], 1), RangeError);
  assert.throws(() => quietSpace(10, [], -1), RangeError);
});

test('rejects malformed, empty, reversed and out-of-clip intervals at construction', () => {
  for (const intervals of [null, {}, new Array(1), [null], [1], [[]], [{}],
    [{ start: '1', end: 3 }], [{ start: NaN, end: 3 }], [{ start: 1, end: Infinity }]]) {
    assert.throws(() => quietSpace(10, intervals, 1), TypeError);
  }
  for (const [start, end] of [[2, 2], [3, 2], [-1, 2], [1, 11]]) {
    assert.throws(() => quietSpace(10, [{ start, end }], 1), RangeError);
  }
});

test('mixBed: concatenated chapters and out-of-order seeks match the entire render', () => {
  const loop = Float32Array.from({ length: 26 }, (_, i) => (i - 12) / 16);
  const intervals = [{ start: 8.25, end: 10 }, { start: 3.25, end: 4.5 }];
  const sample = mixBed(loop, 8000, 12.5, intervals, 0.75, 0.5, ms => 0.65 - ms / 40);
  const whole = sample(0, 100);
  assert.ok(whole instanceof Float32Array);
  assert.equal(whole.length, 200);

  const joined = new Float32Array(whole.length);
  let start = 0;
  for (const end of [1, 8, 11, 28, 35, 39, 64, 89, 93, 100]) {
    joined.set(sample(start, end - start), 2 * start);
    start = end;
  }
  assert.deepEqual(joined, whole);

  // Visit every possible start in a deterministic shuffled order.
  for (let i = 0; i < 100; i++) {
    const from = (i * 37) % 100;
    const count = Math.min(7, 100 - from);
    assert.deepEqual(sample(from, count), whole.slice(2 * from, 2 * (from + count)));
  }
});

test('mixBed: independent selections join exactly across and inside a loop seam', () => {
  const loop = Float32Array.from({ length: 20 }, (_, i) => (i - 10) / 16);
  // Ten frames with three overlapped give a seven-frame period. Frame 13
  // is just before the seam; the next selection starts inside it at 15.
  const full = mixBed(loop, 1000, 36, [], 0, 3, () => 1);
  const joined = new Float32Array(2 * (36 - 13));
  let origin = 13;
  for (const end of [15, 16, 23, 34, 36]) {
    const length = end - origin;
    const selection = mixBed(loop, 1000, length, [], 0, 3, () => 1, origin);
    joined.set(selection(0, length), 2 * (origin - 13));
    origin = end;
  }
  assert.deepEqual(joined, full(13, 23));
});

test('mixBed: origin shifts the loop but not the local envelope or levelAt clock', () => {
  const loop = Float32Array.of(0.5, -0.5, 0.25, -0.25, 0.75, -0.75);
  const times = [];
  const sample = mixBed(loop, 1000, 10, [{ start: 4, end: 6 }], 2, 0, ms => {
    times.push(ms);
    return 1;
  }, 100);
  assert.deepEqual(sample(2, 7), Float32Array.of(
    0.5, -0.5, 0.125, -0.125, 0, 0, 0, 0, 0, 0, 0.375, -0.375, 0.5, -0.5,
  ));
  assert.deepEqual(times, [2, 3, 4, 5, 6, 7, 8]);
});

test('mixBed: 48 kHz audio stays aligned to 30 fps across a second boundary', () => {
  const rate = 48_000;
  const fps = 30;
  const perFrame = rate / fps;
  const loop = Float32Array.from({ length: 14 }, (_, i) => i / 16);
  const full = mixBed(loop, rate, 2000, [], 0, 0, () => 1);
  const selection = mixBed(loop, rate, 2 * 1000 / fps, [], 0, 0, () => 1, 29 * perFrame);
  assert.deepEqual(selection(0, 3200), full(46_400, 3200));
  assert.deepEqual(selection(1600, 1), full(48_000, 1));
  assert.throws(() => selection(3200, 1), RangeError);
});

test('mixBed: origin and local start remain exact at the safe integer limit', () => {
  const limit = Number.MAX_SAFE_INTEGER;
  const loop = Float32Array.from({ length: 16 }, (_, i) => i / 16);
  const build = origin => mixBed(loop, 1000, limit, [], 0, 0, () => 1, origin);
  const shifted = build(limit);
  const plain = build(0);
  // The origin has phase 7 and the last three frames start at local phase 4.
  assert.deepEqual(shifted(0, 16), plain(7, 16));
  assert.deepEqual(shifted(limit - 3, 3), plain(3, 3));
  for (const origin of [-1, 0.5, NaN, Infinity, limit + 1, '1', null]) {
    assert.throws(() => build(origin), RangeError);
  }
});

test('mixBed: equal-power seam consumes the head and tail only once per cycle', () => {
  const loop = Float32Array.of(
    0, 1, 0, 1, 0, 1, 0, 1,
    0, 1, -0.25, 0.5,
    1, 0, 1, 0, 1, 0, 1, 0,
  );
  const sample = mixBed(loop, 1000, 12, [], 0, 4, () => 1);
  loop.fill(NaN);
  const cycle = sample(0, 6);
  assert.deepEqual(sample(6, 6), cycle);
  assert.deepEqual(cycle.slice(8), Float32Array.of(0, 1, -0.25, 0.5));
  for (let k = 0; k < 4; k++) {
    const left = cycle[2 * k];
    const right = cycle[2 * k + 1];
    assert.equal(left, Math.fround(Math.cos(k * Math.PI / 8)));
    assert.equal(right, Math.fround(Math.sin(k * Math.PI / 8)));
    assert.ok(Math.abs(left * left + right * right - 1) < 1e-6);
  }
});

test('mixBed: zero crossfade preserves stereo phase through silence and clip fades', () => {
  const loop = Float32Array.of(0.5, -0.25, 0.25, -0.5);
  const sample = mixBed(loop, 2000, 5, [{ start: 2, end: 3 }], 1, 0, () => 1);
  assert.deepEqual(sample(0, 10), Float32Array.of(
    0, 0, 0.125, -0.25, 0.5, -0.25, 0.125, -0.25,
    0, 0, 0, 0, 0, 0,
    0.125, -0.25, 0.5, -0.25, 0.125, -0.25,
  ));
});

test('mixBed: seek straight to the last five frames of three hours, even past 32 bits', () => {
  const loop = Float32Array.of(0, 0, 0.5, -0.5, 0.75, -0.75, 0.25, 0, 0, 0.25,
    0.125, -0.125, 0.5, -0.5);
  for (const rate of [48_000, 480_000]) {
    const total = 3 * 3600 * rate;
    const times = [];
    const sample = mixBed(loop, rate, 10_800_000, [], 0, 2000 / rate, ms => {
      assert.ok(times.length < 5);
      times.push(ms);
      return 1;
    });
    assert.deepEqual(times, []);
    assert.deepEqual(sample(total - 5, 5), Float32Array.of(
      0.125, -0.125, Math.SQRT1_2, -Math.SQRT1_2, 0.75, -0.75, 0.25, 0, 0, 0.25,
    ));
    assert.deepEqual(times, Array.from({ length: 5 }, (_, i) => (total - 5 + i) * 1000 / rate));
    assert.throws(() => sample(total - 4, 5), RangeError);
  }
});

test('mixBed: apply gain before clipping even for extreme finite samples and gains', () => {
  const loop = Float32Array.of(3e38, -3e38, 3e38, -3e38, 3e38, -3e38, 3e38, -3e38);
  const levels = [Number.MAX_VALUE, 1e-39, 0, Number.MAX_VALUE];
  const sample = mixBed(loop, 1000, 4, [], 0, 2, ms => levels[ms]);
  const mid = loop[0] * Math.SQRT2 * 1e-39;
  assert.deepEqual(sample(0, 4), Float32Array.of(1, -1, mid, -mid, 0, 0, 1, -1));
});

test('mixBed: reject empty, fractional, unsafe or out-of-bounds frame ranges', () => {
  const sample = mixBed(Float32Array.of(1, -1), 2000, 2.25, [], 0, 0, ms => ms / 2);
  assert.deepEqual(sample(3, 1), Float32Array.of(0.75, -0.75));
  for (const [start, count] of [[-1, 1], [0, 0], [1, -1], [4, 1], [3, 2], [0, 5],
    [0.5, 1], [0, 1.5], [NaN, 1], [0, Infinity], [0, 2 ** 53], [2 ** 53, 1]]) {
    assert.throws(() => sample(start, count), RangeError);
  }
});

test('mixBed: reject malformed PCM, invalid timing and invalid gain functions', () => {
  const loop = Float32Array.of(1, -1, 0, 0);
  const build = (pcm, rate, crossfade) => mixBed(pcm, rate, 10, [], 0, crossfade, () => 1);
  for (const pcm of [null, [1, 2], new Float64Array(2), new Float32Array(), new Float32Array(3),
    Float32Array.of(NaN, 0), Float32Array.of(0, 1, Infinity, 0), Float32Array.of(0, -Infinity)]) {
    assert.throws(() => build(pcm, 1000, 0));
  }
  for (const rate of [0, -1, 1000.5, Infinity, NaN, 2 ** 53]) {
    assert.throws(() => build(loop, rate, 0));
  }
  for (const crossfade of [-0.1, 2, NaN, Infinity, '0']) {
    assert.throws(() => build(loop, 1000, crossfade));
  }
  assert.throws(() => mixBed(loop, 1000, 0.5, [], 0, 0, () => 1), RangeError);
  assert.throws(() => mixBed(loop, 1000, 2 ** 53, [], 0, 0, () => 1), RangeError);
  assert.throws(() => mixBed(loop, 1000, 10, [], 0, 0, null), TypeError);
  for (const level of [-1, NaN, Infinity, '1', undefined]) {
    const sample = mixBed(loop, 1000, 10, [], 0, 0, ms => ms === 1 ? level : 1);
    assert.throws(() => sample(0, 2));
  }
});
