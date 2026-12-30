import test from 'node:test';
import assert from 'node:assert/strict';
import {createScoreMeter} from '../src/lib/score-meter.mjs';

const pcm = (...samples) => new Float32Array(samples);
const zeros = frames => new Float32Array(2 * frames);

test('empty blocks and an empty stream have zero levels; finish closes the meter', () => {
  const meter = createScoreMeter();
  meter.push(zeros(0));
  assert.deepEqual(meter.finish(), {frames: 0, peak: 0, rms: 0, clipped: 0, silences: []});
  assert.throws(() => meter.push(pcm(0, 0)), /finished/);
});

test('linear peak, RMS over both channels, and inclusive clipping per sample, not per frame', () => {
  const meter = createScoreMeter();
  meter.push(pcm(-1, 1, 0.5, 0));
  meter.push(pcm(0, -2, 1.5, 0.25));
  assert.deepEqual(meter.finish(), {
    frames: 4, peak: 2, rms: Math.sqrt(8.5625 / 8), clipped: 4, silences: [],
  });
});

test('48 kHz: reject 95999 quiet frames, retain exactly 96000 at EOF across blocks once', () => {
  const meter = createScoreMeter();
  const second = zeros(48000);
  meter.push(second);
  meter.push(second.subarray(2));
  meter.push(pcm(0, -0.5));
  meter.push(second);
  meter.push(zeros(0));
  meter.push(second);
  const expected = {
    frames: 192000, peak: 0.5, rms: Math.sqrt(0.25 / 384000), clipped: 0,
    silences: [{startMs: 2000, endMs: 4000}],
  };
  assert.deepEqual(meter.finish(), expected);
  assert.deepEqual(meter.finish(), expected);
});

test('either channel above -70 dBFS interrupts a run; fractional endpoints use absolute frames', () => {
  const meter = createScoreMeter(3);
  // Values straddle 10^(-70/20). Every quiet frame has nonzero samples.
  const quiet = pcm(-0.000316, 0.000316, 0.000316, -0.000316);
  for (let i = 0; i < 3; i++) meter.push(quiet);
  meter.push(pcm(0, -0.000317)); // frame 6
  for (let i = 0; i < 3; i++) meter.push(quiet);
  meter.push(pcm(0.000317, 0)); // frame 13
  meter.push(zeros(5)); // short final run, not part of the preceding interval
  assert.deepEqual(meter.finish().silences, [
    {startMs: 0, endMs: 2000},
    {startMs: 7000 / 3, endMs: 13000 / 3},
  ]);
});

test('arbitrary subarray splits preserve quiet energy, clipping and silence boundaries exactly', () => {
  const data = zeros(258);
  data[0] = -1;
  const tiny = 2 ** -28;
  data.fill(tiny, 2, data.length - 2);
  data[data.length - 1] = 1.5;
  const whole = createScoreMeter(16);
  whole.push(data);
  const split = createScoreMeter(16);
  const cuts = [0, 1, 2, 17, 63, 64, 173, 256, 257, 258];
  for (let i = 1; i < cuts.length; i++) split.push(data.subarray(2 * cuts[i - 1], 2 * cuts[i]));
  const expected = {
    frames: 258, peak: 1.5, rms: Math.sqrt((3.25 + 512 * tiny ** 2) / 516), clipped: 2,
    silences: [{startMs: 62.5, endMs: 16062.5}],
  };
  assert.deepEqual(whole.finish(), expected);
  assert.deepEqual(split.finish(), expected);
});

test('three-hour frame clock with one reused synthetic buffer and trailing silence', () => {
  const rate = 7;
  const meter = createScoreMeter(rate);
  const second = zeros(rate).fill(-0.25);
  const seconds = 3 * 60 * 60;
  for (let i = 0; i < seconds; i++) meter.push(second);
  second.fill(0);
  meter.push(second);
  meter.push(second);
  meter.push(zeros(1));
  const frames = (seconds + 2) * rate + 1;
  assert.deepEqual(meter.finish(), {
    frames, peak: 0.25, rms: Math.sqrt(seconds * rate * 0.0625 / frames), clipped: 0,
    silences: [{startMs: 10800000, endMs: frames * 1000 / rate}],
  });
});

test('bad rates, types, partial stereo frames and nonfinite samples are rejected atomically', () => {
  for (const rate of [0, -1, 1.5, NaN, Infinity, '48000']) {
    assert.throws(() => createScoreMeter(rate), RangeError);
  }
  const meter = createScoreMeter(2);
  meter.push(zeros(4));
  for (const input of [null, [0, 0], new Float64Array(2), new Int16Array(2)]) {
    assert.throws(() => meter.push(input), TypeError);
  }
  assert.throws(() => meter.push(pcm(1, 1, 0)), /stereo/);
  // The first bad-block frame would close the pending silence and add two clips.
  for (const bad of [NaN, Infinity, -Infinity]) {
    assert.throws(() => meter.push(pcm(-2, 3, bad, 0)), /frame 5/);
    assert.throws(() => meter.push(pcm(-2, 3, 0, bad)), /frame 5/);
  }
  meter.push(pcm(0, 0, 0.5, 0));
  assert.deepEqual(meter.finish(), {
    frames: 6, peak: 0.5, rms: Math.sqrt(0.25 / 12), clipped: 0,
    silences: [{startMs: 0, endMs: 2500}],
  });
});
