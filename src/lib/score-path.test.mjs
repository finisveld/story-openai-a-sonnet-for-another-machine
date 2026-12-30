import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectScore, scorePath} from './score-path.mjs';

test('chapter jumps in either direction use anchor order and exact half-open boundaries', () => {
  const points = [
    {id: 'cover', y: 0},
    {id: 'shore', y: 12.25},
    {id: 'map', y: 15},
    {id: 'crossing', y: 25.5},
    {id: 'still', y: 40},
    {id: 'pause', y: 41},
    {id: 'return', y: 80.75}
  ];
  const cues = [
    {id: 'pause', key: null, gain: 0},
    {id: 'return', key: 'foam', gain: 0.4},
    {id: 'crossing', key: 'foam', gain: 0.4, loop: true},
    {id: 'still', key: null, gain: 0},
    {id: 'shore', key: 'foam', gain: 0.4}
  ];
  const {stops, at} = scorePath(points, cues);
  assert.deepEqual(stops, [
    {id: 'shore', startMs: 12.25, key: 'foam', gain: 0.4, loop: true},
    {id: 'still', startMs: 40, key: null, gain: 0, loop: true},
    {id: 'return', startMs: 80.75, key: 'foam', gain: 0.4, loop: true}
  ]);
  assert.deepEqual(scorePath(points, [...cues].reverse()).stops, stops);
  for (const [y, expected] of [
    [80.75, stops[2]], [12.249, null], [40, stops[1]], [39.999, stops[0]],
    [80.749, stops[1]], [12.25, stops[0]], [0, null], [1000, stops[2]],
    [41, stops[1]], [25.5, stops[0]], [15, stops[0]], [-1, null]
  ]) {
    assert.strictEqual(at(y), expected);
  }
});

test('a short edition skips missing chapters before coalescing; empty paths have no selection', () => {
  const cues = [
    {id: 'a', key: 'rain', gain: 0.6},
    {id: 'b', key: 'wind', gain: 0.6},
    {id: 'c', key: 'rain', gain: 0.6}
  ];
  const full = [{id: 'a', y: 0}, {id: 'b', y: 10}, {id: 'c', y: 20}];
  assert.deepEqual(scorePath(full, cues).stops.map(s => s.key), ['rain', 'wind', 'rain']);
  const short = scorePath([full[0], full[2]], cues);
  assert.equal(short.stops.length, 1);
  assert.equal(short.at(20).id, 'a');
  for (const path of [scorePath([], cues), scorePath(full, []), scorePath([{id: 'd', y: 0}], cues)]) {
    assert.deepEqual(path.stops, []);
    assert.equal(path.at(0), null);
    assert.equal(path.at(100), null);
  }
});

test('a gain or loop change starts a new stop even on the same key', () => {
  const points = ['one', 'two', 'three', 'four'].map((id, y) => ({id, y}));
  const {stops, at} = scorePath(points, [
    {id: 'one', key: 'pines', gain: 0.5},
    {id: 'two', key: 'pines', gain: 0.25},
    {id: 'three', key: 'pines', gain: 0.25, loop: false},
    {id: 'four', key: 'pines', gain: 0.25, loop: false}
  ]);
  assert.deepEqual(stops, [
    {id: 'one', startMs: 0, key: 'pines', gain: 0.5, loop: true},
    {id: 'two', startMs: 1, key: 'pines', gain: 0.25, loop: true},
    {id: 'three', startMs: 2, key: 'pines', gain: 0.25, loop: false}
  ]);
  assert.strictEqual(at(3), stops[2]);
});

test('the snapshot keeps explicit initial silence and treats object-property names as IDs', () => {
  const points = [{id: '__proto__', y: -0.5}, {id: 'constructor', y: 5_000_000_000.25}];
  const cues = [{id: 'constructor', key: 'mist', gain: 1}, {id: '__proto__', key: null, gain: 0}];
  const {stops, at} = scorePath(points, cues);
  points[0].y = 99;
  cues[0].key = null;
  assert.equal(at(-1), null);
  assert.deepEqual(at(-0.5), {id: '__proto__', startMs: -0.5, key: null, gain: 0, loop: true});
  assert.equal(at(5_000_000_000).key, null);
  assert.equal(at(5_000_000_000.25).key, 'mist');
  assert.throws(() => { stops[0].startMs = 42; }, TypeError);
  assert.throws(() => stops.pop(), TypeError);
});

test('reject duplicate IDs and invalid ordering even if nothing matches', () => {
  const first = {id: 'a', y: 1};
  for (const second of [{id: 'a', y: 2}, {id: 'b', y: 1}, {id: 'b', y: 0}]) {
    assert.throws(() => scorePath([first, second], []), RangeError);
  }
  const cue = {id: 'a', key: 'cloud', gain: 0.5};
  assert.throws(() => scorePath([], [cue, {...cue, gain: 0}]), RangeError);
});

test('reject malformed data and non-finite queries without coercion', () => {
  assert.throws(() => scorePath(null, []), TypeError);
  assert.throws(() => scorePath([], {}), TypeError);
  const empty = scorePath([], []);
  const cue = {id: 'a', key: 'cloud', gain: 0.5};
  for (const invalid of [null, [], undefined, {}, 'a']) {
    assert.throws(() => scorePath([invalid], []), TypeError);
    assert.throws(() => scorePath([], [invalid]), TypeError);
  }
  for (const id of [null, '', '  ', 1]) {
    assert.throws(() => scorePath([{id, y: 0}], []), TypeError);
    assert.throws(() => scorePath([], [{...cue, id}]), TypeError);
  }
  for (const value of [NaN, Infinity, -Infinity, '0', null, undefined]) {
    assert.throws(() => scorePath([{id: 'a', y: value}], []), TypeError);
    assert.throws(() => scorePath([], [{...cue, gain: value}]), TypeError);
    assert.throws(() => empty.at(value), TypeError);
  }
  for (const key of [undefined, 5, '', ' ']) {
    assert.throws(() => scorePath([], [{...cue, key}]), TypeError);
  }
  for (const loop of [null, 0, 'false']) {
    assert.throws(() => scorePath([], [{...cue, loop}]), TypeError);
  }
  assert.throws(() => scorePath([], [{...cue, gain: -0.1}]), RangeError);
});

test('inspect an 80-minute edition: one 18-second accent leaves 222 seconds uncovered', () => {
  // 85 ordinary 53 s sections, one 240 s section and a 55 s closing section.
  const points = Array.from({length: 87}, (_, i) => ({
    id: `part-${i}`, y: i * 53_000 + (i > 43 ? 187_000 : 0)
  }));
  const cues = points.map(({id}, i) => ({
    id, key: i === 43 ? 'accent' : (i % 2 ? 'haze' : 'drift'), gain: 0.4, loop: i !== 43
  }));
  const {stops} = scorePath(points, cues);
  const durations = Object.freeze({accent: 18_000, haze: 53_000, drift: 26_500});
  const rows = inspectScore(stops, 4_800_000, durations);
  assert.equal(rows.length, 87);
  assert.deepEqual(rows.filter(row => row.restMs > 0), [{
    id: 'part-43', key: 'accent', startMs: 2_279_000, endMs: 2_519_000,
    restMs: 222_000, restarts: 0
  }]);
  assert.deepEqual(rows[86], {
    id: 'part-86', key: 'drift', startMs: 4_745_000, endMs: 4_800_000, restMs: 0, restarts: 2
  });
  assert.equal(rows.reduce((sum, row) => sum + row.restarts, 0), 45);
});

test('inspect a short edition after missing and merged chapters, with no synthetic prefix', () => {
  const {stops} = scorePath([
    {id: 'a', y: 500}, {id: 'c', y: 2500}, {id: 'out', y: 6500}
  ], [
    {id: 'a', key: 'pond', gain: 0.5},
    {id: 'b', key: 'omitted', gain: 0.5},
    {id: 'c', key: 'pond', gain: 0.5},
    {id: 'out', key: null, gain: 0}
  ]);
  assert.deepEqual(inspectScore(stops, 8000, {pond: 2000}), [
    {id: 'a', key: 'pond', startMs: 500, endMs: 6500, restMs: 0, restarts: 2},
    {id: 'out', key: null, startMs: 6500, endMs: 8000, restMs: 1500, restarts: 0}
  ]);
  assert.deepEqual(inspectScore([], 8000, {}), []);
});

test('inspect clipped, exact and short one-shots separately from explicit silence', () => {
  const stops = [
    {id: 'clip', key: 'drop', startMs: 0, loop: false},
    {id: 'exact', key: 'drop', startMs: 5, loop: false},
    {id: 'tail', key: 'drop', startMs: 15, loop: false},
    {id: 'blank', key: null, startMs: 30.25, loop: false}
  ];
  assert.deepEqual(inspectScore(stops, 32, {drop: 10}), [
    {id: 'clip', key: 'drop', startMs: 0, endMs: 5, restMs: 0, restarts: 0},
    {id: 'exact', key: 'drop', startMs: 5, endMs: 15, restMs: 0, restarts: 0},
    {id: 'tail', key: 'drop', startMs: 15, endMs: 30.25, restMs: 5.25, restarts: 0},
    {id: 'blank', key: null, startMs: 30.25, endMs: 32, restMs: 1.75, restarts: 0}
  ]);
});

test('inspect excludes exact restarts but detects a single representable step past the end', () => {
  const stop = {id: 'tiny', key: 'tick', startMs: 4_000_000, loop: true};
  const boundary = stop.startMs + 2 * 0.1;
  const ulp = 2 ** -31; // spacing of double timestamps at 4,000,000 ms
  assert.ok(boundary - stop.startMs > 0.2); // naive ceil(span / duration) overcounts
  for (const [offset, expected] of [[-ulp, 1], [0, 1], [ulp, 2]]) {
    const end = boundary + offset;
    const [loop] = inspectScore([stop], end, {tick: 0.1});
    assert.equal(loop.restarts, expected);
    assert.equal(loop.restMs, 0);
    const [once] = inspectScore([{...stop, loop: false}], end, {tick: 0.2});
    assert.equal(once.restMs, Math.max(0, offset));
  }
  const [many] = inspectScore([{...stop, startMs: 0}], 2 ** 32, {tick: 0.125});
  assert.equal(many.restarts, 2 ** 35 - 1);
});

test('inspect rejects invalid lengths, unordered or out-of-range starts and malformed stops', () => {
  const stop = {id: 's', key: null, startMs: 5};
  assert.throws(() => inspectScore(null, 10, {}), TypeError);
  assert.throws(() => inspectScore([], -1, {}), RangeError);
  for (const value of [NaN, Infinity, -Infinity, '5', null, undefined]) {
    assert.throws(() => inspectScore([], value, {}), TypeError);
    assert.throws(() => inspectScore([{...stop, startMs: value}], 10, {}), TypeError);
  }
  for (const startMs of [-1, 10, 11]) {
    assert.throws(() => inspectScore([{...stop, startMs}], 10, {}), RangeError);
  }
  for (const startMs of [4, 5]) {
    assert.throws(() => inspectScore([stop, {...stop, id: 't', startMs}], 10, {}), RangeError);
  }
  for (const invalid of [null, [], {...stop, id: ''}, {...stop, key: 1}, {...stop, loop: 0}]) {
    assert.throws(() => inspectScore([invalid], 10, {}), TypeError);
  }
});

test('inspect requires own, positive finite track durations and representable counts', () => {
  const stops = [{id: 'a', key: 'constructor', startMs: 0}];
  for (const invalid of [null, [], new Map(), '10']) {
    assert.throws(() => inspectScore(stops, 10, invalid), TypeError);
  }
  assert.throws(() => inspectScore(stops, 10, {}), RangeError);
  for (const value of [NaN, Infinity, '2', null, undefined]) {
    assert.throws(() => inspectScore(stops, 10, {constructor: value}), TypeError);
  }
  for (const value of [0, -1, Number.MIN_VALUE]) {
    assert.throws(() => inspectScore(stops, 10, {constructor: value}), RangeError);
  }
  assert.equal(inspectScore(stops, 10, {constructor: 2})[0].restarts, 4);
});
