import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holdReview } from './hold-review.mjs';

test('defaults to 30 fps when no rate is supplied', () => {
  assert.deepEqual(holdReview([
    { kind: 'hold', startMs: 1000 / 30, endMs: 99 },
  ], [{ id: 'default', start: 0, end: 3 }]), [
    { id: 'default', start: 1, end: 3, pick: 2 },
  ]);
});

test('empty input and non-hold observations produce no invented reasons', () => {
  assert.deepEqual(holdReview([], [], 2), []);
  assert.deepEqual(holdReview([
    { kind: 'motion', startMs: 0, endMs: 5000 },
    { kind: 'note', startMs: 0, endMs: 5000 },
  ], [{ id: 'only', start: 0, end: 10 }], 2), []);
  const result = holdReview([
    { kind: 'hold', startMs: 0, endMs: 500 },
    { kind: 'motion', startMs: 500, endMs: 1000 },
  ], [{ id: 'a', start: 0, end: 2 }], 2);
  assert.deepEqual(result, [{ id: 'a', start: 0, end: 1, pick: 0 }]);
  assert.deepEqual(Object.keys(result[0]).sort(), ['end', 'id', 'pick', 'start']);
});

test('floating boundaries use global sample ownership and do not pull a forward frame backward', () => {
  const chapters = [{ id: 'all', start: 0, end: 6 }];
  assert.deepEqual(holdReview([
    { kind: 'hold', startMs: 499.999, endMs: 1000 },
    { kind: 'hold', startMs: 500.001, endMs: 1000.001 },
  ], chapters, 2), [
    { id: 'all', start: 1, end: 3, pick: 2 },
  ]);
  // Frame 1 is at 500 ms and is before this observation, so frame 2 starts it.
  assert.deepEqual(holdReview([
    { kind: 'hold', startMs: 500.001, endMs: 1000.001 },
  ], chapters, 2), [
    { id: 'all', start: 2, end: 3, pick: 2 },
  ]);
  // An exact end is exclusive; a barely later end owns that frame.
  assert.deepEqual(holdReview([
    { kind: 'hold', startMs: 0, endMs: 1000 },
  ], chapters, 2), [{ id: 'all', start: 0, end: 2, pick: 1 }]);
  assert.deepEqual(holdReview([
    { kind: 'hold', startMs: 0, endMs: 1000.001 },
  ], chapters, 2), [{ id: 'all', start: 0, end: 3, pick: 1 }]);
});

test('overlapping and touching actual frame ranges merge, but a real unowned frame remains a gap', () => {
  const chapters = [{ id: 'film', start: 0, end: 8 }];
  const result = holdReview([
    { kind: 'hold', startMs: 750, endMs: 1250 }, // frame 2
    { kind: 'hold', startMs: 0, endMs: 750 }, // frames 0 and 1
    { kind: 'hold', startMs: 400, endMs: 600 }, // overlaps frame 1
    { kind: 'hold', startMs: 1500.001, endMs: 2500.001 }, // frames 4 and 5, frame 3 is empty
    { kind: 'hold', startMs: 9999, endMs: 10000 },
  ], chapters, 2);
  assert.deepEqual(result, [
    { id: 'film', start: 0, end: 3, pick: 1 },
    { id: 'film', start: 4, end: 6, pick: 5 },
  ]);
});

test('short intervals disappear when they own no sample, while one-frame intervals are retained', () => {
  const chapters = [{ id: 'short', start: 10, end: 14 }];
  const result = holdReview([
    { kind: 'hold', startMs: 500.001, endMs: 999.999 }, // no global sample at 1000 ms
    { kind: 'hold', startMs: 1000.001, endMs: 1000.002 }, // no sample
    { kind: 'hold', startMs: 5000, endMs: 5000.001 }, // frame 10 only
    { kind: 'hold', startMs: 6000, endMs: 6000.001 }, // frame 12 only
  ], chapters, 2);
  assert.deepEqual(result, [
    { id: 'short', start: 10, end: 11, pick: 10 },
    { id: 'short', start: 12, end: 13, pick: 12 },
  ]);
});

test('ranges split at half-open chapter boundaries and the boundary frame goes forward', () => {
  const chapters = [
    { id: 'second', start: 4, end: 7 },
    { id: 'first', start: 0, end: 4 },
    { id: 'third', start: 7, end: 9 },
  ];
  const result = holdReview([
    { kind: 'hold', startMs: 500, endMs: 4000 }, // [1, 8) at 2 fps
  ], chapters, 2);
  assert.deepEqual(result, [
    { id: 'first', start: 1, end: 4, pick: 2 },
    { id: 'second', start: 4, end: 7, pick: 5 },
    { id: 'third', start: 7, end: 8, pick: 7 },
  ]);
});

test('out-of-film observations are clipped to the chapter coverage', () => {
  const chapters = [{ id: 'film', start: 10, end: 13 }];
  assert.deepEqual(holdReview([
    { kind: 'hold', startMs: -500, endMs: 6500.001 },
    { kind: 'hold', startMs: 6500.1, endMs: 7000 },
    { kind: 'hold', startMs: 4999.9, endMs: 5000.1 },
  ], chapters, 2), [
    { id: 'film', start: 10, end: 13, pick: 11 },
  ]);
});

test('observation order does not affect time order or merging, and inputs stay unchanged', () => {
  const observations = Object.freeze([
    Object.freeze({ kind: 'hold', startMs: 2500, endMs: 3500 }),
    Object.freeze({ kind: 'hold', startMs: 0, endMs: 1500 }),
    Object.freeze({ kind: 'hold', startMs: 1000, endMs: 3000 }),
  ]);
  const chapters = Object.freeze([
    Object.freeze({ id: 'b', start: 3, end: 6 }),
    Object.freeze({ id: 'a', start: 0, end: 3 }),
  ]);
  const result = holdReview(observations, chapters, 2);
  assert.deepEqual(result, [
    { id: 'a', start: 0, end: 3, pick: 1 },
    { id: 'b', start: 3, end: 6, pick: 4 },
  ]);
  assert.deepEqual(holdReview([...observations].reverse(), [...chapters].reverse(), 2), result);
  assert.deepEqual(observations.map(({ kind, startMs, endMs }) => ({ kind, startMs, endMs })), [
    { kind: 'hold', startMs: 2500, endMs: 3500 },
    { kind: 'hold', startMs: 0, endMs: 1500 },
    { kind: 'hold', startMs: 1000, endMs: 3000 },
  ]);
});

test('one-frame chapters and invalid frame geometry are explicit', () => {
  assert.deepEqual(holdReview([
    { kind: 'hold', startMs: 2500, endMs: 3000.001 },
  ], [{ id: 'one', start: 5, end: 6 }], 2), [
    { id: 'one', start: 5, end: 6, pick: 5 },
  ]);
  assert.throws(() => holdReview([], null), TypeError);
  assert.throws(() => holdReview(null, [], 30), TypeError);
  for (const fps of [0, -1, NaN, Infinity]) {
    assert.throws(() => holdReview([], [], fps), RangeError);
  }
  assert.throws(() => holdReview([], [{ id: 'gap', start: 0, end: 2 }, { id: 'gap2', start: 3, end: 4 }]), RangeError);
  assert.throws(() => holdReview([], [{ id: 'overlap', start: 0, end: 2 }, { id: 'overlap2', start: 1, end: 3 }]), RangeError);
  assert.throws(() => holdReview([{ kind: 'hold', startMs: 3, endMs: 2 }], [], 30), RangeError);
});
