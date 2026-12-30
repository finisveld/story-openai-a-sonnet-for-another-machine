import test from 'node:test';
import assert from 'node:assert/strict';
import {createScoreBed} from '../src/lib/score-bed.mjs';

// All fixtures are short, synthetic interleaved stereo buffers. At 1 kHz the
// millisecond cue positions below are also their absolute frame positions.
const pcm = (...values) => new Float32Array(values);
const axes = {left: pcm(1, 0), right: pcm(0, 1)};
const h = Math.SQRT1_2;
const c = Math.cos(Math.PI / 8);
const s = Math.sin(Math.PI / 8);

test('delayed first cue has no fade-in, loops both channels at its own origin and applies gain', () => {
  const source = pcm(0.25, -0.5, 0.75, 1, -0.25, 0.5);
  const sample = createScoreBed({rate: 1000, tracks: {短段: source},
    cues: [{startMs: 2, key: '短段', gain: 0.5}]});
  const data = sample(0, 7);
  assert.deepEqual(data, pcm(0, 0, 0, 0, 0.125, -0.25, 0.375, 0.5, -0.125, 0.25, 0.125, -0.25, 0.375, 0.5));
  data.fill(0);
  assert.deepEqual(sample(4, 2), pcm(-0.125, 0.25, 0.125, -0.25));
  assert.deepEqual(source, pcm(0.25, -0.5, 0.75, 1, -0.25, 0.5));
  assert.deepEqual(sample(4, 0), pcm());
});

test('equal-power crossfade includes the old endpoint and ends exactly on the new one', () => {
  const sample = createScoreBed({tracks: axes, rate: 1000, fadeMs: 4, cues: [
    {startMs: 0, key: 'left', gain: 1}, {startMs: 3, key: 'right', gain: 1},
  ]});
  const data = sample(3, 5);
  assert.deepEqual(data, pcm(1, 0, c, s, h, h, s, c, 0, 1));
  for (let i = 0; i < data.length; i += 2) {
    assert.ok(Math.abs(data[i] ** 2 + data[i + 1] ** 2 - 1) < 1e-7);
  }
});

test('a new cue for the same track restarts immediately under the fade and plays only once', () => {
  const sample = createScoreBed({rate: 1000, fadeMs: 2,
    tracks: {a: pcm(0.25, -0.25, 0.5, -0.5, 1, -1)}, cues: [
      {startMs: 0, key: 'a'}, {startMs: 4, key: 'a', gain: 0.5, loop: false},
    ]});
  // At frame 5 the old voice is at index 2, the new one already at index 1.
  assert.deepEqual(sample(3, 6), pcm(0.25, -0.25, 0.5, -0.5, 1.25 * h, -1.25 * h, 0.5, -0.5, 0, 0, 0, 0));
  assert.deepEqual(sample(500000000, 2), pcm(0, 0, 0, 0));
});

test('null fades to silence and back; exhausted one-shots never wrap during a fade', () => {
  const sample = createScoreBed({tracks: axes, rate: 1000, fadeMs: 2, cues: [
    {startMs: 0, key: 'left'}, {startMs: 2, key: null}, {startMs: 6, key: 'right'},
    {startMs: 9, key: 'left', loop: false},
  ]});
  assert.deepEqual(sample(2, 7), pcm(1, 0, h, 0, 0, 0, 0, 0, 0, 0, 0, h, 0, 1));
  assert.deepEqual(sample(9, 3), pcm(0, 1, 0, h, 0, 0));
  assert.deepEqual(createScoreBed({tracks: {}, cues: []})(42, 2), pcm(0, 0, 0, 0));
});

test('a third voice fades over the evolving two-voice mix without dropping the oldest voice', () => {
  const sample = createScoreBed({tracks: {...axes, third: pcm(-0.5, 0)}, rate: 1000, fadeMs: 4, cues: [
    {startMs: 0, key: 'left'}, {startMs: 3, key: 'right'}, {startMs: 5, key: 'third'},
  ]});
  // Frame 5: the previous mix is still 50/50. Frame 6: 3/4 through
  // transition one and 1/4 through transition two, with all voices audible.
  assert.deepEqual(sample(5, 5), pcm(h, h, s * c - 0.5 * s, c * c, -0.5 * h, h, -0.5 * c, s, -0.5, 0));
});

test('fractional starts never play early; a zero fade cuts on the first eligible sample', () => {
  const cues = [{startMs: 0.5, key: 'left'}, {startMs: 1.5, key: 'right'}];
  const cut = createScoreBed({tracks: axes, rate: 1000, fadeMs: 0, cues});
  assert.deepEqual(cut(0, 4), pcm(0, 0, 1, 0, 0, 1, 0, 1));
  const fade = createScoreBed({tracks: axes, rate: 1000, fadeMs: 2, cues});
  assert.deepEqual(fade(0, 5), pcm(0, 0, 1, 0, c, s, s, c, 0, 1));
});

test('shuffled blocks and individual seeks are bit-identical to continuous rendering', () => {
  const sample = createScoreBed({rate: 1000, fadeMs: 7, tracks: {
    a: pcm(0.1, -0.3, 0.8, 0.7, -0.2, 0), b: pcm(0.9, 0.2, -0.6, 0.4),
  }, cues: [
    {startMs: 1, key: 'a'}, {startMs: 4.25, key: 'b', gain: 0.7},
    {startMs: 6, key: null}, {startMs: 7, key: 'a', loop: false},
    {startMs: 8, key: 'b'}, {startMs: 21, key: 'a', gain: 0.35},
    {startMs: 38, key: 'b', gain: 0},
  ]});
  const expected = sample(0, 49);
  const result = new Float32Array(expected.length);
  const cuts = [0, 1, 5, 6, 8, 9, 11, 15, 21, 23, 35, 42, 49];
  for (const i of [5, 3, 10, 6, 0, 11, 9, 2, 7, 1, 4, 8]) {
    result.set(sample(cuts[i], cuts[i + 1] - cuts[i]), 2 * cuts[i]);
  }
  assert.deepEqual(result, expected);
  for (let i = 48; i >= 0; i--) assert.deepEqual(sample(i, 1), expected.slice(i * 2, i * 2 + 2));
});

test('default 48 kHz / 2400 ms fade can be sought directly after three hours', () => {
  const sample = createScoreBed({tracks: axes, cues: [
    {startMs: 0, key: 'left'}, {startMs: 10800000, key: 'right'},
  ]});
  const start = 518400000;
  assert.deepEqual(sample(start + 115200, 1), pcm(0, 1));
  assert.deepEqual(sample(start + 57600, 1), pcm(h, h));
  assert.deepEqual(sample(start - 1, 2), pcm(1, 0, 1, 0));
  const loop = createScoreBed({tracks: {a: pcm(1, 0, 0, 1, -1, 0)}, cues: [{startMs: 1, key: 'a'}]});
  assert.deepEqual(loop(start + 2, 3), pcm(-1, 0, 1, 0, 0, 1));
});

test('reject invalid tracks, inherited keys, unordered cues and unsafe sample ranges', () => {
  const cue = {startMs: 1, key: 'left'};
  const make = options => createScoreBed({tracks: axes, cues: [cue], ...options});
  for (const tracks of [null, [], {left: []}, {left: pcm()}, {left: pcm(1)}, {left: pcm(NaN, 0)}]) {
    assert.throws(() => make({tracks}));
  }
  for (const patch of [{key: 'constructor'}, {key: '__proto__'}, {startMs: -1}, {startMs: Infinity},
    {gain: -1}, {gain: NaN}, {loop: 0}]) {
    assert.throws(() => make({cues: [{...cue, ...patch}]}));
  }
  assert.throws(() => make({cues: [cue, {startMs: 0, key: null}]}));
  for (const options of [{rate: 0}, {rate: NaN}, {fadeMs: -1}, {fadeMs: Infinity}, {cues: null}]) {
    assert.throws(() => make(options));
  }
  const sample = make({});
  for (const args of [[-1, 0], [0.5, 2], [0, -1], [0, 1.5], [0, NaN], [Number.MAX_SAFE_INTEGER, 1]]) {
    assert.throws(() => sample(...args));
  }
});
