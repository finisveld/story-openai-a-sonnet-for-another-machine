import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditEditions, editionFrames } from './edition-audit.mjs';
import { readingSchedule } from './film-sheet.mjs';

function edition(durationMs, ...entries) {
  return { durationMs, marks: entries.map(([id, ms]) => ({ id, ms })) };
}

function fixture() {
  return {
    zh: edition(100.875, ['a', 0], ['b', 7.125], ['c', 32.25], ['d', 56.5], ['e', 84.75]),
    en: edition(99.5, ['a', 0], ['b', 8.875], ['c', 38.75], ['d', 52.25], ['e', 86.125]),
    shortZh: edition(18.125, ['e', 0], ['b', 5.75]),
    shortEn: edition(21.625, ['e', 0], ['b', 6.125]),
  };
}

function expectFailure(editions, firstIds, kind, ...details) {
  assert.throws(() => auditEditions(editions, firstIds), error => {
    assert.ok(error instanceof kind, `Expected ${kind.name}, got ${error}`);
    for (const detail of details) {
      assert.ok(error.message.includes(detail), `Missing ${detail} in ${error.message}`);
    }
    return true;
  });
}

test('frozen inputs, reordered short cut, long chapter boundaries and signed EN - ZH deltas', () => {
  const editions = fixture();
  for (const cut of Object.values(editions)) {
    cut.marks.forEach(Object.freeze);
    Object.freeze(cut.marks);
    Object.freeze(cut);
  }
  const result = auditEditions(Object.freeze(editions), Object.freeze(['a', 'c', 'd']));
  assert.deepEqual(result, {
    chapters: [
      {
        id: 'a', lastId: 'b',
        zhStartMs: 0, zhEndMs: 32.25, enStartMs: 0, enEndMs: 38.75,
        startDeltaMs: 0, endDeltaMs: 6.5, durationDeltaMs: 6.5,
      },
      {
        id: 'c', lastId: 'c',
        zhStartMs: 32.25, zhEndMs: 56.5, enStartMs: 38.75, enEndMs: 52.25,
        startDeltaMs: 6.5, endDeltaMs: -4.25, durationDeltaMs: -10.75,
      },
      {
        id: 'd', lastId: 'e',
        zhStartMs: 56.5, zhEndMs: 100.875, enStartMs: 52.25, enEndMs: 99.5,
        startDeltaMs: -4.25, endDeltaMs: -1.375, durationDeltaMs: 2.875,
      },
    ],
  });
});

test('a single Unicode section keeps fractional durations without decimal rounding', () => {
  const id = '序章🎬';
  const zh = edition(0.1, [id, 0]);
  const en = edition(0.3, [id, 0]);
  const { chapters } = auditEditions({ zh, en, shortZh: zh, shortEn: en }, [id]);
  assert.deepEqual(chapters, [{
    id, lastId: id,
    zhStartMs: 0, zhEndMs: 0.1, enStartMs: 0, enEndMs: 0.3,
    startDeltaMs: 0, endDeltaMs: 0.3 - 0.1, durationDeltaMs: 0.3 - 0.1,
  }]);
});

test('distinct sub-millisecond boundaries and object property names are valid', () => {
  const ids = ['__proto__', 'constructor', 'toString'];
  const next = 0.125 + Number.EPSILON;
  const cut = edition(Number.MAX_SAFE_INTEGER, [ids[0], 0], [ids[1], 0.125], [ids[2], next]);
  const { chapters } = auditEditions({ zh: cut, en: cut, shortZh: cut, shortEn: cut }, ids);
  assert.deepEqual(chapters.map(row => row.lastId), ids);
  assert.deepEqual(chapters.map(row => row.zhEndMs), [0.125, next, Number.MAX_SAFE_INTEGER]);
});

test('rejects absent editions, empty or sparse marks and malformed entries', () => {
  for (const input of [null, [], {}]) expectFailure(input, ['a'], TypeError, 'zh');
  const editions = fixture();
  for (const invalid of [undefined, null, [], {}, { marks: [] }, { marks: 'a' }]) {
    editions.shortZh = invalid;
    expectFailure(editions, ['a'], TypeError, 'shortZh');
  }
  for (const marks of [new Array(1), [null], [[]], [{}]]) {
    editions.shortZh = { durationMs: 1, marks };
    expectFailure(editions, ['a'], TypeError, 'shortZh.marks[0]');
  }
});

test('rejects invalid IDs and unsafe or non-positive durations with edition context', () => {
  const editions = fixture();
  for (const id of ['', ' \t', 'bad\0id', '\uD800', '\uDFFF', 3, null, undefined]) {
    editions.en.marks[1].id = id;
    expectFailure(editions, ['a'], TypeError, 'en.marks[1].id');
  }
  editions.en.marks[1].id = 'b';
  for (const duration of [0, -1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '100', undefined]) {
    editions.en.durationMs = duration;
    expectFailure(editions, ['a'], RangeError, 'en.durationMs', '"e"');
  }
});

for (const name of ['zh', 'en', 'shortZh', 'shortEn']) {
  test(`${name}: zero origin, strict time order, exclusive end and unique IDs`, () => {
    const editions = fixture();
    const { marks, durationMs } = editions[name];
    const firstId = JSON.stringify(marks[0].id);
    marks[0].ms = 0.25;
    expectFailure(editions, ['a'], RangeError, `${name}.marks[0]`, firstId);
    marks[0].ms = 0;

    const i = marks.length - 1;
    const previous = marks[i - 1].ms;
    const { id, ms } = marks[i];
    for (const bad of [previous - 1, previous, durationMs, durationMs + 1, NaN, Infinity, String(ms), null]) {
      marks[i].ms = bad;
      expectFailure(editions, ['a'], RangeError, `${name}.marks[${i}]`, JSON.stringify(id));
    }
    marks[i].ms = ms;
    marks[i].id = marks[0].id;
    expectFailure(editions, ['a'], RangeError, `${name}.marks[${i}]`, firstId);
  });
}

for (const [left, right] of [['zh', 'en'], ['shortZh', 'shortEn']]) {
  test(`${left}/${right}: equal ID sets in different orders and missing tails fail`, () => {
    const editions = fixture();
    const [a, b] = editions[right].marks;
    [a.id, b.id] = [b.id, a.id];
    expectFailure(editions, ['a'], RangeError, `${left}.marks[0]`, `${right}.marks[0]`,
      JSON.stringify(a.id), JSON.stringify(b.id));

    for (const name of [left, right]) {
      const shorter = fixture();
      const { id } = shorter[name].marks.pop();
      expectFailure(shorter, ['a'], RangeError, left, right, JSON.stringify(id), '<missing>');
    }
  });
}

test('an ID shared by both short cuts still has to exist in the long cuts', () => {
  const editions = fixture();
  editions.shortZh.marks[1].id = editions.shortEn.marks[1].id = 'extra';
  expectFailure(editions, ['a'], RangeError, 'shortZh', 'shortEn', '"extra"', 'zh/en');
});

test('firstIds must cover the start and name existing, strictly ordered chapter starts', () => {
  const editions = fixture();
  for (const invalid of [undefined, null, 'a', []]) {
    expectFailure(editions, invalid, TypeError, 'zh/en', 'firstIds', '"a"');
  }
  expectFailure(editions, new Array(1), TypeError, 'zh/en', 'firstIds[0]');
  expectFailure(editions, ['a', ' '], TypeError, 'zh/en', 'firstIds[1]');
  expectFailure(editions, ['b'], RangeError, 'zh/en', 'firstIds[0]', '"b"', '"a"');
  for (const ids of [['a', 'c', 'unknown'], ['a', 'c', 'c'], ['a', 'd', 'b']]) {
    expectFailure(editions, Object.freeze(ids), RangeError, 'zh/en', 'firstIds[2]', JSON.stringify(ids[2]));
  }
});

test('editionFrames cuts in on the first sample at or after each mark at 30 fps', () => {
  const cut = edition(201.25, ['a', 0], ['b', 49.875], ['c', 100], ['d', 199.999]);
  cut.marks.forEach(Object.freeze);
  Object.freeze(cut.marks);
  assert.deepEqual(editionFrames(Object.freeze(cut)), [
    { id: 'a', start: 0, end: 2 },
    { id: 'b', start: 2, end: 3 },
    { id: 'c', start: 3, end: 6 },
    { id: 'd', start: 6, end: 7 },
  ]);
});

test('editionFrames waits until frame 112 for 3720 ms and frame 236 for 7840 ms', () => {
  const cut = edition(8000, ['intro', 0], ['first', 3720], ['second', 7840]);
  assert.deepEqual(editionFrames(cut), [
    { id: 'intro', start: 0, end: 112 },
    { id: 'first', start: 112, end: 236 },
    { id: 'second', start: 236, end: 240 },
  ]);
});

test('editionFrames supports custom fps, exact ends and sub-frame films', () => {
  assert.deepEqual(editionFrames(edition(120, ['a', 0], ['b', 39.99], ['c', 80]), 25), [
    { id: 'a', start: 0, end: 1 },
    { id: 'b', start: 1, end: 2 },
    { id: 'c', start: 2, end: 3 },
  ]);
  assert.deepEqual(editionFrames(edition(Number.MIN_VALUE, ['tiny', 0])), [
    { id: 'tiny', start: 0, end: 1 },
  ]);
});

test('editionFrames round-trips exact recorder frames without adding a frame', () => {
  // At 30 fps, (1000 / 30) * 30 / 1000 is slightly greater than one.
  assert.deepEqual(editionFrames(edition(1000 / 30, ['a', 0])), [
    { id: 'a', start: 0, end: 1 },
  ]);
  const frames = [0, 1, 2, 7, 31, 61, 108_001];
  for (const fps of [24, 25, 30, 60, 1001, 2_147_483_647]) {
    const entries = frames.map(frame => [`f${frame}`, frame * 1000 / fps]);
    const end = frames.at(-1) + 1;
    const cut = edition(end * 1000 / fps, ...entries);
    assert.deepEqual(editionFrames(cut, fps), frames.map((start, i) => ({
      id: `f${start}`, start, end: frames[i + 1] ?? end,
    })));
  }
});

test('editionFrames moves on only for timestamps strictly past the recorder edge', () => {
  const edge = 31 * 1000 / 30;
  const step = 2 ** -42; // Spacing between doubles in [1024, 2048).
  for (const [ms, expected] of [[edge - step, 31], [edge, 31], [edge + step, 32]]) {
    const cut = edition(1100, ['a', 0], ['b', ms]);
    assert.equal(editionFrames(cut)[1].start, expected);
    assert.equal(editionFrames(edition(ms, ['a', 0]))[0].end, expected);
  }
});

test('editionFrames distinguishes the hour boundary and the next representable time', () => {
  const hour = 3_600_000;
  const step = 2 ** -31;
  const cut = edition(hour + 100, ['intro', 0], ['on', hour], ['after', hour + step]);
  assert.deepEqual(editionFrames(cut), [
    { id: 'intro', start: 0, end: 108_000 },
    { id: 'on', start: 108_000, end: 108_001 },
    { id: 'after', start: 108_001, end: 108_003 },
  ]);
  assert.equal(editionFrames(edition(hour - step, ['a', 0]))[0].end, 108_000);
});

test('editionFrames reports both IDs when starts select the same recorder sample', () => {
  const early = edition(100, ['intro', 0], ['first', 1], ['next', 1000 / 30]);
  assert.throws(() => editionFrames(early), {
    name: 'RangeError', message: /edition.*"first".*"next".*same frame 1/,
  });
  const cut = edition(200, ['a', 0], ['b', 100.1], ['c', 133.3]);
  assert.throws(() => editionFrames(cut), {
    name: 'RangeError', message: /edition.*"b".*"c".*same frame 4/,
  });
});

test('editionFrames rejects an unsampled last section instead of extending the film', () => {
  const cut = edition(100, ['a', 0], ['outro', 99.9]);
  assert.throws(() => editionFrames(cut), {
    name: 'RangeError', message: /edition.*"outro".*exclusive film end 3/,
  });
});

test('editionFrames validates a single edition without requiring a prior audit', () => {
  assert.throws(() => editionFrames(null), TypeError);
  assert.throws(() => editionFrames(edition(200)), TypeError);
  assert.throws(() => editionFrames(edition(200, ['a', 1])), /edition.*"a".*0 ms/);
  assert.throws(() => editionFrames(edition(200, ['a', 0], ['a', 100])), /duplicates ID "a"/);
  for (const ms of [0, -1, NaN, Infinity, 200]) {
    assert.throws(() => editionFrames(edition(200, ['a', 0], ['b', ms])), /edition.*"b".*strictly after/);
  }
});

test('editionFrames accepts only positive signed 32-bit integer frame rates', () => {
  const cut = edition(1000, ['a', 0]);
  assert.equal(editionFrames(cut, 2_147_483_647)[0].end, 2_147_483_647);
  for (const fps of [0, -1, 29.97, '30', null, NaN, Infinity, 2_147_483_648, Number.MAX_VALUE]) {
    assert.throws(() => editionFrames(cut, fps), { name: 'RangeError', message: /fps/ });
  }
});

function assertFirstSample(frame, ms, fps) {
  assert.ok(Number.isSafeInteger(frame) && frame >= 0);
  assert.ok(frame * 1000 / fps >= ms, `frame ${frame} is early for ${ms} ms at ${fps} fps`);
  if (frame > 0) {
    assert.ok((frame - 1) * 1000 / fps < ms, `frame ${frame} is late for ${ms} ms at ${fps} fps`);
  }
}

test('editionFrames checks the product before division, including fractional milliseconds', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const last = Math.floor(max / 1000);
  assert.deepEqual(editionFrames(edition(max, ['a', 0], ['b', last * 1000]), 1), [
    { id: 'a', start: 0, end: last },
    { id: 'b', start: last, end: last + 1 },
  ]);
  for (const [durationMs, fps] of [[2 ** 52, 2], [2 ** 48 + 0.5, 32], [max, 30]]) {
    assert.throws(() => editionFrames(edition(durationMs, ['last', 0]), fps), {
      name: 'RangeError', message: /durationMs \* fps.*safe.*"last"/,
    });
  }
});

test('editionFrames rejects unsafe products at the highest fps before frame correction', () => {
  const fps = 2_147_483_647;
  const safeMs = 2 ** 22;
  const cut = edition(safeMs, ['start', 0], ['last', safeMs - 1]);
  const ranges = editionFrames(cut, fps);
  assertFirstSample(ranges[1].start, safeMs - 1, fps);
  assertFirstSample(ranges[1].end, safeMs, fps);
  assert.throws(() => editionFrames({ ...cut, durationMs: safeMs + 1 }, fps), {
    name: 'RangeError', message: /durationMs \* fps.*safe.*"last"/,
  });
  for (const durationMs of [Number.MAX_SAFE_INTEGER + 1, Number.MAX_VALUE, Infinity]) {
    assert.throws(() => editionFrames({ ...cut, durationMs }, fps), RangeError);
  }
});

test('editionFrames matches readingSchedule for all 100 long and 21 recut sections per language', () => {
  const ids = Array.from({ length: 100 }, (_, i) => `s${i}`);
  const recut = ids.slice(-21).reverse();
  function makeCut(order, step) {
    return edition(order.length * step, ...order.map((id, i) => [id, i * step]));
  }
  const editions = {
    zh: makeCut(ids, 80.125), en: makeCut(ids, 95.5),
    shortZh: makeCut(recut, 50.25), shortEn: makeCut(recut, 67.5),
  };
  assert.equal(auditEditions(editions, ['s0', 's50']).chapters.length, 2);
  const fps = 30;
  for (const cut of Object.values(editions)) {
    const { marks, durationMs } = cut;
    const titles = Object.fromEntries(marks.map(({ id }) => [id, id]));
    const { groups, frames } = readingSchedule(marks, titles, [marks[0].id], durationMs, fps);
    const ranges = editionFrames(cut, fps);
    assert.deepEqual(ranges, groups[0].sections.map(({ id, startFrame, endFrame }) => ({
      id, start: startFrame, end: endFrame,
    })));
    assert.equal(ranges.length, marks.length);
    let cursor = 0;
    for (const [i, { id, start, end }] of ranges.entries()) {
      assert.equal(id, marks[i].id);
      assert.equal(start, cursor);
      assert.ok(end > start);
      assertFirstSample(start, marks[i].ms, fps);
      cursor = end;
    }
    assert.equal(cursor, frames);
    assertFirstSample(cursor, durationMs, fps);
  }
});
