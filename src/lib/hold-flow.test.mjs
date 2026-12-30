import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadingCut} from './cut-list.mjs';
import {carryReading} from './hold-flow.mjs';

function stop(y, fields = {}) {
  return {y, holdMs: 2400, travelMs: 500, prose: true, action: null, ...fields};
}

function last(y, fields = {}) {
  return stop(y, {...fields, travelMs: 0});
}

function assertTiming(stops, result) {
  const before = createReadingCut(stops);
  const after = createReadingCut(result);
  assert.equal(after.durationMs, before.durationMs);
  assert.equal(result.length, stops.length);
  for (const [i, original] of stops.entries()) {
    const current = result[i];
    assert.equal(current.y, original.y);
    assert.equal(current.holdMs + current.travelMs, original.holdMs + original.travelMs);
    const arrival = before.timeAt(original.y);
    assert.equal(after.timeAt(original.y), arrival);
    assert.equal(after.at(arrival).y, original.y);
  }
}

test('consecutive prose legs spend only their own surplus and keep every arrival', () => {
  const stops = Object.freeze([
    stop(-50, {action: '', label: 'intro'}),
    stop(150, {action: undefined, flow: false}),
    last(190)
  ].map(Object.freeze));
  const result = carryReading(stops);
  assert.deepEqual(result, [
    {...stops[0], holdMs: 1000, travelMs: 1900, flow: true},
    {...stops[1], holdMs: 1900, travelMs: 1000, flow: true},
    stops[2]
  ]);
  for (const [i, original] of stops.entries()) assert.notEqual(result[i], original);
  assertTiming(stops, result);
  const cut = createReadingCut(result);
  assert.equal(cut.at(999).holding, true);
  assert.equal(cut.at(1000).holding, false);
  assert.ok(cut.at(1400).y > stops[0].y);
  assert.deepEqual(carryReading(result), result);
});

test('two adjacent director-paced legs keep their original long holds and travel times', () => {
  const stops = Object.freeze([
    stop(0, {flow: true, holdMs: 2750.25}),
    stop(120, {flow: true, travelMs: 625.5}),
    last(260)
  ].map(Object.freeze));
  const result = carryReading(stops);
  assert.deepEqual(result, stops);
  assert.deepEqual(carryReading(result), stops);
});

test('a single flow flag reserves only the current outgoing leg', () => {
  const stops = [stop(0, {flow: false}), stop(100, {flow: true}), stop(200), last(300)];
  const result = carryReading(stops);
  assert.deepEqual(result, [
    {...stops[0], holdMs: 1000, travelMs: 1900, flow: true},
    stops[1],
    {...stops[2], holdMs: 1000, travelMs: 1900, flow: true},
    stops[3]
  ]);
  assertTiming(stops, result);
  assert.deepEqual(carryReading(result), result);
});

test('a string action still protects both sides with or without an outgoing flow flag', () => {
  for (const flow of [false, true]) {
    const stops = [stop(0), stop(100, {action: 'turn-page', flow}), last(200)];
    const result = carryReading(stops);
    assert.deepEqual(result, stops);
    assert.deepEqual(carryReading(result), stops);
  }
});

test('page boundaries and over-height moves stay protected on replay', () => {
  const options = {viewportHeight: 568};
  for (const key of ['page', 'pageId']) {
    const stops = [
      stop(0, {[key]: 1}),
      stop(100, {[key]: 2}),
      stop(668.125, {[key]: 2}),
      last(768.125, {[key]: 2})
    ];
    const result = carryReading(stops, options);
    assert.deepEqual(result, [
      stops[0], stops[1], {...stops[2], holdMs: 1000, travelMs: 1900, flow: true}, stops[3]
    ]);
    assertTiming(stops, result);
    assert.deepEqual(carryReading(result, options), result);
  }
});

test('a fractional speed-limited transfer is exact on replay even with a looser later limit', () => {
  const stops = [stop(0, {holdMs: 2400.25, travelMs: 500.125}), last(47.125)];
  const options = {minHoldMs: 1200.1, minPxPerSec: 37};
  const first = carryReading(stops, options);
  assert.equal(first[0].flow, true);
  assert.equal(first[0].travelMs, 47125 / 37);
  assert.ok(first[0].holdMs > options.minHoldMs);
  assertTiming(stops, first);
  let replay = first;
  for (let i = 0; i < 20; i += 1) {
    replay = carryReading(replay, options);
    assert.deepEqual(replay, first);
  }
  assert.deepEqual(carryReading(replay, {minPxPerSec: 10}), first);
});

test('replaying a reserved prefix cannot change a later timestamp precision decision', () => {
  const stops = [stop(0, {holdMs: 2 ** 53, travelMs: 1000}), stop(200), last(400)];
  const options = {minHoldMs: 1};
  const result = carryReading(stops, options);
  assert.equal(result[0].flow, true);
  // At this arrival adding a 1 ms hold would not advance the clock.
  assert.deepEqual(result[1], stops[1]);
  assertTiming(stops, result);
  assert.deepEqual(carryReading(result, options), result);
});

test('short holds, exact ties and already slow legs are unchanged', () => {
  const options = {minHoldMs: 1200, minPxPerSec: 80};
  for (const from of [
    stop(0, {holdMs: 1199, travelMs: 200}),
    stop(0, {holdMs: 1200, travelMs: 200, flow: false}),
    stop(0, {travelMs: 500}),
    stop(0, {travelMs: 501, flow: true})
  ]) {
    const stops = [from, last(40)];
    assert.deepEqual(carryReading(stops, options), stops);
  }
});

test('one millisecond above the hold floor and fractional room under the speed limit', () => {
  const options = {minHoldMs: 1200, minPxPerSec: 80};
  const from = stop(0, {holdMs: 1201, travelMs: 300});
  assert.deepEqual(carryReading([from, last(40)], options)[0],
    {...from, holdMs: 1200, travelMs: 301, flow: true});

  const stops = [stop(0, {travelMs: 499.75}), last(40)];
  const result = carryReading(stops, options);
  assert.deepEqual(result[0], {...stops[0], holdMs: 2399.75, travelMs: 500, flow: true});
  assert.equal((result[1].y - result[0].y) * 1000 / result[0].travelMs, options.minPxPerSec);
  assertTiming(stops, result);
});

test('non-prose, actions and protected markers block both sides, never skipping a stop', () => {
  for (const marker of [
    {prose: undefined}, {prose: 1}, {prose: false},
    {action: 'chapter'}, {action: {type: 'live'}}, {action: 0},
    {protected: true}, {realTime: true}, {realtime: true}, {stage: true}
  ]) {
    const stops = [stop(0), stop(100, marker), last(200)];
    assert.deepEqual(carryReading(stops), stops);
  }
});

test('mixed chapters, a production cue and a live action leave only two eligible legs', () => {
  const stops = [
    stop(0, {chapter: 'a'}),
    stop(100, {chapter: 'a'}),
    stop(200, {chapter: 'b'}),
    stop(300, {chapter: 'b'}),
    stop(400, {chapter: 'b', holdMs: 300, flow: true}),
    stop(500, {chapter: 'b', action: 'live'}),
    stop(600, {chapter: 'b'}),
    last(700, {chapter: 'b'})
  ];
  const result = carryReading(stops, {isProtected: (point, i) => i === 3 && point.y === 300});
  assertTiming(stops, result);
  const before = createReadingCut(stops);
  const after = createReadingCut(result);
  for (const [i, original] of stops.entries()) {
    if (i === 0 || i === 6) {
      assert.deepEqual(result[i], {...original, holdMs: 1000, travelMs: 1900, flow: true});
    } else {
      assert.deepEqual(result[i], original);
      const mid = before.timeAt(original.y) + original.holdMs + original.travelMs / 2;
      assert.deepEqual(after.at(mid), before.at(mid));
    }
  }
});

test('a pre-existing zero-hold flow join cannot change a stage or cross-chapter curve', () => {
  const from = stop(0, {chapterId: 1});
  const join = stop(100, {chapterId: 1, holdMs: 0, flow: true});
  for (const to of [last(200, {chapterId: 1, stage: true}), last(200, {chapterId: 2})]) {
    const stops = [from, join, to];
    assert.deepEqual(carryReading(stops), stops);
  }
  const stops = [from, join, last(200, {chapterId: 1})];
  const result = carryReading(stops);
  assert.equal(result[0].flow, true);
  assert.deepEqual(result[1], join);
  assertTiming(stops, result);
});

test('finite coordinates with an overflowing span still obey the speed floor', () => {
  const max = Number.MAX_VALUE;
  const stops = [stop(-max, {holdMs: 4000, travelMs: 1000}), last(max)];
  const result = carryReading(stops, {minPxPerSec: max});
  assert.deepEqual(result[0], {...stops[0], holdMs: 3000, travelMs: 2000, flow: true});
  assertTiming(stops, result);
});

test('skip a transfer if timestamp rounding would erase the hold or move the next cue', () => {
  const stops = [stop(0, {holdMs: 0, travelMs: 2 ** 53}), stop(100, {travelMs: 502}), last(300)];
  for (const minHoldMs of [1, 1001]) {
    assert.deepEqual(carryReading(stops, {minHoldMs}), stops);
  }
});

test('320x568 and 1280x720 allow up to one visible height, with no cap by default', () => {
  for (const [distance, phone, desktop] of [
    [568, true, true],
    [640, false, true],
    [720, false, true],
    [720.25, false, false]
  ]) {
    const stops = [stop(0), last(distance)];
    const moved = [{...stops[0], holdMs: 1000, travelMs: 1900, flow: true}, stops[1]];
    assert.deepEqual(carryReading(stops, {viewportHeight: 568}), phone ? moved : stops);
    assert.deepEqual(carryReading(stops, {viewportHeight: 720}), desktop ? moved : stops);
    assert.deepEqual(carryReading(stops), moved);
    assert.deepEqual(carryReading(stops, {viewportHeight: undefined}), moved);
  }
});

test('an over-height move is also protected from a preceding zero-hold flow join', () => {
  const stops = [stop(0), stop(100, {holdMs: 0, flow: true}), last(740)];
  assert.deepEqual(carryReading(stops, {viewportHeight: 568}), stops);
  assert.equal(carryReading(stops, {viewportHeight: 720})[0].flow, true);
});

test('100 sections retain stationary reading time, exact arrivals and both sides of actions', () => {
  const stops = [];
  let y = 0;
  for (let i = 0; i < 100; i += 1) {
    const action = i % 25 === 12 ? Object.freeze({cue: i}) : null;
    stops.push(Object.freeze(stop(y, {holdMs: 2400.25, travelMs: 500.125, action})));
    y += i % 10 === 9 ? 640 : 160;
  }
  stops.push(Object.freeze(last(y, {holdMs: 0})));
  Object.freeze(stops);

  const before = createReadingCut(stops);
  // The original sums are exact eighths of a millisecond; the retained
  // decimal hold is not binary-exact and must not accumulate timing drift.
  const minHoldMs = 1200.1;
  for (const viewportHeight of [568, 720]) {
    const options = {viewportHeight, minHoldMs};
    const result = carryReading(stops, options);
    const after = createReadingCut(result);
    assertTiming(stops, result);
    assert.equal(after.durationMs, 290037.5);
    assert.deepEqual(carryReading(result, options), result);

    for (let i = 0; i < 100; i += 1) {
      const original = stops[i];
      const arrival = before.timeAt(original.y);
      const reading = after.at(arrival + minHoldMs - 0.01);
      assert.equal(reading.holding, true);
      assert.equal(reading.y, original.y);

      const tooFar = viewportHeight === 568 && i % 10 === 9;
      if (tooFar || original.action || stops[i + 1].action) {
        assert.deepEqual(result[i], original);
        assert.equal(result[i].action, original.action);
        const mid = arrival + original.holdMs + original.travelMs / 2;
        assert.deepEqual(after.at(mid), before.at(mid));
      } else {
        assert.equal(result[i].flow, true);
        assert.equal(result[i].holdMs, minHoldMs);
        assert.equal(after.at(arrival + minHoldMs).holding, false);
      }
    }
  }
});

test('viewport height must be a positive finite number when supplied', () => {
  const stops = [stop(0), last(100)];
  for (const viewportHeight of [null, '568', NaN, Infinity]) {
    assert.throws(() => carryReading(stops, {viewportHeight}), TypeError);
  }
  for (const viewportHeight of [0, -1]) {
    assert.throws(() => carryReading(stops, {viewportHeight}), RangeError);
  }
});

test('reject invalid cut data and invalid options', () => {
  const stops = [stop(0), last(100)];
  assert.throws(() => carryReading(null), TypeError);
  assert.throws(() => carryReading([last(0)]), RangeError);
  assert.throws(() => carryReading([stop(0), last(0)]), RangeError);
  assert.throws(() => carryReading([stop(0), stop(100)]), RangeError);
  assert.throws(() => carryReading([stop(0, {holdMs: NaN}), last(100)]), TypeError);
  for (const options of [null, [], {minHoldMs: '1000'}, {minPxPerSec: Infinity}, {isProtected: 1}]) {
    assert.throws(() => carryReading(stops, options), TypeError);
  }
  for (const options of [{minHoldMs: 0}, {minPxPerSec: 0}, {minPxPerSec: -1}]) {
    assert.throws(() => carryReading(stops, options), RangeError);
  }
});
