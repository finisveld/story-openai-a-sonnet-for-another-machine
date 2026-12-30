import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectJoins } from './cue-envelope.mjs';
import { passageSound } from './passage-sound.mjs';

const empty = { frames: 0, rms: 0, peak: 0, leftRms: 0, rightRms: 0, quietMs: 0 };

test('a single frame without context has no synthetic joins or downmix cancellation', () => {
  const pcm = Float32Array.of(-0.75, 0.75);
  assert.deepEqual(passageSound(pcm, 48000, 0, 1), {
    before: empty,
    during: { frames: 1, rms: 0.75, peak: 0.75, leftRms: 0.75, rightRms: 0.75, quietMs: 0 },
    after: empty,
    joins: [],
  });
});

test('a missing side omits just that join, keeping the other local frame index', () => {
  const pcm = Float32Array.of(0, 0, 0.25, 0, 0, 0.5, 0, 0);
  const first = passageSound(pcm, 1000, 0, 3);
  const last = passageSound(pcm, 1000, 1, 4);
  assert.deepEqual(first.before, empty);
  assert.equal(first.after.frames, 1);
  assert.deepEqual(first.joins, inspectJoins(pcm, 1000, [3]));
  assert.equal(last.before.frames, 1);
  assert.deepEqual(last.after, empty);
  assert.deepEqual(last.joins, inspectJoins(pcm, 1000, [1]));
});

test('one-frame passage and contexts stay disjoint even when join windows overlap', () => {
  const pcm = Float32Array.of(0, 0, -1.25, 0.25, 0.5, 0);
  const { before, during, after, joins } = passageSound(pcm, 48000, 1, 2);
  assert.equal(before.quietMs, 1000 / 48000);
  assert.deepEqual(during, {
    frames: 1, rms: Math.sqrt(1.625 / 2), peak: 1.25, leftRms: 1.25, rightRms: 0.25, quietMs: 0,
  });
  assert.equal(after.peak, 0.5);
  assert.equal(after.frames, 1);
  assert.deepEqual(joins, inspectJoins(pcm, 48000, [1, 2]));
  assert.deepEqual(joins.map(join => join.possibleClick), [null, null]);
});

test('only the nearest two seconds on each side count; the passage itself is not capped', () => {
  const rate = 8000;
  const start = 16001;
  const end = start + 16003;
  const pcm = new Float32Array(2 * (end + 16001)).fill(1);
  pcm.fill(0.25, 2, 2 * start);
  pcm.fill(-0.5, 2 * start, 2 * end);
  pcm.fill(0.125, 2 * end, pcm.length - 2);
  const original = pcm.slice();
  const { before, during, after } = passageSound(pcm, rate, start, end);
  assert.deepEqual([before.frames, during.frames, after.frames], [16000, 16003, 16000]);
  assert.deepEqual([before.rms, during.rms, after.rms], [0.25, 0.5, 0.125]);
  assert.deepEqual([before.peak, during.peak, after.peak], [0.25, 0.5, 0.125]);
  assert.deepEqual(pcm, original);
});

test('a fully silent PCM view uses local indices and distinguishes silence from absent context', () => {
  const source = new Float32Array(2 * 602);
  source[0] = 1;
  source[source.length - 1] = -1;
  const pcm = source.subarray(2, -2);
  const { before, during, after, joins } = passageSound(pcm, 48000, 120, 360);
  assert.deepEqual(before, { ...empty, frames: 120, quietMs: 2.5 });
  assert.deepEqual(during, { ...empty, frames: 240, quietMs: 5 });
  assert.deepEqual(after, { ...empty, frames: 240, quietMs: 5 });
  assert.deepEqual(joins.map(join => join.frame), [120, 360]);
  assert.deepEqual(joins.map(join => join.possibleClick), [false, false]);
});

test('a planned silent passage between fades reports its duration, not a fault', () => {
  const pcm = new Float32Array(2 * 506);
  pcm.set([0.5, -0.5, 0.25, -0.25, 0, 0]);
  pcm.set([0, 0, -0.25, 0.25, -0.5, 0.5], 2 * 503);
  const report = passageSound(pcm, 1000, 3, 503);
  assert.deepEqual(report.during, { ...empty, frames: 500, quietMs: 500 });
  assert.equal(report.before.quietMs, 1);
  assert.equal(report.after.quietMs, 1);
  assert.deepEqual(report.joins.map(join => join.possibleClick), [false, false]);
  assert.deepEqual(report.joins.map(join => join.jump), [0, 0]);
});

test('quietMs counts scattered quiet frames but neither polarity at the -70 dBFS limit', () => {
  const limit = Math.fround(10 ** (-70 / 20));
  const pcm = Float32Array.of(-limit, 0, 0, 0, 0, limit, limit / 2, -limit / 2, 0, -1);
  const { during } = passageSound(pcm, 8000, 0, 5);
  assert.equal(during.quietMs, 0.25);
  assert.equal(during.frames, 5);
});

test('asymmetric stereo uses per-channel RMS and both-channel energy, not a mean of RMS', () => {
  const pcm = Float32Array.of(0.25, 0, -1, 0, 0, 0.5, 0, -0.25);
  const { before, during, after } = passageSound(pcm, 44100, 1, 3);
  assert.deepEqual([before.leftRms, before.rightRms], [0.25, 0]);
  assert.deepEqual(during, {
    frames: 2, rms: Math.sqrt(1.25 / 4), peak: 1,
    leftRms: Math.sqrt(1 / 2), rightRms: Math.sqrt(0.25 / 2), quietMs: 0,
  });
  assert.deepEqual([after.leftRms, after.rightRms], [0, 0.25]);
});

test('abrupt entry and handoff return the original 50 ms inspectJoins reports', () => {
  const pcm = new Float32Array(2 * 300);
  pcm.fill(-0.25, 0, 200);
  pcm.fill(0.5, 200, 400);
  pcm.fill(0.125, 400);
  const { joins } = passageSound(pcm, 1000, 100, 200);
  assert.deepEqual(joins, inspectJoins(pcm, 1000, [100, 200]));
  assert.deepEqual(joins.map(join => join.jump), [0.75, 0.375]);
  assert.deepEqual(joins.map(join => join.possibleClick), [true, true]);
});

test('a continuous crossfade between two test tones has no abrupt boundary steps', () => {
  const pcm = new Float32Array(2 * 2400);
  for (let i = 0; i < 2400; i++) {
    const mix = Math.max(0, Math.min(1, (i - 800) / 800));
    pcm[2 * i] = (1 - mix) * Math.sin(2 * Math.PI * i / 40);
    pcm[2 * i + 1] = mix * Math.sin(2 * Math.PI * i / 32);
  }
  const { before, during, after, joins } = passageSound(pcm, 8000, 800, 1600);
  assert.equal(before.rightRms, 0);
  assert.equal(after.leftRms, 0);
  assert.ok(during.leftRms > 0 && during.rightRms > 0);
  assert.deepEqual(joins.map(join => join.possibleClick), [false, false]);
});

test('rejects invalid frames, PCM, rates and nonfinite samples even with no joins', () => {
  const pcm = new Float32Array(8);
  for (const [start, end] of [[-1, 2], [1, 1], [3, 2], [0, 5], [0.5, 2], [1, 2.5], [0, NaN], ['0', 2]]) {
    assert.throws(() => passageSound(pcm, 1000, start, end), RangeError);
  }
  assert.throws(() => passageSound(new Float64Array(8), 1000, 0, 4), TypeError);
  assert.throws(() => passageSound(new Float32Array(3), 1000, 0, 1), RangeError);
  assert.throws(() => passageSound(new Float32Array(0), 1000, 0, 0), RangeError);
  for (const rate of [0, 1.5, Infinity, 2 ** 53]) {
    assert.throws(() => passageSound(pcm, rate, 0, 4), RangeError);
  }
  for (const invalid of [NaN, Infinity, -Infinity]) {
    pcm[3] = invalid;
    assert.throws(() => passageSound(pcm, 1000, 0, 4), TypeError);
  }
});
