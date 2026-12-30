import assert from 'node:assert/strict';
import test from 'node:test';
import { pendingReels, reelQueue } from './reel-queue.mjs';

// Each inner array gives the run lengths of one contiguous chunk.
function makeChunks(groups, frame = 0) {
  return groups.map(group => {
    const start = frame;
    const runs = group.map(repeat => {
      const run = { frame, repeat };
      frame += repeat;
      return run;
    });
    return { start, end: frame, runs };
  });
}

function freezeChunks(chunks) {
  for (const chunk of chunks) {
    chunk.runs.forEach(Object.freeze);
    Object.freeze(chunk.runs);
    Object.freeze(chunk);
  }
  return Object.freeze(chunks);
}

test('schedules longest first but returns each queue in source order', () => {
  const chunks = freezeChunks(makeChunks([[2], [1, 2, 1], [3, 1], [5], [4]], 8));

  // LPT order: 1, 2, 3, 4, 0. After chunk 3 the loads are 3.048 and 3.108.
  const expected = [[1, 4], [0, 2, 3]];
  const queues = reelQueue(chunks, 2);
  assert.deepEqual(queues, expected);
  queues[0].pop();
  assert.deepEqual(reelQueue(chunks, 2), expected);
});

test('uses the frame surcharge and never creates surplus workers', () => {
  // Costs: 2.020, 2.024, 2.032. One extra frame crosses the two-run cost.
  const chunks = makeChunks([[85], [1, 1], [86]]);
  assert.deepEqual(reelQueue(chunks, Number.MAX_SAFE_INTEGER), [[2], [1], [0]]);
  assert.deepEqual(reelQueue(chunks, 1), [[0, 1, 2]]);
  assert.deepEqual(reelQueue([], 4), []);
});

test('breaks equal job weights by chunk index and equal loads by worker ID', () => {
  const chunks = makeChunks(Array.from({ length: 10 }, () => [2]));
  assert.deepEqual(reelQueue(chunks, 4), [[0, 4, 8], [1, 5, 9], [2, 6], [3, 7]]);

  // A 250-frame difference offsets exactly three runs.
  const tied = makeChunks([[254], [1, 1, 1, 1], [2]]);
  assert.deepEqual(reelQueue(tied, 2), [[0, 2], [1]]);
});

test('recognizes equal accumulated loads from different job combinations', () => {
  // Worker 0: 2.180. Worker 1: 1.168 + 1.012. Worker 0 gets the last job.
  const chunks = makeChunks([[8, 7], [14], [1], [1]]);
  assert.deepEqual(reelQueue(chunks, 2), [[0, 3], [1, 2]]);
});

test('handles huge runs without expanding frames or losing a 1/250 difference', () => {
  const span = 4_000_000_000_000_003;
  const chunks = makeChunks([[span], [span - 84, 1], [1]]);
  assert.deepEqual(reelQueue(chunks, 2), [[1], [0, 2]]);
  assert.deepEqual(reelQueue(makeChunks([[Number.MAX_SAFE_INTEGER]]), 2), [[0]]);
});

test('rejects invalid worker counts even with no jobs', () => {
  for (const workers of [0, -1, 1.5, NaN, Infinity, 2 ** 53, '2', null, undefined]) {
    assert.throws(() => reelQueue([], workers), RangeError);
  }
});

test('rejects missing, sparse or malformed chunks and runs', () => {
  for (const chunks of [null, {}, 'chunks', new Array(1), [null], [[]]]) {
    assert.throws(() => reelQueue(chunks, 1), TypeError);
  }
  for (const runs of [undefined, null, {}, new Array(1), [null], [[]]]) {
    assert.throws(() => reelQueue([{ start: 0, end: 1, runs }], 1), TypeError);
  }
});

test('requires nonempty, safe, nonnegative half-open bounds', () => {
  const bounds = [
    [-1, 1], [1, 1], [2, 1], [0.5, 1.5], [0, 1.5], ['0', 1], [0, NaN],
    [Number.MAX_SAFE_INTEGER, 2 ** 53],
  ];
  for (const [start, end] of bounds) {
    const runs = [{ frame: start, repeat: end - start }];
    assert.throws(() => reelQueue([{ start, end, runs }], 1), RangeError);
  }
});

test('rejects gaps, overlaps and reversed chunks rather than sorting them', () => {
  const first = makeChunks([[2]], 2);
  for (const start of [5, 3, 0]) {
    const chunks = [...first, ...makeChunks([[2]], start)];
    assert.throws(() => reelQueue(chunks, 2), RangeError);
  }
});

test('runs must cover exactly the chunk in order with positive integer repeats', () => {
  const invalid = [
    [], [{}], [{ frame: 7 }], [{ frame: '7', repeat: 3 }],
    [{ frame: 7, repeat: 2 }], [{ frame: 7, repeat: 4 }],
    [{ frame: 8, repeat: 3 }],
    [{ frame: 7, repeat: 1 }, { frame: 9, repeat: 2 }],
    [{ frame: 7, repeat: 2 }, { frame: 8, repeat: 1 }],
    [{ frame: 7, repeat: 0 }, { frame: 7, repeat: 3 }],
    [{ frame: 7, repeat: -1 }, { frame: 6, repeat: 4 }],
    [{ frame: 7, repeat: 1.5 }, { frame: 8.5, repeat: 1.5 }],
    [{ frame: 7, repeat: '3' }],
  ];
  for (const runs of invalid) {
    assert.throws(() => reelQueue([{ start: 7, end: 10, runs }], 1), RangeError);
  }
});

test('handles a fresh chapter, a fully verified chapter and an empty chapter', () => {
  const chunks = makeChunks([[120], [30, 40, 50], [60, 60]], 72_000);
  assert.deepEqual(pendingReels(chunks, [], 2), reelQueue(chunks, 2));
  assert.deepEqual(pendingReels(chunks, [2, 0, 2, 1], 2), []);
  assert.deepEqual(pendingReels([], [], 4), []);
});

test('rebalances missing scenes without changing the absolute timeline or probe results', () => {
  const chunks = freezeChunks(makeChunks([
    [480], [2], [120, 120], [1, 2, 1], [3, 1], [240], [5], [4], [360],
  ], 86_400));
  const completed = Object.freeze([8, 2, 0, 5, 2, 8]);

  // Pending LPT order: 3, 4, 6, 7, 1. Completed scenes contribute no load.
  assert.deepEqual(pendingReels(chunks, completed, 2), [[3, 7], [1, 4, 6]]);
  assert.deepEqual(pendingReels(chunks, completed, 1), [[1, 3, 4, 6, 7]]);
});

test('retries scattered failures in a 54-chunk chapter deterministically', () => {
  const chunks = makeChunks(Array.from({ length: 54 }, () => [12, 36, 48]), 144_000);
  const missing = [0, 2, 10, 19, 31, 42, 53];
  const verified = chunks.map((_, i) => i).filter(i => !missing.includes(i));
  const expected = [[0, 19, 53], [2, 31], [10, 42]];
  assert.deepEqual(pendingReels(chunks, verified, 3), expected);
  assert.deepEqual(pendingReels(chunks, [...verified, 1, 52].reverse(), 3), expected);

  // Only the final scene still failed verification after the first retry.
  const retried = [...verified, ...missing.slice(0, -1)];
  assert.deepEqual(pendingReels(chunks, retried, 8), [[53]]);
  assert.deepEqual(pendingReels(chunks, [...retried, 53], 8), []);
});

test('skips a huge held frame and ranks remaining scenes by their actual costs', () => {
  const chunks = makeChunks([[12], [85], [4_000_000_000_000_000], [1, 1], [86]], 12_000);
  // Three jobs with weights 2.020, 2.024 and 2.032 remain for eight workers.
  assert.deepEqual(pendingReels(chunks, [2, 0], 8), [[4], [3], [1]]);
});

test('rejects malformed completion lists and invalid original indices', () => {
  const chunks = makeChunks([[10], [15]], 300);
  for (const completed of [undefined, null, '0', {}, new Set([0])]) {
    assert.throws(() => pendingReels(chunks, completed, 2), TypeError);
  }
  for (const index of [-1, 2, 300, 1.5, NaN, Infinity, 2 ** 53, '1', null, false, undefined]) {
    assert.throws(() => pendingReels(chunks, [0, 1, index], 2), RangeError);
  }
  assert.throws(() => pendingReels(chunks, new Array(1), 2), RangeError);
  assert.throws(() => pendingReels([], [0], 2), RangeError);
});

test('validates workers and the entire chapter even when chunks are marked complete', () => {
  const chunks = makeChunks([[5], [2]], 100);
  assert.throws(() => pendingReels(chunks, [1, 0], 0), RangeError);
  assert.throws(() => pendingReels(null, [], 1), TypeError);
  assert.throws(() => pendingReels(new Array(1), [0], 1), TypeError);

  const gap = [...makeChunks([[5]], 100), ...makeChunks([[2]], 106)];
  assert.throws(() => pendingReels(gap, [1], 1), RangeError);
  chunks[0].runs[0].frame = 0;
  assert.throws(() => pendingReels(chunks, [0, 1], 1), RangeError);
});
