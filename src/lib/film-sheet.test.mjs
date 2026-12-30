import assert from 'node:assert/strict';
import test from 'node:test';
import { chapterSheet, readingSchedule } from './film-sheet.mjs';

test('equal times and later marks in the same frame keep their input order', () => {
  const marks = Object.freeze([
    { id: 'Intro', ms: 0 },
    { id: 'Scene', ms: 400 },
    { id: '街景', ms: 400 },
    { id: 'Aside', ms: 439 },
  ].map(Object.freeze));

  assert.deepEqual(chapterSheet(marks, 1000, 25), {
    frames: 25,
    chapters: [
      { ids: ['Intro'], start: 0, end: 10 },
      { ids: ['Scene', '街景', 'Aside'], start: 10, end: 25 },
    ],
    metadata: [
      ';FFMETADATA1',
      '[CHAPTER]',
      'TIMEBASE=1/25',
      'START=0',
      'END=10',
      'title=Intro',
      '[CHAPTER]',
      'TIMEBASE=1/25',
      'START=10',
      'END=25',
      'title=Scene / 街景 / Aside',
      '',
    ].join('\n'),
  });
});

test('absolute 24 fps boundaries do not drift and the last partial frame survives', () => {
  const { frames, chapters } = chapterSheet([
    { id: 'a', ms: 0 },
    { id: 'b', ms: 41 },
    { id: 'c', ms: 42 },
    { id: 'd', ms: 83 },
    { id: 'e', ms: 84 },
    { id: 'f', ms: 125 },
    { id: 'g', ms: 249 },
    { id: 'h', ms: 250 },
  ], 251, 24);

  assert.equal(frames, 7);
  assert.deepEqual(chapters, [
    { ids: ['a', 'b'], start: 0, end: 1 },
    { ids: ['c', 'd'], start: 1, end: 2 },
    { ids: ['e'], start: 2, end: 3 },
    { ids: ['f'], start: 3, end: 5 },
    { ids: ['g'], start: 5, end: 6 },
    { ids: ['h'], start: 6, end: 7 },
  ]);
});

test('a sub-frame film has one chapter and escapes only the metadata title', () => {
  const id = '🎬\\A=B;#\r\n[CHAPTER]\nEND=99\rZ\\';
  const { frames, chapters, metadata } = chapterSheet([{ id, ms: 0 }], 1, 30);
  assert.equal(frames, 1);
  assert.deepEqual(chapters, [{ ids: [id], start: 0, end: 1 }]);
  assert.equal(metadata, [
    ';FFMETADATA1',
    '[CHAPTER]',
    'TIMEBASE=1/30',
    'START=0',
    'END=1',
    'title=🎬\\\\A\\=B\\;\\#\\',
    '[CHAPTER]\\',
    'END\\=99\\',
    'Z\\\\',
    '',
  ].join('\n'));
});

test('exact frame arithmetic when the scaled timestamps exceed safe integers', () => {
  // At 3 fps the offsets add 0.999 frames and 2.001 frames, respectively.
  const base = 9_000_000_000_000_000;
  const { frames, chapters } = chapterSheet([
    { id: 'a', ms: 0 },
    { id: 'b', ms: base + 333 },
  ], base + 667, 3);
  assert.equal(frames, 27_000_000_000_003);
  assert.deepEqual(chapters, [
    { ids: ['a'], start: 0, end: 27_000_000_000_000 },
    { ids: ['b'], start: 27_000_000_000_000, end: 27_000_000_000_003 },
  ]);
});

test('rejects malformed marks and IDs that cannot represent a title', () => {
  for (const marks of [null, {}, [], [null], [42], [{}]]) {
    assert.throws(() => chapterSheet(marks, 1000, 25), TypeError);
  }
  for (const id of [undefined, null, 42, '', ' \t', 'a\0b', '\uD800']) {
    assert.throws(() => chapterSheet([{ id, ms: 0 }], 1000, 25), TypeError);
  }
});

test('validates offsets before merging, including within one frame', () => {
  const first = { id: 'a', ms: 0 };
  assert.throws(() => chapterSheet([{ id: 'a', ms: 1 }], 1000, 25), RangeError);
  assert.throws(() => chapterSheet([
    first, { id: 'b', ms: 2 }, { id: 'c', ms: 1 },
  ], 1000, 25), RangeError);
  for (const ms of [-1, 0.5, 1000, 1001, NaN, Infinity, '10', undefined]) {
    assert.throws(() => chapterSheet([first, { id: 'b', ms }], 1000, 25), RangeError);
  }
});

test('rejects invalid durations, invalid time bases, and unsafe frame counts', () => {
  const marks = [{ id: 'a', ms: 0 }];
  for (const duration of [0, -1, 1.5, NaN, Infinity, '1000', 2 ** 53]) {
    assert.throws(() => chapterSheet(marks, duration, 25), RangeError);
  }
  for (const fps of [0, -1, 29.97, NaN, Infinity, '25', 2 ** 31]) {
    assert.throws(() => chapterSheet(marks, 1000, fps), RangeError);
  }
  assert.throws(() => chapterSheet(marks, Number.MAX_SAFE_INTEGER, 1001), RangeError);
});

test('readingSchedule uses recorder samples, not the export frame containing each mark', () => {
  const marks = Object.freeze([
    { id: 'a', ms: 0 },
    { id: 'b', ms: 33 },
    { id: 'c', ms: 34 },
    { id: 'd', ms: 100 },
  ].map(Object.freeze));
  const titles = Object.freeze({ a: '街景', b: '车站 #1', c: '街景', d: '尾声' });
  const firstIds = Object.freeze(['a', 'c', 'd']);

  assert.deepEqual(readingSchedule(marks, titles, firstIds, 101, 30), {
    frames: 4,
    groups: [
      {
        id: 'a', title: '街景', from: 'a', to: 'b', firstFrame: 0, endFrame: 2,
        startTime: '00:00:00:00', endTime: '00:00:00:02',
        sections: [
          { id: 'a', title: '街景', startFrame: 0, endFrame: 1 },
          { id: 'b', title: '车站 #1', startFrame: 1, endFrame: 2 },
        ],
      },
      {
        id: 'c', title: '街景', from: 'c', to: 'c', firstFrame: 2, endFrame: 3,
        startTime: '00:00:00:02', endTime: '00:00:00:03',
        sections: [{ id: 'c', title: '街景', startFrame: 2, endFrame: 3 }],
      },
      {
        id: 'd', title: '尾声', from: 'd', to: 'd', firstFrame: 3, endFrame: 4,
        startTime: '00:00:00:03', endTime: '00:00:00:04',
        sections: [{ id: 'd', title: '尾声', startFrame: 3, endFrame: 4 }],
      },
    ],
  });
  assert.deepEqual(chapterSheet(marks, 101, 30).chapters, [
    { ids: ['a', 'b'], start: 0, end: 1 },
    { ids: ['c'], start: 1, end: 3 },
    { ids: ['d'], start: 3, end: 4 },
  ]);
});

test('fractional 30 fps ticks keep zero-frame sections, groups and unsampled tails', () => {
  const tick = 1000 / 30;
  const { frames, groups } = readingSchedule([
    { id: 'a', ms: 0 },
    { id: 'b', ms: 33.333 },
    { id: 'c', ms: tick },
    { id: 'd', ms: tick },
    { id: 'e', ms: 33.334 },
  ], { a: 'A', b: 'B', c: 'C', d: 'D', e: 'E' }, ['a', 'c', 'd', 'e'], 2000 / 30, 30);

  assert.equal(frames, 2);
  assert.deepEqual(groups.map(g => [g.from, g.to, g.firstFrame, g.endFrame]), [
    ['a', 'b', 0, 1], ['c', 'c', 1, 1], ['d', 'd', 1, 2], ['e', 'e', 2, 2],
  ]);
  assert.deepEqual(groups.flatMap(g => g.sections).map(s => [s.id, s.startFrame, s.endFrame]), [
    ['a', 0, 1], ['b', 1, 1], ['c', 1, 1], ['d', 1, 2], ['e', 2, 2],
  ]);
  assert.equal(groups[1].startTime, groups[1].endTime);
  assert.equal(groups[3].endTime, '00:00:00:02');
});

test('one-frame chapter crosses the 100-hour boundary without wrapping or dropping frames', () => {
  const hour100 = 360_000_000;
  const { frames, groups } = readingSchedule([
    { id: 'a', ms: 0 },
    { id: 'b', ms: hour100 - 34 },
    { id: 'c', ms: hour100 - 1 },
  ], { a: 'A', b: 'B', c: 'C' }, ['a', 'b', 'c'], hour100 + 123_456, 30);
  assert.equal(frames, 10_803_704);
  assert.deepEqual(groups.map(g => [g.firstFrame, g.endFrame, g.startTime, g.endTime]), [
    [0, 10_799_999, '00:00:00:00', '99:59:59:29'],
    [10_799_999, 10_800_000, '99:59:59:29', '100:00:00:00'],
    [10_800_000, 10_803_704, '100:00:00:00', '100:02:03:14'],
  ]);
});

test('readingSchedule rounds up exactly even when ms times fps is unsafe', () => {
  const base = 9_000_000_000_000_000;
  const { frames, groups } = readingSchedule([
    { id: 'a', ms: 0 }, { id: 'b', ms: base + 334 },
  ], { a: 'A', b: 'B' }, ['a', 'b'], base + 667, 3);
  assert.equal(groups[1].firstFrame, 27_000_000_000_002);
  assert.equal(frames, 27_000_000_000_003);
});

test('every section needs a valid own title, even if it does not start a group', () => {
  const marks = [{ id: 'a', ms: 0 }, { id: 'constructor', ms: 50 }];
  const schedule = titles => readingSchedule(marks, titles, ['a'], 100, 30);
  const inherited = Object.assign(Object.create({ constructor: 'B' }), { a: 'A' });
  for (const titles of [null, [], 'A', {}, { a: 'A' }, inherited]) {
    assert.throws(() => schedule(titles), TypeError);
  }
  for (const title of [null, 1, '', ' \t', 'a\0b', '\uD800']) {
    assert.throws(() => schedule({ a: 'A', constructor: title }), TypeError);
  }
  const titles = Object.assign(Object.create(null), { a: 'A', constructor: 'B' });
  assert.equal(schedule(titles).groups[0].sections[1].title, 'B');
});

test('chapter IDs must be a unique ordered subsequence starting with the first mark', () => {
  const marks = [{ id: 'a', ms: 0 }, { id: 'b', ms: 2 }, { id: 'c', ms: 3 }];
  const titles = { a: 'A', b: 'B', c: 'C' };
  for (const firstIds of [null, 'a', [], ['b'], ['a', 'a'], ['a', 'c', 'b'], ['a', 'x'], ['a', 3]]) {
    assert.throws(() => readingSchedule(marks, titles, firstIds, 100, 30));
  }
  const duplicate = [...marks, { id: 'b', ms: 4 }];
  assert.throws(() => readingSchedule(duplicate, titles, ['a'], 100, 30), /Duplicate/);
});

test('readingSchedule rejects malformed marks, invalid timelines and unsafe frame counts', () => {
  const a = { id: 'a', ms: 0 };
  const titles = { a: 'A', b: 'B', c: 'C' };
  for (const marks of [
    null, [], [null], [{ id: 'a', ms: 1 }], [a, { id: '', ms: 2 }],
    [a, { id: 'b', ms: 0.2 }, { id: 'c', ms: 0.1 }],
  ]) {
    assert.throws(() => readingSchedule(marks, titles, ['a'], 100, 30));
  }
  for (const ms of [-1, '0', NaN, Infinity, 100, 101]) {
    assert.throws(() => readingSchedule([a, { id: 'b', ms }], titles, ['a'], 100, 30), RangeError);
  }
  for (const [duration, fps] of [
    [0, 30], [Infinity, 30], [2 ** 53, 30], [Number.MAX_SAFE_INTEGER, 1001],
    [100, 0], [100, 29.97], [100, '30'], [100, 2 ** 31],
  ]) {
    assert.throws(() => readingSchedule([a], titles, ['a'], duration, fps), RangeError);
  }
});
