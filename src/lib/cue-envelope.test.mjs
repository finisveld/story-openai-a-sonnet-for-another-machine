import assert from 'node:assert/strict';
import test from 'node:test';
import { edgeSilence, inspectJoins, inspectLoop } from './cue-envelope.mjs';

test('silence has finite zero ratios and the default window is 50 ms per side', () => {
  const pcm = new Float32Array(2 * 120);
  const side = { frames: 50, rms: 0, peak: 0, maxStepL: 0, maxStepR: 0 };
  assert.deepEqual(inspectJoins(pcm, 1000, [60]), [{
    frame: 60, jumpL: 0, jumpR: 0, jump: 0, before: side, after: side, peak: 0,
    relativePeakDiff: 0, jumpToPeak: 0, possibleClick: false,
  }]);
  assert.deepEqual(inspectJoins(pcm, 1000, []), []);
});

test('a DC polarity reversal can click even with identical RMS and peaks', () => {
  const pcm = Float32Array.of(-0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5, -0.5);
  const [join] = inspectJoins(pcm, 48000, [2]);
  assert.equal(join.before.rms, 0.5);
  assert.deepEqual(join.after, join.before);
  assert.equal(join.peak, 0.5);
  assert.equal(join.jumpL, 1);
  assert.equal(join.jumpR, 1);
  assert.equal(join.jump, 1);
  assert.equal(join.relativePeakDiff, 0);
  assert.equal(join.jumpToPeak, 2);
  assert.equal(join.possibleClick, true);
});

test('a small right-channel cut is not masked by large left-channel steps', () => {
  const delta = 2 ** -20;
  const pcm = Float32Array.of(1, 0, -1, 0, -1, delta, 1, delta);
  const [join] = inspectJoins(pcm, 44100, [2]);
  assert.equal(join.jumpL, 0);
  assert.equal(join.jumpR, delta);
  assert.equal(join.jump, delta);
  assert.equal(join.before.maxStepL, 2);
  assert.equal(join.after.maxStepR, 0);
  assert.equal(join.possibleClick, true);
});

test('stereo energy and peak ratios are distinct; equality with the local reference is not flagged', () => {
  const pcm = Float32Array.of(-1, 0, -0.5, 0, 0.25, 0, 0.5, 0);
  const [join] = inspectJoins(pcm, 8000, [2]);
  assert.equal(join.before.rms, Math.sqrt(1.25 / 4));
  assert.equal(join.after.rms, Math.sqrt(0.3125 / 4));
  assert.equal(join.before.peak, 1);
  assert.equal(join.after.peak, 0.5);
  assert.equal(join.relativePeakDiff, 0.5);
  assert.equal(join.jumpToPeak, 0.75);
  assert.equal(join.jump, join.before.maxStepL + join.after.maxStepL);
  assert.equal(join.possibleClick, false);
});

test('continuous sine: even the steepest zero crossing is not a hard cut', () => {
  const pcm = new Float32Array(2 * 960);
  for (let i = 0; i < 960; i++) {
    const sample = Math.sin(2 * Math.PI * (i - 479.5) / 960);
    pcm[2 * i] = sample;
    pcm[2 * i + 1] = -sample;
  }
  const joins = inspectJoins(pcm, 48000, [240, 480, 720], 5);
  const crossing = joins[1];
  assert.equal(crossing.before.frames, 240);
  assert.ok(Math.abs(crossing.before.rms - Math.SQRT1_2) < 1e-7);
  assert.ok(crossing.jump > crossing.before.maxStepL);
  assert.ok(crossing.jump > crossing.after.maxStepL);
  for (const join of joins) assert.equal(join.possibleClick, false);
});

test('windows round and clip at either end without padding, wrapping or modifying inputs', () => {
  const pcm = Float32Array.of(1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7);
  const original = pcm.slice();
  const boundaries = Object.freeze([1, 6]);
  const [first, last] = inspectJoins(pcm, 1000, boundaries, 2.6);
  assert.deepEqual([first.frame, last.frame], [1, 6]);
  assert.deepEqual(first.before, { frames: 1, rms: 1, peak: 1, maxStepL: null, maxStepR: null });
  assert.equal(first.after.frames, 3);
  assert.equal(first.after.rms, Math.sqrt(29 / 3));
  assert.equal(last.before.frames, 3);
  assert.equal(last.before.rms, Math.sqrt(77 / 3));
  assert.equal(last.after.frames, 1);
  assert.equal(last.after.peak, 7);
  assert.equal(first.possibleClick, null);
  assert.equal(last.possibleClick, null);
  assert.deepEqual(pcm, original);
});

test('loop tail to head: the join is the first frame of the next copy', () => {
  const loop = Float32Array.of(0, 0, 0, 0, 0.25, -0.25, 0.25, -0.25);
  const repeated = new Float32Array(2 * loop.length);
  repeated.set(loop);
  repeated.set(loop, loop.length);
  const seam = loop.length / 2;
  const [join] = inspectJoins(repeated, 1000, [seam], 2);
  assert.equal(join.before.rms, 0.25);
  assert.equal(join.after.rms, 0);
  assert.equal(join.jump, 0.25);
  assert.equal(join.relativePeakDiff, 1);
  assert.equal(join.jumpToPeak, 1);
  assert.equal(join.possibleClick, true);

  const [short] = inspectJoins(repeated, 1000, [seam], 0.1);
  assert.equal(short.before.frames, 1);
  assert.equal(short.after.frames, 1);
  assert.equal(short.jump, join.jump);
  assert.equal(short.possibleClick, null);
});

test('inspectLoop matches a join between two copies, even for overlapping or clipped windows', () => {
  const loop = Float32Array.of(-0.5, 0, 0.25, -1, 0.125, 0.5, 0.75, 0, 0.5, 0.25);
  const original = loop.slice();
  // Only this tiny reference fixture needs two copies.
  const repeated = Float32Array.of(...loop, ...loop);
  for (const ms of [0.1, 2, 2.6, 50]) {
    const [expected] = inspectJoins(repeated, 1000, [5], ms);
    const { channels, ...summary } = inspectLoop(loop, 1000, ms);
    assert.deepEqual(summary, expected);
    assert.equal(channels.left.jump, expected.jumpL);
    assert.equal(channels.right.jump, expected.jumpR);
    assert.equal(channels.left.possibleClick || channels.right.possibleClick, expected.possibleClick);
  }
  assert.deepEqual(loop, original);
});

test('loop fade-out meets fade-in at zero; the middle peak is outside both windows', () => {
  const pcm = Float32Array.of(
    0, 0, 0.125, -0.125, 0.25, -0.25,
    1, -1,
    0.5, -0.5, 0.25, -0.25, 0, 0,
  );
  const join = inspectLoop(pcm, 1000, 3);
  assert.equal(join.frame, 7);
  assert.equal(join.before.peak, 0.5);
  assert.equal(join.after.peak, 0.25);
  assert.equal(join.relativePeakDiff, 0.5);
  assert.equal(join.jump, 0);
  assert.equal(join.possibleClick, false);
  assert.equal(join.channels.left.before.mean, 0.25);
  assert.equal(join.channels.right.after.mean, -0.125);
  assert.equal(join.channels.left.possibleClick, false);
  assert.equal(join.channels.right.possibleClick, false);
});

test('zero and the smallest positive Float32 stay distinct and finite at the seam', () => {
  const tiny = 2 ** -149;
  const pcm = Float32Array.of(0, tiny, 0, tiny, 0, tiny, 0, tiny);
  const join = inspectLoop(pcm, 48000);
  const { left, right } = join.channels;
  assert.equal(left.peak, 0);
  assert.equal(right.peak, tiny);
  assert.equal(right.before.rms, tiny);
  assert.equal(right.after.mean, tiny);
  for (const report of [join, left, right]) {
    assert.equal(report.relativePeakDiff, 0);
    assert.equal(report.jumpToPeak, 0);
    assert.equal(report.possibleClick, false);
  }
});

test('only the right channel has a DC step, despite a louder left-channel jump', () => {
  const pcm = Float32Array.of(-1, -0.125, 1, -0.125, -1, 0.25, 1, 0.25);
  const join = inspectLoop(pcm, 1000, 2);
  const { left, right } = join.channels;
  assert.equal(join.jump, 2);
  assert.equal(join.possibleClick, true);
  assert.equal(left.possibleClick, false);
  assert.equal(left.meanShift, 0);
  assert.equal(right.possibleClick, true);
  assert.equal(right.before.mean, 0.25);
  assert.equal(right.after.mean, -0.125);
  assert.equal(right.meanShift, -0.375);
  assert.equal(right.before.maxStep, 0);
  assert.equal(right.after.maxStep, 0);
  assert.equal(right.jump, 0.375);
  assert.equal(right.jumpToPeak, 1.5);
  assert.equal(right.relativePeakDiff, 0.5);
});

test('a left-only attack has a peak and internal step unlike a flat DC shift', () => {
  const pcm = Float32Array.of(1, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const join = inspectLoop(pcm, 1000, 4);
  const { left, right } = join.channels;
  assert.equal(join.possibleClick, true);
  assert.equal(left.possibleClick, true);
  assert.equal(left.jump, 1);
  assert.equal(left.after.peak, 1);
  assert.equal(left.after.maxStep, 0.5);
  assert.equal(left.after.rms, Math.sqrt(1.25 / 4));
  assert.equal(left.meanShift, 0.375);
  assert.equal(right.possibleClick, false);
  assert.equal(right.jumpToPeak, 0);
});

test('a one-frame loop has a measurable jump but no step reference', () => {
  const join = inspectLoop(Float32Array.of(-0.25, 0.5), 44100);
  assert.equal(join.frame, 1);
  assert.equal(join.jump, 0);
  assert.equal(join.possibleClick, null);
  for (const channel of Object.values(join.channels)) {
    assert.equal(channel.before.frames, 1);
    assert.equal(channel.after.maxStep, null);
    assert.equal(channel.possibleClick, null);
  }
});

test('inspectLoop applies the same PCM, rate and window validation as inspectJoins', () => {
  const pcm = new Float32Array(20);
  assert.throws(() => inspectLoop([], 1000), TypeError);
  assert.throws(() => inspectLoop(new Float32Array(0), 1000), RangeError);
  assert.throws(() => inspectLoop(new Float32Array(3), 1000), RangeError);
  assert.throws(() => inspectLoop(pcm, 0), RangeError);
  assert.throws(() => inspectLoop(pcm, 1000, NaN), TypeError);
  assert.throws(() => inspectLoop(pcm, 1000, -1), RangeError);
  pcm[10] = Infinity;
  assert.throws(() => inspectLoop(pcm, 1000, 2), TypeError);
});

test('rejects invalid PCM, including nonfinite samples outside the windows', () => {
  for (const pcm of [null, [], new Float64Array(8)]) {
    assert.throws(() => inspectJoins(pcm, 1000, [1]), TypeError);
  }
  for (const length of [0, 5]) {
    assert.throws(() => inspectJoins(new Float32Array(length), 1000, []), RangeError);
  }
  for (const sample of [NaN, Infinity, -Infinity]) {
    const pcm = new Float32Array(16);
    pcm[15] = sample;
    assert.throws(() => inspectJoins(pcm, 1000, [2], 1), TypeError);
  }
});

test('rejects invalid rates, windows and non-interior or unordered frame indices', () => {
  const pcm = new Float32Array(8);
  for (const rate of [0, -1, 1.5, NaN, Infinity, 2 ** 53, '48000']) {
    assert.throws(() => inspectJoins(pcm, rate, [2]), RangeError);
  }
  for (const ms of [NaN, Infinity, '50', null]) {
    assert.throws(() => inspectJoins(pcm, 1000, [2], ms), TypeError);
  }
  for (const ms of [0, -1, Number.MAX_VALUE]) {
    assert.throws(() => inspectJoins(pcm, 1000, [2], ms), RangeError);
  }
  assert.throws(() => inspectJoins(pcm, 1000, null), TypeError);
  for (const list of [[-1], [0], [4], [5], [1.5], [NaN], ['2'], [2, 1], [2, 2], Array(1)]) {
    assert.throws(() => inspectJoins(pcm, 1000, list), RangeError);
  }
});

test('edgeSilence reports both full runs but counts a silent clip only once', () => {
  const pcm = new Float32Array(2 * 2400);
  assert.deepEqual(edgeSilence(pcm, 48000), {
    thresholdDb: -70, allSilent: true,
    headFrames: 2400, headMs: 50,
    tailFrames: 2400, tailMs: 50,
    uniqueFrames: 2400, uniqueMs: 50,
  });
  const tiny = edgeSilence(Float32Array.of(2 ** -149, -0.0001), 48000);
  assert.equal(tiny.allSilent, true);
  assert.equal(tiny.uniqueFrames, 1);
});

test('activity in either channel stops both edge runs at the same single active frame', () => {
  for (const [l, r] of [[-0.0004, 0], [0, 0.0004]]) {
    const pcm = Float32Array.of(0, 0, l, r, 0, -0.0001, 0, 0);
    assert.deepEqual(edgeSilence(pcm, 8000), {
      thresholdDb: -70, allSilent: false,
      headFrames: 1, headMs: 0.125,
      tailFrames: 2, tailMs: 0.25,
      uniqueFrames: 3, uniqueMs: 0.375,
    });
    assert.equal(edgeSilence(pcm, 8000, -60).allSilent, true);
  }
});

test('the exact Float32 threshold is active at either polarity; interior silence is excluded', () => {
  for (const db of [0, -70]) {
    const limit = 10 ** (db / 20);
    const pcm = Float32Array.of(-limit, 0, 0, 0, 0, limit);
    const result = edgeSilence(pcm, 44100, db);
    assert.equal(result.allSilent, false);
    assert.equal(result.headFrames, 0);
    assert.equal(result.tailFrames, 0);
    assert.equal(result.uniqueFrames, 0);
  }
});

test('a tiny loop jump can coexist with a 50 ms zero tail and a much shorter quiet head', () => {
  const pcm = new Float32Array(2 * 4800);
  pcm[0] = 0.00000564;
  pcm[2] = 0.25;
  pcm[2 * 2399 + 1] = -0.25;
  const original = pcm.slice();
  const loop = inspectLoop(pcm, 48000);
  assert.equal(loop.jump, pcm[0]);
  assert.equal(loop.before.peak, 0);
  const result = edgeSilence(pcm, 48000);
  assert.equal(result.headFrames, 1);
  assert.equal(result.tailFrames, 2400);
  assert.equal(result.tailMs, 50);
  assert.equal(result.uniqueFrames, 2401);
  // With strict comparison at the smallest positive Float32, only zeros count.
  const zeros = edgeSilence(pcm, 48000, 20 * Math.log10(2 ** -149));
  assert.equal(zeros.headFrames, 0);
  assert.equal(zeros.tailFrames, 2400);
  assert.deepEqual(pcm, original);
});

test('edgeSilence rejects nonfinite samples even between active endpoints', () => {
  for (const value of [NaN, Infinity, -Infinity]) {
    for (const i of [0, 3, 5]) {
      const pcm = Float32Array.of(1, 0, 0, 0, 0, 1);
      pcm[i] = value;
      assert.throws(() => edgeSilence(pcm, 48000), TypeError);
    }
  }
});

test('edgeSilence validates stereo frames, rate and the dBFS threshold', () => {
  const pcm = new Float32Array(2);
  assert.throws(() => edgeSilence([], 48000), TypeError);
  assert.throws(() => edgeSilence(new Float32Array(0), 48000), RangeError);
  assert.throws(() => edgeSilence(new Float32Array(3), 48000), RangeError);
  assert.throws(() => edgeSilence(pcm, 0), RangeError);
  for (const db of [NaN, Infinity, -Infinity, '-70', null]) {
    assert.throws(() => edgeSilence(pcm, 48000, db), TypeError);
  }
  for (const db of [-1000, 1000]) {
    assert.throws(() => edgeSilence(pcm, 48000, db), RangeError);
  }
});
