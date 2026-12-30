import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadingCut} from './cut-list.mjs';
import {passageFrames} from './passage-clock.mjs';

test('adjacent passages share first arrival, not departure after a hold', () => {
  const cut = createReadingCut([
    {y: 0, holdMs: 200, travelMs: 800},
    {y: 32, holdMs: 300, travelMs: 800},
    {y: 64, holdMs: 100, travelMs: 0}
  ]);
  const spans = Object.freeze([
    Object.freeze({id: 'entry', startY: 0, endY: 32}),
    Object.freeze({id: 'exit', startY: 32, endY: 64})
  ]);
  // Over eight moving intervals the rounded smoothstep positions are
  // 0, 1, 5, 10, 16, 22, 27, 31, 32. The picks are not time quartiles.
  assert.deepEqual(passageFrames(cut.at, cut.durationMs, spans, 10), [
    {id: 'entry', start: 0, end: 10, picks: [0, 5, 6, 8, 10]},
    {id: 'exit', start: 10, end: 21, picks: [10, 16, 17, 19, 21]}
  ]);
});

test('a half-pixel tie crosses a one-pixel passage on the rendered frame', () => {
  const cut = createReadingCut([
    {y: 10, holdMs: 0, travelMs: 200},
    {y: 11, holdMs: 100, travelMs: 0}
  ]);
  assert.equal(cut.at(100).y, 10.5);
  assert.deepEqual(passageFrames(cut.at, cut.durationMs, [
    {id: 'thin', startY: 10, endY: 11}
  ], 10), [{id: 'thin', start: 0, end: 1, picks: [0, 1, 1, 1, 1]}]);
});

test('a single frame can jump across entire passages, leaving empty intervals', () => {
  const cut = createReadingCut([
    {y: 0, holdMs: 40, travelMs: 5},
    {y: 1000, holdMs: 60, travelMs: 0}
  ]);
  assert.deepEqual(passageFrames(cut.at, cut.durationMs, [
    {id: 'before', startY: -20, endY: -10},
    {id: 'first', startY: 100, endY: 104},
    {id: 'second', startY: 104, endY: 304}
  ]), [
    {id: 'before', start: 0, end: 0, picks: [0, 0, 0, 0, 0]},
    {id: 'first', start: 2, end: 2, picks: [2, 2, 2, 2, 2]},
    {id: 'second', start: 2, end: 2, picks: [2, 2, 2, 2, 2]}
  ]);
});

test('a truncated shot never exposes or samples the frame-count sentinel', () => {
  const spans = [
    {id: 'tail', startY: 0, endY: 100},
    {id: 'outside', startY: 100, endY: 200}
  ];
  const inspect = durationMs => passageFrames(ms => {
    assert.ok(ms >= 0 && ms < durationMs, `invalid probe at ${ms} ms`);
    return {y: ms / 10};
  }, durationMs, spans, 4);
  assert.deepEqual(inspect(1000), [
    {id: 'tail', start: 0, end: 4, picks: [0, 1, 2, 3, null]},
    {id: 'outside', start: 4, end: 4, picks: [null, null, null, null, null]}
  ]);
  assert.deepEqual(inspect(500)[0].picks, [0, 1, null, null, null]);
  // The same boundary is a valid sample if any part of frame 4 is present.
  assert.deepEqual(inspect(1000.001), [
    {id: 'tail', start: 0, end: 4, picks: [0, 1, 2, 3, 4]},
    {id: 'outside', start: 4, end: 5, picks: [4, null, null, null, null]}
  ]);
});

test('exact frame durations, empty spans and a zero-length clip add no phantom samples', () => {
  const spans = [{id: 'brief', startY: 0, endY: 4}];
  for (const fps of [30, 29.97, 60]) {
    const result = passageFrames(ms => {
      assert.equal(ms, 0);
      return {y: 0};
    }, 1000 / fps, spans, fps);
    assert.deepEqual(result, [{id: 'brief', start: 0, end: 1, picks: [0, null, null, null, null]}]);
  }
  const never = () => assert.fail('no frame should be sampled');
  assert.deepEqual(passageFrames(never, 1000, []), []);
  assert.deepEqual(passageFrames(never, 0, spans), [
    {id: 'brief', start: 0, end: 0, picks: [null, null, null, null, null]}
  ]);
});

test('eight transitions in a three-hour mixed reading cut need only logarithmic probes', () => {
  const cut = createReadingCut(Array.from({length: 9}, (_, i) => ({
    y: i * 1000, holdMs: i > 0 && i % 2 === 0 ? 300_000 : 0,
    travelMs: i === 8 ? 0 : 1_200_000, flow: i % 4 !== 3
  })));
  const spans = Array.from({length: 8}, (_, i) => ({
    id: `passage-${i}`, startY: i * 1000 + 10, endY: i * 1000 + 990
  }));
  assert.equal(cut.durationMs, 10_800_000);
  const frames = 324_000;
  const budget = spans.length * 5 * Math.ceil(Math.log2(frames + 1));
  let calls = 0;
  const rows = passageFrames(ms => {
    calls += 1;
    assert.ok(calls <= budget, 'unexpected scan through the film');
    assert.ok(ms >= 0 && ms < cut.durationMs);
    return cut.at(ms);
  }, cut.durationMs, spans);

  // Check the crossing itself and its immediate predecessor independently.
  const pixel = frame => Math.round(cut.at(frame * 1000 / 30).y);
  assert.equal(rows.length, spans.length);
  for (const [i, {id, start, end, picks}] of rows.entries()) {
    assert.equal(id, spans[i].id);
    assert.equal(picks.length, 5);
    assert.equal(start, picks[0]);
    assert.equal(end, picks[4]);
    for (const [j, frame] of picks.entries()) {
      const target = spans[i].startY + j * 245;
      assert.ok(Number.isSafeInteger(frame) && frame > 0 && frame < frames);
      assert.ok(pixel(frame - 1) < target && pixel(frame) >= target);
    }
  }
});

test('reject malformed clocks, invalid pixels, reversed or overlapping spans', () => {
  const at = () => ({y: 0});
  const span = {id: 'part', startY: 10, endY: 20};
  assert.throws(() => passageFrames(null, 1, []), TypeError);
  assert.throws(() => passageFrames(at, 1, null), TypeError);
  assert.throws(() => passageFrames(at, -1, []), RangeError);
  assert.throws(() => passageFrames(at, 1, [], 0), RangeError);
  assert.throws(() => passageFrames(at, Number.MAX_VALUE, []), RangeError);
  for (const bad of [Infinity, NaN, '1', null]) {
    assert.throws(() => passageFrames(at, bad, []), TypeError);
    assert.throws(() => passageFrames(at, 1, [], bad), TypeError);
    assert.throws(() => passageFrames(() => ({y: bad}), 1, [span]), TypeError);
  }
  for (const bad of [null, {...span, id: ''}, {...span, startY: 0.5}, {...span, endY: NaN}]) {
    assert.throws(() => passageFrames(at, 1, [bad]), TypeError);
  }
  for (const bad of [
    [{...span, endY: 10}], [{...span, endY: 5}],
    [span, {id: 'overlap', startY: 19, endY: 30}],
    [span, {id: 'earlier', startY: 1, endY: 5}]
  ]) {
    assert.throws(() => passageFrames(at, 1, bad), RangeError);
  }
});
