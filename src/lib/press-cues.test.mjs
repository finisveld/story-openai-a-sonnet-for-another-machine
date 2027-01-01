import assert from 'node:assert/strict';
import test from 'node:test';
import { chapterFrames, holdFrames, planFrames } from './press-cues.mjs';

test('sparse holds agree with the chapter recorder, including clips and sample ties', () => {
  for (const fps of [11, 30, 30000 / 1001]) {
    const holds = [{start:-50,end:4000/fps}, {start:4000/fps,end:5000/fps},
      {start:5000/fps+1e-11,end:9000/fps}, {start:1000,end:4000}];
    const dense = planFrames(1600, fps, holds, 500)[0].runs;
    assert.deepEqual(holdFrames(1600, fps, holds),
      dense.filter(r=>r.repeat>1).map(r=>({start:r.frame,end:r.frame+r.repeat})));
  }
  assert.deepEqual(holdFrames(10_800_000,60,[{start:10_799_950,end:10_800_000}]),
    [{start:647997,end:648000}]);
  assert.throws(()=>holdFrames(1000,30,[{start:100,end:200},{start:150,end:300}]), RangeError);
});

test('a hold crossing a chunk boundary is sampled again in the new chunk', () => {
  const holds = Object.freeze([Object.freeze({ start: 100, end: 650 })]);
  assert.deepEqual(planFrames(950, 10, holds, 4), [
    { start: 0, end: 4, runs: [{ frame: 0, repeat: 1 }, { frame: 1, repeat: 3 }] },
    { start: 4, end: 8, runs: [{ frame: 4, repeat: 3 }, { frame: 7, repeat: 1 }] },
    { start: 8, end: 10, runs: [{ frame: 8, repeat: 1 }, { frame: 9, repeat: 1 }] },
  ]);
});

test('empty films have no chunks and a partial final frame is retained', () => {
  assert.deepEqual(planFrames(0, 24, [], 1), []);
  assert.deepEqual(planFrames(100.0000000001, 10, [], 1), [
    { start: 0, end: 1, runs: [{ frame: 0, repeat: 1 }] },
    { start: 1, end: 2, runs: [{ frame: 1, repeat: 1 }] },
  ]);
});

test('adjacent holds stay distinct; empty and unsampled ranges do not claim frames', () => {
  const holds = [
    { start: -100, end: 200 },
    { start: 200, end: 400 },
    { start: 400, end: 400 },
    { start: 401, end: 450 },
    { start: 500, end: 1000 },
  ];
  assert.deepEqual(planFrames(800, 10, holds, 10), [
    { start: 0, end: 8, runs: [
      { frame: 0, repeat: 2 },
      { frame: 2, repeat: 2 },
      { frame: 4, repeat: 1 },
      { frame: 5, repeat: 3 },
    ] },
  ]);
});

test('an exact fractional sample time belongs to the hold starting there', () => {
  const holds = [
    { start: 0, end: 1000 / 30 },
    { start: 1000 / 30, end: 4000 / 30 },
  ];
  assert.deepEqual(planFrames(200, 30, holds, 6)[0].runs, [
    { frame: 0, repeat: 1 },
    { frame: 1, repeat: 3 },
    { frame: 4, repeat: 1 },
    { frame: 5, repeat: 1 },
  ]);
});

test('a hold still includes a sample when its later end rounds back to that index', () => {
  // One representable step past sample 9, lost when multiplying by 11.
  const end = 9000 / 11 + 512 * Number.EPSILON;
  assert.equal(end * 11, 9000);
  assert.deepEqual(planFrames(1000, 11, [{ start: 0, end }], 11)[0].runs, [
    { frame: 0, repeat: 10 },
    { frame: 10, repeat: 1 },
  ]);
});

test('tiny offsets at fractional fps are not rounded to the nearest sample', () => {
  const fps = 30000 / 1001;
  const holds = [
    { start: 1000 / fps + 1e-10, end: 4000 / fps + 1e-10 },
    { start: 5000 / fps, end: 8000 / fps },
  ];
  assert.deepEqual(planFrames(300, fps, holds, 10)[0].runs, [
    { frame: 0, repeat: 1 },
    { frame: 1, repeat: 1 },
    { frame: 2, repeat: 3 },
    { frame: 5, repeat: 3 },
    { frame: 8, repeat: 1 },
  ]);
});

test('a long hold can skip more than 32 bits of frame indices', () => {
  const size = 2 ** 32;
  const duration = (size + 5) * 40;
  assert.deepEqual(planFrames(duration, 25, [{ start: 0, end: duration }], size), [
    { start: 0, end: size, runs: [{ frame: 0, repeat: size }] },
    { start: size, end: size + 5, runs: [{ frame: size, repeat: 5 }] },
  ]);
});

test('rejects non-finite arguments, including endpoints outside the film', () => {
  for (const bad of [NaN, Infinity, -Infinity]) {
    assert.throws(() => planFrames(bad, 24, [], 10), RangeError);
    assert.throws(() => planFrames(100, bad, [], 10), RangeError);
    assert.throws(() => planFrames(100, 24, [], bad), RangeError);
    assert.throws(() => planFrames(100, 24, [{ start: bad, end: 200 }], 10), RangeError);
    assert.throws(() => planFrames(100, 24, [{ start: 200, end: bad }], 10), RangeError);
  }
});

test('rejects invalid sizes, unsafe frame counts and malformed holds', () => {
  assert.throws(() => planFrames(-1, 24, [], 10), RangeError);
  assert.throws(() => planFrames(100, 0, [], 10), RangeError);
  assert.throws(() => planFrames(100, -1, [], 10), RangeError);
  for (const bad of [0, -1, 1.5, 2 ** 53]) {
    assert.throws(() => planFrames(100, 24, [], bad), RangeError);
  }
  assert.throws(() => planFrames(2 ** 53, 1000, [], 10), RangeError);
  assert.throws(() => planFrames(Number.MAX_VALUE, 24, [], 10), RangeError);
  assert.throws(() => planFrames(100, 24, null, 10), TypeError);
  assert.throws(() => planFrames(100, 24, [{ start: 2, end: 1 }], 10), RangeError);
  const overlap = [{ start: 0, end: 60 }, { start: 50, end: 80 }];
  assert.throws(() => planFrames(100, 24, overlap, 10), RangeError);
});

test('a hold crossing the 48-frame intro restarts at the chapter and chunk cuts', () => {
  const holds = [{ start: 0, end: 1000 }, { start: 1500, end: 2275 }];
  const args = [3000, 24, holds, 5];
  assert.deepEqual(chapterFrames(...args, 1900, 2000), [
    { start: 46, end: 48, runs: [{ frame: 46, repeat: 2 }] },
  ]);
  assert.deepEqual(chapterFrames(...args, 2000, 2300), [
    { start: 48, end: 53, runs: [{ frame: 48, repeat: 5 }] },
    { start: 53, end: 56, runs: [{ frame: 53, repeat: 2 }, { frame: 55, repeat: 1 }] },
  ]);
});

test('adjacent chapters share the same cut even when the inverse rounds up', () => {
  const cut = 4000 / 30;
  const args = [200, 30, [{ start: 0, end: 200 }], 10];
  assert.deepEqual(chapterFrames(...args, 0, cut), [
    { start: 0, end: 4, runs: [{ frame: 0, repeat: 4 }] },
  ]);
  assert.deepEqual(chapterFrames(...args, cut, 200), [
    { start: 4, end: 6, runs: [{ frame: 4, repeat: 2 }] },
  ]);
});

test('a one-step interval can contain a sample or fall entirely between samples', () => {
  const t = 9000 / 11;
  const step = 512 * Number.EPSILON;
  const args = [1000, 11, [], 5];
  assert.deepEqual(chapterFrames(...args, t, t + step), [
    { start: 9, end: 10, runs: [{ frame: 9, repeat: 1 }] },
  ]);
  assert.deepEqual(chapterFrames(...args, t + step, t + 2 * step), []);
  assert.deepEqual(chapterFrames(...args, t, t), []);
  assert.deepEqual(chapterFrames(...args, 1000, 1000), []);
  assert.deepEqual(chapterFrames(0, 24, [], 1, 0, 0), []);
});

test('film bounds clip chapters and preserve the original final frame count', () => {
  for (const count of [23600, 24250]) {
    const duration = ((count - 0.25) * 1000) / 24;
    const last = ((count - 1) * 1000) / 24;
    assert.deepEqual(chapterFrames(duration, 24, [], 10, last, duration), [
      { start: count - 1, end: count, runs: [{ frame: count - 1, repeat: 1 }] },
    ]);
  }

  // Here the last computed timestamp ties the duration despite the ceil count.
  const duration = 4000 / 30;
  const args = [duration, 30, [], 10];
  const full = planFrames(...args);
  assert.equal(full[0].end, Math.ceil((duration * 30) / 1000));
  assert.deepEqual(chapterFrames(...args, -1, duration + 1), full);
  assert.deepEqual(chapterFrames(...args, duration, duration + 1), []);
});

test('only the final 50 ms of a three-hour film need runs', () => {
  const duration = 3 * 60 * 60 * 1000;
  assert.deepEqual(chapterFrames(duration, 60, [], 2, duration - 50, duration), [
    { start: 647997, end: 647999, runs: [{ frame: 647997, repeat: 1 }, { frame: 647998, repeat: 1 }] },
    { start: 647999, end: 648000, runs: [{ frame: 647999, repeat: 1 }] },
  ]);
});

test('chapter inputs are validated even for empty selections', () => {
  for (const bad of [NaN, Infinity, -Infinity, undefined, '10']) {
    assert.throws(() => chapterFrames(100, 24, [], 10, bad, 50), RangeError);
    assert.throws(() => chapterFrames(100, 24, [], 10, 0, bad), RangeError);
  }
  assert.throws(() => chapterFrames(100, 24, [], 10, 51, 50), RangeError);
  assert.throws(() => chapterFrames(100, 0, [], 10, 0, 0), RangeError);
  assert.throws(() => chapterFrames(100, 24, [], 0, 0, 0), RangeError);
  assert.throws(() => chapterFrames(2 ** 53, 1000, [], 1, 0, 0), RangeError);
  const badHolds = [{ start: 200, end: Infinity }];
  assert.throws(() => chapterFrames(100, 24, badHolds, 10, 0, 0), RangeError);
});

// Deliberately slow oracle for short films: inspect each sample independently.
function referenceChapter(duration, fps, holds, maxFrames, from, to) {
  const total = Math.ceil((duration * fps) / 1000);
  const chunks = [];
  let previousHold;
  for (let frame = 0; frame < total; frame++) {
    const ms = (frame * 1000) / fps;
    if (ms < from || ms >= to) continue;
    let chunk = chunks.at(-1);
    if (!chunk || chunk.end - chunk.start === maxFrames) {
      chunk = { start: frame, end: frame, runs: [] };
      chunks.push(chunk);
      previousHold = undefined;
    }
    const hold = holds.find(({ start, end }) => start <= ms && ms < end);
    if (hold && hold === previousHold) chunk.runs.at(-1).repeat++;
    else chunk.runs.push({ frame, repeat: 1 });
    previousHold = hold;
    chunk.end++;
  }
  return chunks;
}

test('seeded chapter partitions match individual samples and cover the film once', () => {
  let seed = 0x51c0ffee;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }

  const rates = [11, 24, 30, 60, 24000 / 1001, 30000 / 1001];
  for (let trial = 0; trial < 120; trial++) {
    const fps = rates[trial % rates.length];
    const duration = 50 + random() * 3000;
    const total = Math.ceil((duration * fps) / 1000);
    const maxFrames = 1 + Math.floor(random() * 15);
    function boundary() {
      if (random() < 0.25) return random() * duration;
      const frame = Math.floor(random() * total);
      const offset = (Math.floor(random() * 3) - 1) * 1e-10;
      return Math.max(0, Math.min(duration, (frame * 1000) / fps + offset));
    }

    const edges = Array.from({ length: 10 }, boundary).sort((a, b) => a - b);
    const holds = [];
    for (let i = 0; i < edges.length; i += 2) {
      holds.push({ start: edges[i], end: edges[i + 1] });
    }
    const cuts = [0, ...Array.from({ length: 6 }, boundary), duration].sort((a, b) => a - b);
    let cursor = 0;
    for (let i = 1; i < cuts.length; i++) {
      const args = [duration, fps, holds, maxFrames, cuts[i - 1], cuts[i]];
      const chunks = chapterFrames(...args);
      assert.deepEqual(chunks, referenceChapter(...args), `trial ${trial}, chapter ${i}`);
      for (const chunk of chunks) {
        assert.equal(chunk.start, cursor);
        cursor = chunk.end;
      }
    }
    assert.equal(cursor, total);
  }
});
