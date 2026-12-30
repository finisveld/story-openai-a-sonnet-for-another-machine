import test from 'node:test';
import assert from 'node:assert/strict';
import { createYearReel, createYearShot, yearAt } from './year-reel.mjs';

// Read the two rows as printed, left to right, including any leading zeroes.
function assertFrame({ year, columns }, top, bottom = top, fraction = 0) {
  assert.equal(year, Number(fraction < 0.5 ? top : bottom));
  assert.equal(columns.length, 4);
  for (const [i, { current, next, offset }] of columns.entries()) {
    assert.equal(current, Number(top[i]));
    assert.equal(next, Number(bottom[i]));
    if (current === next) {
      assert.equal(offset, 0);
    } else {
      assert.equal(offset, columns[3].offset);
      assert.ok(Math.abs(offset - fraction) < 1e-11, `${offset} vs ${fraction}`);
    }
  }
}

test('clamp both ends without showing a year beyond the cut', () => {
  for (const [from, to] of [[1000, 9999], [9999, 1000]]) {
    const sample = createYearReel(from, to);
    for (const p of [-3, 0]) assertFrame(sample(p), String(from));
    for (const p of [1, 2.25]) assertFrame(sample(p), String(to));
  }
});

test('zero span never starts a carry', () => {
  const sample = createYearReel(1999, 1999);
  for (const p of [0, 0.1, 0.5, 0.985, 1]) assertFrame(sample(p), '1999');
});

test('1999 to 2000 eases at both ends with all four columns locked together', () => {
  const sample = createYearReel(1999, 2000);
  assertFrame(sample(0.01), '1999', '2000', 0.000298);
  assertFrame(sample(0.5), '1999', '2000', 0.5);
  assertFrame(sample(0.99), '1999', '2000', 0.999702);
});

test('a 9 to 0 rollover moves only the places involved in the carry', () => {
  assertFrame(createYearReel(1989, 1990)(0.25), '1989', '1990', 0.15625);
  assertFrame(createYearReel(1301, 1298)(0.5), '1299', '1300', 0.5);
  assertFrame(createYearReel(999, 1000)(0.75), '0999', '1000', 0.84375);
});

test('ease the entire span, not each year; scrub across the century cut', () => {
  const sample = createYearReel(1998, 2002);
  assertFrame(sample(0.6), '2000', '2001', 0.592);
  assertFrame(sample(0.5), '2000');
  assertFrame(sample(0.4), '1999', '2000', 0.408);
  assertFrame(sample(0.25), '1998', '1999', 0.625);
  assertFrame(sample(0.6), '2000', '2001', 0.592);
});

test('decimal progress at an exact boundary leaves no sliver of the adjacent row', () => {
  assertFrame(createYearReel(1000, 9000)(0.2), '1832');
  assertFrame(createYearReel(1000, 9125)(0.1), '1227', '1228', 0.5);
});

test('random access, reverse playback and yearAt agree on isolated frames', () => {
  const forward = createYearReel(1000, 9999);
  const reverse = createYearReel(9999, 1000);
  for (const p of [0.8, 0.123456789, 1 / 3, 1, 0.5, 0, 0.1, 0.8, 1e-8]) {
    const frame = forward(p);
    assert.deepEqual(frame, createYearReel(1000, 9999)(p));
    assert.deepEqual(frame, reverse(1 - p));
    assert.equal(frame.year, yearAt(1000, 9999, p));
    assert.equal(frame.year, yearAt(9999, 1000, 1 - p));
    for (const { current, next, offset } of frame.columns) {
      for (const digit of [current, next]) {
        assert.ok(Number.isInteger(digit) && digit >= 0 && digit <= 9);
      }
      assert.ok(offset >= 0 && offset < 1);
    }
  }
});

test('reject inputs that cannot produce valid decimal glyphs', () => {
  for (const year of [-1, 10000, 1999.5, NaN]) {
    assert.throws(() => createYearReel(year, 2000), RangeError);
    assert.throws(() => createYearReel(2000, year), RangeError);
  }
  assert.throws(() => createYearReel(1999, 2000)(NaN), TypeError);
});

const timing = { durationMs: 10000, holdMs: 1000 };

test('shot holds both complete layouts and clamps seeks outside the shot', () => {
  const sample = createYearShot(1999, 2000, timing);
  const reel = createYearReel(1999, 2000);
  for (const ms of [-100, 0, 750.5, 1000]) {
    assert.deepEqual(sample(ms), { ...reel(0), fromOpacity: 1, toOpacity: 0 });
  }
  for (const ms of [9000, 9500.5, 10000, 12000]) {
    assert.deepEqual(sample(ms), { ...reel(1), fromOpacity: 0, toOpacity: 1 });
  }
});

test('seek across the century: ease digits once and fade titles around a clear middle', () => {
  const sample = createYearShot(1998, 2001, timing);
  const reel = createYearReel(1998, 2001);
  // The roll lasts 8000 ms. Only 1000–3000 and 7000–9000 ms have fades.
  for (const [ms, fromOpacity, toOpacity] of [
    [8500, 0, 0.84375], [1500, 0.84375, 0], [5000, 0, 0],
    [2500, 0.15625, 0], [7000, 0, 0], [3000, 0, 0],
    [7500, 0, 0.15625], [2000, 0.5, 0], [8500, 0, 0.84375],
  ]) {
    const digits = reel((ms - 1000) / 8000);
    assert.deepEqual(sample(ms), { ...digits, fromOpacity, toOpacity });
  }
  assertFrame(sample(5000), '1999', '2000', 0.5);
});

test('mirroring fractional times and swapping years swaps only the title opacities', () => {
  const options = { durationMs: 8137.25, holdMs: 516.5 };
  const forward = createYearShot(1897, 2026, options);
  const backward = createYearShot(2026, 1897, options);
  for (const ms of [-1, 0, 516.5, 620.7, 3381.72, 4068.625, 7073.3, 8000, 9000]) {
    const { fromOpacity, toOpacity, ...digits } = forward(ms);
    assert.deepEqual(backward(options.durationMs - ms), {
      ...digits, fromOpacity: toOpacity, toOpacity: fromOpacity,
    });
  }
});

test('zero hold and equal years keep the glyphs still but allow both titles', () => {
  const sample = createYearShot(1999, 1999, { durationMs: 4000, holdMs: 0 });
  for (const [ms, from, to] of [[0, 1, 0], [500, 0.5, 0], [2000, 0, 0], [3500, 0, 0.5], [4000, 0, 1]]) {
    const frame = sample(ms);
    assertFrame(frame, '1999');
    assert.deepEqual([frame.fromOpacity, frame.toOpacity], [from, to]);
  }
});

test('shot requires valid years, finite milliseconds and positive rolling time', () => {
  assert.throws(() => createYearShot(1999, 10000, timing), RangeError);
  for (const [durationMs, holdMs] of [[0, 0], [-1, 0], [100, -1], [100, 50], [100, 51]]) {
    assert.throws(() => createYearShot(1999, 2000, { durationMs, holdMs }), RangeError);
  }
  const sample = createYearShot(1999, 2000, timing);
  for (const invalid of [NaN, Infinity, -Infinity, '100', undefined]) {
    assert.throws(() => createYearShot(1999, 2000, { ...timing, durationMs: invalid }), TypeError);
    assert.throws(() => createYearShot(1999, 2000, { ...timing, holdMs: invalid }), TypeError);
    assert.throws(() => sample(invalid), TypeError);
  }
});
