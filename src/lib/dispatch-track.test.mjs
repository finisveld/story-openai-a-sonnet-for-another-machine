import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDispatchTrack } from './dispatch-track.mjs';

function close(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `Expected ${actual} to be within ${tolerance} of ${expected}`);
}

test('hits every scheduled stop exactly and clamps both directions', () => {
  const positions = [-50, 12.5, 300, 301, 1050];
  const times = [2, 5, 6, 19, 27];
  const { positionAt, secondsAt } = createDispatchTrack(positions, times);

  for (let i = 0; i < times.length; i++) {
    assert.equal(positionAt(times[i]), positions[i]);
    assert.equal(secondsAt(positions[i]), times[i]);
  }
  assert.equal(positionAt(-10), -50);
  assert.equal(positionAt(28), 1050);
  assert.equal(secondsAt(-51), 2);
  assert.equal(secondsAt(2000), 27);
});

test('two stops give a smooth start and finish even with fractional times', () => {
  const { positionAt, secondsAt } = createDispatchTrack([-8, 8], [-0.5, 1.5]);
  assert.equal(positionAt(0), -5.5);
  assert.equal(positionAt(0.5), 0);
  assert.equal(positionAt(1), 5.5);
  close(secondsAt(5.5), 1, 1e-5);
});

test('uses the nonuniform time intervals and shares velocity across each join', () => {
  const times = [0, 1, 3, 4];
  const { positionAt, secondsAt } = createDispatchTrack([0, 1, 9, 13], times);
  // Secants 1, 4, 4 give interior velocities 1.5 and 4. The middle
  // segment's midpoint is (1 + 9) / 2 + 2 * (1.5 - 4) / 8.
  close(positionAt(2), 4.375, 1e-12);
  close(secondsAt(4.375), 2, 1e-5);

  const speeds = [0, 1.5, 4, 0];
  const h = 1e-6;
  for (const [i, t] of times.entries()) {
    const left = (positionAt(t) - positionAt(t - h)) / h;
    const right = (positionAt(t + h) - positionAt(t)) / h;
    close(left, speeds[i], 2e-5);
    close(right, speeds[i], 2e-5);
  }
});

test('remains strictly increasing and round-trips across steep and flat segments', () => {
  const positions = [-20, -19.98, 850, 850.25, 3200];
  const times = [-3, 1, 1.25, 51, 57];
  const { positionAt, secondsAt } = createDispatchTrack(positions, times);

  for (let i = 0; i < times.length - 1; i++) {
    let previous = positions[i];
    for (let step = 1; step <= 256; step++) {
      const t = times[i] + (times[i + 1] - times[i]) * step / 256;
      const y = positionAt(t);
      assert.ok(previous < y && y <= positions[i + 1], `Invalid position ${y} at ${t}s`);
      close(secondsAt(y), t, 1e-5);
      previous = y;
    }
  }
});

test('inverts tiny distances using a time error bound', () => {
  const { positionAt, secondsAt } = createDispatchTrack([0, 1e-12, 1], [0, 500, 501]);
  for (const t of [0.01, 10.2, 300.123456, 499.99, 500.75]) {
    close(secondsAt(positionAt(t)), t, 1e-5);
  }
});

test('huge finite spans keep the shared tangent and invert both halves', () => {
  const h = 1e308;
  const { positionAt, secondsAt } = createDispatchTrack([0, 1, 2], [-h, 0, h]);
  // Both secants are equal, so the interior tangent is one in segment units.
  for (const [t, y] of [[-h, 0], [-h / 2, 0.375], [0, 1], [h / 2, 1.625], [h, 2]]) {
    assert.equal(positionAt(t), y);
    assert.equal(secondsAt(y), t);
  }
  assert.equal(positionAt(-Number.MAX_VALUE), 0);
  assert.equal(positionAt(Number.MAX_VALUE), 2);
});

test('rejects overflowing differences at construction, even for just two stops', () => {
  const tooWide = [-Number.MAX_VALUE, Number.MAX_VALUE];
  assert.throws(() => createDispatchTrack(tooWide, [0, 1]), RangeError);
  assert.throws(() => createDispatchTrack([0, 1], tooWide), RangeError);
});

test('keeps the cubic shape and round trips on subnormal position increments', () => {
  const step = 2 ** -1030;
  const { positionAt, secondsAt } = createDispatchTrack([0, step, 2 * step], [0, 1, 2]);
  assert.equal(positionAt(0.5), 0.375 * step);
  assert.equal(positionAt(1.5), 1.625 * step);
  for (const t of [0, 0.01, 0.25, 0.7, 1, 1.9, 2]) {
    close(secondsAt(positionAt(t)), t, 1e-5);
  }
});

test('terminates between adjacent times and preserves both exact knots', () => {
  for (const [a, b] of [[0, Number.MIN_VALUE], [1, 1 + Number.EPSILON]]) {
    const { positionAt, secondsAt } = createDispatchTrack([0, 1], [a, b]);
    assert.equal(positionAt(a), 0);
    assert.equal(positionAt(b), 1);
    assert.equal(secondsAt(0), a);
    assert.equal(secondsAt(1), b);
    assert.equal(secondsAt(0.25), a);
    assert.equal(secondsAt(0.75), b);
  }
});

test('a minimal time gap does not corrupt the next segment', () => {
  const tiny = Number.MIN_VALUE;
  const { positionAt, secondsAt } = createDispatchTrack([0, 1, 2], [0, tiny, 1]);
  assert.equal(positionAt(tiny), 1);
  assert.equal(secondsAt(1), tiny);
  assert.equal(positionAt(0.5), 1.875);
  assert.equal(secondsAt(1.875), 0.5);
});

test('distinguishes subnormal normalization from an unrepresentable boundary', () => {
  const min = Number.MIN_VALUE;
  // With these adjacent stops, both normalized join products round to MIN_VALUE.
  // The first segment remains observable and must not turn back at the join.
  const track = createDispatchTrack([-1, 0, min], [-1, 0, min]);
  assert.equal(track.positionAt(-0.5), -0.625);
  assert.equal(track.secondsAt(-0.625), -0.5);
  assert.equal(track.positionAt(0), 0);
  assert.equal(track.positionAt(min), min);
  assert.equal(track.secondsAt(min), min);

  // The physical secants here are both exactly one. The implementation's
  // separate duration and distance normalizations both underflow to zero,
  // which is an implementation boundary, not a mathematical impossibility.
  const max = Number.MAX_VALUE;
  assert.throws(
    () => createDispatchTrack([-max, 0, min], [-max, 0, min]),
    RangeError,
  );
});

test('inverts the most unequal representable positive normalized products', () => {
  const min = Number.MIN_VALUE;
  const max = Number.MAX_VALUE;
  const smallDistance = max * min;
  // The normalized products are MIN_VALUE and 1, the widest positive
  // representable separation. Both forward samples remain invertible.
  const track = createDispatchTrack([-max, 0, smallDistance], [0, 1, 2]);
  const largeMidpoint = -max / 2;
  const smallMidpoint = smallDistance * 0.75;
  assert.equal(track.positionAt(0.5), largeMidpoint);
  assert.equal(track.secondsAt(largeMidpoint), 0.5);
  assert.equal(track.positionAt(1.5), smallMidpoint);
  assert.equal(track.secondsAt(smallMidpoint), 1.5);
  assert.equal(track.positionAt(1), 0);
  assert.equal(track.positionAt(2), smallDistance);
});

test('takes independent snapshots without changing the input arrays', () => {
  const positions = [0, 1, 9, 13];
  const times = [0, 1, 3, 4];
  const { positionAt, secondsAt } = createDispatchTrack(positions, times);
  assert.deepEqual(positions, [0, 1, 9, 13]);
  assert.deepEqual(times, [0, 1, 3, 4]);
  positions.fill(0);
  times.length = 0;
  assert.equal(positionAt(3), 9);
  close(positionAt(2), 4.375, 1e-12);
  close(secondsAt(4.375), 2, 1e-5);
});

test('rejects invalid arrays, missing values, and non-increasing coordinates', () => {
  assert.throws(() => createDispatchTrack([], []), RangeError);
  assert.throws(() => createDispatchTrack([1], [2]), RangeError);
  assert.throws(() => createDispatchTrack([0, 1], [0, 1, 2]), RangeError);
  const valid = [0, 1];
  for (const bad of [null, '01', [0, '1'], [0, NaN], [0, Infinity], [, 1]]) {
    assert.throws(() => createDispatchTrack(bad, valid), TypeError);
    assert.throws(() => createDispatchTrack(valid, bad), TypeError);
  }
  for (const bad of [[1, 1], [2, 1]]) {
    assert.throws(() => createDispatchTrack(bad, valid), RangeError);
    assert.throws(() => createDispatchTrack(valid, bad), RangeError);
  }
});

test('requires finite numeric queries in both directions', () => {
  const { positionAt, secondsAt } = createDispatchTrack([0, 10], [0, 1]);
  for (const bad of [undefined, null, '0', NaN, -Infinity, Infinity]) {
    assert.throws(() => positionAt(bad), TypeError);
    assert.throws(() => secondsAt(bad), TypeError);
  }
});
