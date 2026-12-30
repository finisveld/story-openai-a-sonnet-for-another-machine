import assert from 'node:assert/strict';
import test from 'node:test';
import { createGainTrack, createScoreRise, fadeGain } from './motif-gain.mjs';

function closeTo(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('holds the endpoint gains outside the track and hits every knot exactly', () => {
  const points = [
    { y: -8, gain: 0.2 },
    { y: 2, gain: 1 },
    { y: 7, gain: 0.35 },
    { y: 25, gain: 0.6 },
  ];
  const sample = createGainTrack(points);
  assert.equal(sample(-1000), 0.2);
  assert.equal(sample(1000), 0.6);
  for (const { y, gain } of points) assert.equal(sample(y), gain);
});

test('one point defines a constant track', () => {
  const sample = createGainTrack([{ y: 5, gain: 0.4 }]);
  for (const y of [-10, 5, 20]) assert.equal(sample(y), 0.4);
});

test('two points give a linear fade independent of subsequent input edits', () => {
  const points = [{ y: 10, gain: 1 }, { y: 30, gain: 0 }];
  const sample = createGainTrack(points);
  points[0].gain = 0;
  points[1].y = 50;
  assert.equal(sample(25), 0.25);
  assert.equal(sample(15), 0.75);
});

test('extreme finite coordinates keep interpolation in range', () => {
  const line = createGainTrack([{ y: -1e308, gain: 0 }, { y: 1e308, gain: 1 }]);
  assert.equal(line(0), 0.5);
  for (const span of [1e308, 1e-310]) {
    const sample = createGainTrack([
      { y: -span, gain: 0 },
      { y: 0, gain: 0.5 },
      { y: span, gain: 1 },
    ]);
    closeTo(sample(-span / 2), 0.25);
    closeTo(sample(span / 2), 0.75);
  }
});

test('uneven spacing gives a smooth nonzero tangent through a rising knot', () => {
  const sample = createGainTrack([
    { y: 0, gain: 0 },
    { y: 1, gain: 0.5 },
    { y: 3, gain: 0.75 },
  ]);
  // Secants 1/2 and 1/8 give the shared PCHIP slope 3/14.
  closeTo(sample(0.5), 135 / 448);
  closeTo(sample(2), 19 / 28);
  const h = 1e-6;
  closeTo((sample(1) - sample(1 - h)) / h, 3 / 14, 1e-6);
  closeTo((sample(1 + h) - sample(1)) / h, 3 / 14, 1e-6);
});

test('silence stays exactly zero between fades and across an all-silent track', () => {
  const sample = createGainTrack([
    { y: 0, gain: 0.8 },
    { y: 10, gain: 0 },
    { y: 20, gain: 0 },
    { y: 24, gain: 0.6 },
  ]);
  for (let y = 10; y <= 20; y += 0.125) assert.equal(sample(y), 0);
  assert.ok(sample(9) > 0);
  assert.ok(sample(21) > 0);

  const silent = createGainTrack([{ y: 0, gain: 0 }, { y: 1, gain: 0 }]);
  for (const y of [-1, 0, 0.5, 1, 2]) assert.equal(silent(y), 0);
});

test('direction changes have horizontal tangents at peaks and troughs', () => {
  const sample = createGainTrack([
    { y: 0, gain: 0.1 },
    { y: 1, gain: 0.9 },
    { y: 2, gain: 0.2 },
    { y: 3, gain: 0.7 },
  ]);
  const h = 1e-5;
  for (const y of [1, 2]) {
    closeTo((sample(y) - sample(y - h)) / h, 0, 3e-5);
    closeTo((sample(y + h) - sample(y)) / h, 0, 3e-5);
  }
});

test('steep and shallow segments stay monotone within their own gain bounds', () => {
  const points = [
    { y: 0, gain: 0.4 },
    { y: 4, gain: 0.45 },
    { y: 4.125, gain: 0.05 },
    { y: 10, gain: 0.02 },
    { y: 12, gain: 0.8 },
    { y: 24, gain: 0.8 },
  ];
  const sample = createGainTrack(points);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    let previous = a.gain;
    for (let j = 1; j <= 256; j++) {
      const value = sample(a.y + (b.y - a.y) * j / 256);
      assert.ok(value >= Math.min(a.gain, b.gain) && value <= Math.max(a.gain, b.gain));
      assert.ok(b.gain >= a.gain ? value >= previous : value <= previous);
      previous = value;
    }
  }
});

test('rejects empty, unordered, non-finite, and out-of-range inputs', () => {
  assert.throws(() => createGainTrack([]), RangeError);
  for (const y of [1, 0]) {
    assert.throws(() => createGainTrack([{ y: 1, gain: 0 }, { y, gain: 1 }]), RangeError);
  }
  for (const gain of [-0.01, 1.01]) {
    assert.throws(() => createGainTrack([{ y: 0, gain }]), RangeError);
  }
  assert.throws(() => createGainTrack([{ y: Infinity, gain: 0 }]), TypeError);
  assert.throws(() => createGainTrack([{ y: 0, gain: NaN }]), TypeError);
});

test('fadeGain clamps elapsed time, hits exact endpoints and switches instantly at zero duration', () => {
  for (const ms of [-50, 0]) assert.equal(fadeGain(0.9, 0.1, ms), 0.9);
  for (const ms of [240, 500]) assert.equal(fadeGain(0.9, 0.1, ms), 0.1);
  for (const ms of [-1, 0, 1]) assert.equal(fadeGain(0.9, 0.1, ms, 0), 0.1);
  assert.equal(fadeGain(0.9, 0.1, 75, 75), 0.1);
  assert.equal(fadeGain(0.4, 0.4, 123), 0.4);
});

test('fadeGain eases in and out with horizontal endpoint tangents', () => {
  assert.equal(fadeGain(0, 1, 60), 5 / 32);
  assert.equal(fadeGain(0, 1, 120), 0.5);
  assert.equal(fadeGain(0, 1, 180), 27 / 32);
  const h = 1e-6;
  closeTo(fadeGain(0, 1, h, 1) / h, 0, 4e-6);
  closeTo((1 - fadeGain(0, 1, 1 - h, 1)) / h, 0, 4e-6);
});

test('fadeGain preserves silence and reaches it without cutting off the tail', () => {
  for (const ms of [-1, 0, 71, 120, 239, 240, 250]) {
    assert.equal(fadeGain(0, 0, ms), 0);
  }
  assert.equal(fadeGain(0, 0.8, 0), 0);
  assert.equal(fadeGain(0, 0.8, 120), 0.4);
  assert.ok(fadeGain(1, 0, 240 - 1e-7) > 0);
  assert.equal(fadeGain(1, 0, 240), 0);
});

test('seeded random seeks fade monotonically between the two sampled gains', () => {
  const gainAt = createGainTrack([
    { y: 0, gain: 1 }, { y: 300, gain: 0 },
    { y: 500, gain: 0 }, { y: 1000, gain: 0.8 },
  ]);
  let seed = 12345;
  let from = gainAt(0);
  for (let jump = 0; jump < 100; jump++) {
    seed = (seed * 16807) % 2147483647;
    const y = seed % 1001;
    const to = gainAt(y);
    let previous = from;
    for (let ms = 0; ms <= 240; ms += 5) {
      const value = fadeGain(from, to, ms);
      assert.ok(value >= Math.min(from, to) && value <= Math.max(from, to));
      assert.ok(to >= from ? value >= previous : value <= previous);
      previous = value;
    }
    assert.equal(previous, to);
    assert.equal(gainAt(y), to);
    from = to;
  }
});

test('a second seek can reverse a fade from its current gain without a step', () => {
  const current = fadeGain(1, 0, 90);
  assert.ok(current > 0 && current < 1);
  assert.equal(fadeGain(current, 1, 0), current);
  assert.ok(fadeGain(current, 1, 1) > current);
  assert.equal(fadeGain(current, 1, 240), 1);
  assert.equal(fadeGain(1, 0, 90), current);
});

test('fadeGain uses elapsed time across refresh rates and skipped frames', () => {
  for (const hz of [24, 25, 30, 60, 90, 120, 144]) {
    const frameMs = 1000 / hz;
    const endFrame = Math.ceil(240 / frameMs);
    assert.ok(fadeGain(1, 0, (endFrame - 1) * frameMs) > 0);
    assert.equal(fadeGain(1, 0, endFrame * frameMs), 0);
    assert.equal(fadeGain(1, 0, (endFrame + 10) * frameMs), 0);
    // All rates reach the same gain at one second, even without prior samples.
    closeTo(fadeGain(0.2, 0.8, hz * frameMs, 2000), 0.5);
  }
});

test('fadeGain rejects invalid gains, negative durations and non-finite or nonnumeric inputs', () => {
  assert.throws(() => fadeGain(-0.1, 1, 0), RangeError);
  assert.throws(() => fadeGain(0, 1.1, 0, 0), RangeError);
  assert.throws(() => fadeGain(0, 1, 0, -1), RangeError);
  assert.throws(() => fadeGain(NaN, 1, 0), TypeError);
  assert.throws(() => fadeGain(0, Infinity, 0), TypeError);
  assert.throws(() => fadeGain(0, 1, '120'), TypeError);
  assert.throws(() => fadeGain(0, 1, NaN, 0), TypeError);
  assert.throws(() => fadeGain(0, 1, 0, Infinity), TypeError);
});

function frameClock() {
  let time = 1000;
  let nextId = 0;
  const pending = new Map();

  // Separate dequeue from delivery to simulate a callback that cancel cannot reach.
  function dequeue() {
    assert.equal(pending.size, 1);
    const [[id, callback]] = pending;
    pending.delete(id);
    return callback;
  }

  return {
    now: () => time,
    request(callback) {
      const id = nextId++;
      pending.set(id, callback);
      return id;
    },
    cancel: (id) => pending.delete(id),
    pending: () => pending.size,
    dequeue,
    step(ms) {
      time += ms;
      dequeue()(time);
    },
  };
}

test('score rise follows page changes, including silence, without restarting its 420 ms clock', () => {
  const clock = frameClock();
  const writes = [];
  const gainAt = createGainTrack([
    { y: 0, gain: 1 }, { y: 100, gain: 0.4 },
    { y: 200, gain: 0 }, { y: 300, gain: 0.73 },
  ]);
  let y = 0;
  const rise = createScoreRise({ ...clock, target: () => gainAt(y), write: g => writes.push(g) });
  assert.equal(rise.active(), false);
  rise.start();
  assert.equal(rise.active(), true);
  assert.deepEqual(writes, [0]);
  clock.step(105);
  y = 100;
  clock.step(105);
  y = 200;
  clock.step(105);
  assert.equal(rise.active(), true);
  y = 300;
  clock.step(105);
  assert.deepEqual(writes, [0, 5 / 32, 0.2, 0, 0.73]);
  assert.equal(rise.active(), false);
  assert.equal(clock.pending(), 0);
});

test('stop cancels even frame ID zero and pausing mid-rise leaves the last gain intact', () => {
  const clock = frameClock();
  const writes = [];
  const rise = createScoreRise({ ...clock, target: () => 1, write: g => writes.push(g) }, 100);
  rise.start();
  rise.stop();
  assert.equal(clock.pending(), 0);
  rise.start();
  clock.step(50);
  rise.stop();
  rise.stop();
  assert.equal(rise.active(), false);
  assert.equal(clock.pending(), 0);
  assert.deepEqual(writes, [0, 0, 0.5]);
});

test('restarting cancels the pending frame and measures a fresh rise from zero', () => {
  const clock = frameClock();
  const writes = [];
  const rise = createScoreRise({ ...clock, target: () => 0.8, write: g => writes.push(g) }, 80);
  rise.start();
  clock.step(40);
  rise.start();
  assert.equal(clock.pending(), 1);
  clock.step(40);
  assert.equal(rise.active(), true);
  clock.step(90);
  assert.deepEqual(writes, [0, 0.4, 0, 0.4, 0.8]);
  assert.equal(rise.active(), false);
  assert.equal(clock.pending(), 0);
});

test('dequeued frames cannot write or schedule more work after stop or restart', () => {
  const clock = frameClock();
  const writes = [];
  const rise = createScoreRise({ ...clock, target: () => 1, write: g => writes.push(g) });
  rise.start();
  const stopped = clock.dequeue();
  rise.stop();
  stopped(clock.now());
  assert.deepEqual(writes, [0]);
  assert.equal(clock.pending(), 0);

  rise.start();
  const replaced = clock.dequeue();
  rise.start();
  clock.step(210);
  replaced(clock.now());
  assert.deepEqual(writes, [0, 0, 0, 0.5]);
  assert.equal(rise.active(), true);
  clock.step(210);
  assert.deepEqual(writes, [0, 0, 0, 0.5, 1]);
  assert.equal(clock.pending(), 0);
});

test('a zero-duration rise writes only the current target and never requests a frame', () => {
  const clock = frameClock();
  const writes = [];
  let gain = 0.63;
  const rise = createScoreRise({ ...clock, target: () => gain, write: g => writes.push(g) }, 0);
  rise.start();
  gain = 0;
  rise.start();
  assert.deepEqual(writes, [0.63, 0]);
  assert.equal(rise.active(), false);
  assert.equal(clock.pending(), 0);
});

test('a pause triggered inside write prevents the next frame from being requested', () => {
  const clock = frameClock();
  const rise = createScoreRise({
    ...clock,
    target: () => 1,
    write(gain) {
      if (gain > 0) rise.stop();
    },
  });
  rise.start();
  clock.step(100);
  assert.equal(rise.active(), false);
  assert.equal(clock.pending(), 0);
});
