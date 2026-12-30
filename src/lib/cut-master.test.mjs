import assert from 'node:assert/strict';
import test from 'node:test';
import { insertChapter, locatePart, masterPlan } from './cut-master.mjs';

function part(id, frames = 1) {
  return {
    file: `${id}.mp4`, frames,
    chapters: [{ id, title: '片头', start: 0, end: frames }],
  };
}

test('default 30 fps: preserve order and titles, offset local intervals, emit exact LF text', () => {
  const parts = [part('Z-9'), {
    file: 'a-1.mp4', frames: 4,
    chapters: [
      { id: 'intro', title: '片头', start: 0, end: 1 },
      { id: 'main', title: '正文 🎬\n# 2', start: 1, end: 4 },
    ],
  }, part('3', 25)];
  const before = structuredClone(parts);
  assert.deepEqual(masterPlan(parts), {
    frames: 30,
    concat: 'ffconcat version 1.0\n' +
      'file Z-9.mp4\nduration 0.033333\n' +
      'file a-1.mp4\nduration 0.133334\n' +
      'file 3.mp4\nduration 0.833333\n',
    chapters: [
      { id: 'Z-9', title: '片头', start: 0, end: 1 },
      { id: 'intro', title: '片头', start: 1, end: 2 },
      { id: 'main', title: '正文 🎬\n# 2', start: 2, end: 5 },
      { id: '3', title: '片头', start: 5, end: 30 },
    ],
  });
  assert.deepEqual(parts, before);
});

test('nine episodes in three hours: every prefix within half a microsecond, no final drift', () => {
  // Each length leaves 1/3 us. Rounding nine independent durations loses 3 us.
  const parts = Array.from({ length: 9 }, (_, i) => part(`ep-${i + 1}`, i < 8 ? 36_001 : 35_992));
  const { frames, chapters, concat } = masterPlan(parts, 30);
  const lines = concat.split('\n');
  assert.equal(lines.length, 20);
  let elapsedUs = 0;
  let end = 0;
  for (let i = 0; i < parts.length; i++) {
    assert.equal(lines[2 * i + 1], `file ${parts[i].file}`);
    const match = /^duration (\d+)\.(\d{6})$/.exec(lines[2 * i + 2]);
    assert.ok(match);
    elapsedUs += Number(match[1]) * 1_000_000 + Number(match[2]);
    assert.equal(chapters[i].start, end);
    end += parts[i].frames;
    assert.equal(chapters[i].end, end);
    // Compare integers in 1/30 us units, independently of the rounding implementation.
    assert.ok(Math.abs(elapsedUs * 30 - end * 1_000_000) <= 15, `episode ${i + 1}`);
  }
  assert.equal(frames, 324_000);
  assert.equal(elapsedUs, 10_800_000_000);
});

test('locatePart uses half-open part and chapter boundaries in a nine-part film', () => {
  const parts = Array.from({ length: 9 }, (_, i) => part(`Ep-${i + 1}`, 36_000));
  parts[1].chapters = [
    { id: 'opening', title: '序', start: 0, end: 10 },
    { id: 'story', title: '正文', start: 10, end: 36_000 },
  ];
  for (const [frame, file, localFrame, id] of [
    [0, 'Ep-1.mp4', 0, 'Ep-1'],
    [35_999, 'Ep-1.mp4', 35_999, 'Ep-1'],
    [36_000, 'Ep-2.mp4', 0, 'opening'],
    [36_009, 'Ep-2.mp4', 9, 'opening'],
    [36_010, 'Ep-2.mp4', 10, 'story'],
    [71_999, 'Ep-2.mp4', 35_999, 'story'],
    [72_000, 'Ep-3.mp4', 0, 'Ep-3'],
    [323_999, 'Ep-9.mp4', 35_999, 'Ep-9'],
  ]) {
    assert.deepEqual(locatePart(parts, frame), { file, localFrame, id });
  }
  assert.throws(() => locatePart(parts, 324_000), RangeError);
});

test('locatePart preserves integer precision and honors the supplied fps', () => {
  const parts = [part('a', Number.MAX_SAFE_INTEGER - 3), part('b', 3)];
  assert.deepEqual(locatePart(parts, Number.MAX_SAFE_INTEGER - 1, 1000), {
    file: 'b.mp4', localFrame: 2, id: 'b',
  });
  assert.throws(() => locatePart(parts, 0, 30), /timestamp/);
  assert.throws(() => locatePart(parts, 0, 0), /fps/);
});

test('locatePart rejects invalid frame indices and malformed parts after a match', () => {
  const parts = [part('a', 2)];
  for (const frame of [-1, 0.5, 2, 3, NaN, Infinity, 2 ** 53, '0', null, undefined]) {
    assert.throws(() => locatePart(parts, frame), RangeError);
  }
  const bad = part('b', 2);
  bad.chapters[0].end = 1;
  assert.throws(() => locatePart([...parts, bad], 0), /cover/);
});

test('half-microsecond ties round up at the boundary, not per duration', () => {
  assert.equal(masterPlan([part('a'), part('b')], 128).concat,
    'ffconcat version 1.0\nfile a.mp4\nduration 0.007813\nfile b.mp4\nduration 0.007812\n');
});

test('keep exact microseconds beyond Number precision; reject unsafe frame and timestamp sums', () => {
  const long = part('long', Number.MAX_SAFE_INTEGER);
  const plan = masterPlan([long], 1000);
  assert.equal(plan.chapters[0].end, Number.MAX_SAFE_INTEGER);
  assert.equal(plan.concat, 'ffconcat version 1.0\nfile long.mp4\nduration 9007199254740.991000\n');
  assert.throws(() => masterPlan([long, part('extra')], 1000), /Total frame count/);
  assert.throws(() => masterPlan([part('a', 9_223_372_036_854), part('b')], 1), /timestamp/);
});

test('reject invalid fps or part boundaries lost at microsecond resolution', () => {
  for (const fps of [0, -1, 29.97, NaN, Infinity, '30', null, 2_147_483_648]) {
    assert.throws(() => masterPlan([part('x')], fps), /fps/);
  }
  assert.match(masterPlan([part('x')], 1_000_000).concat, /duration 0\.000001\n$/);
  assert.throws(() => masterPlan([part('x')], 3_000_000), /microseconds/);
  assert.throws(() => masterPlan([part('x', 2), part('y')], 2_000_000), /microseconds/);
});

test('reject missing, empty, sparse or malformed input and unknown frame counts', () => {
  for (const parts of [undefined, {}, [], Array(1), [null], [[]]]) {
    assert.throws(() => masterPlan(parts), TypeError);
  }
  for (const chapters of [undefined, {}, [], Array(1), [null], [[]]]) {
    assert.throws(() => masterPlan([{ ...part('x'), chapters }]), TypeError);
  }
  for (const frames of [undefined, null, '1', 0, -1, 1.5, NaN, Infinity, 2 ** 53]) {
    assert.throws(() => masterPlan([{ ...part('x'), frames }]), /frames/);
  }
});

test('only local ASCII MP4 basenames may appear in file directives', () => {
  for (const file of [
    null, ['a.mp4'], '.mp4', 'a.mov', 'a.b.mp4', 'a_b.mp4', '片.mp4', 'a b.mp4', "a'b.mp4",
    '../a.mp4', './a.mp4', '/a.mp4', 'dir/a.mp4', 'dir\\a.mp4', 'file:a.mp4',
    'a.mp4\n', 'a\0.mp4', 'a.mp4\r\nfile b.mp4',
  ]) {
    assert.throws(() => masterPlan([{ ...part('x'), file }]), /file/);
  }
});

test('reject Windows device names with the MP4 extension regardless of case', () => {
  const names = ['CON', 'prn', 'AuX', 'nUl'];
  for (let i = 1; i <= 9; i++) names.push(`CoM${i}`, `lPt${i}`);
  for (const name of names) {
    const parts = [part('first'), part(name)];
    assert.throws(() => masterPlan(parts), /Windows device/);
    assert.throws(() => locatePart(parts, 0), /Windows device/);
  }
  const nearNames = ['Con-1', 'Auxiliary', 'COM10', 'LPT12'].map(name => part(name));
  assert.equal(masterPlan(nearNames).frames, 4);
});

test('file collisions ignore ASCII case, but output spelling and chapter IDs do not', () => {
  const conflict = [part('Episode-A'), part('other'), part('ePISODE-a')];
  assert.throws(() => masterPlan(conflict), /Duplicate file/);
  assert.throws(() => locatePart(conflict, 0), /Duplicate file/);

  const distinct = [part('EP'), { ...part('ep'), file: 'Second.mp4' }];
  assert.match(masterPlan(distinct).concat, /\nfile Second\.mp4\n/);
  assert.deepEqual(locatePart(distinct, 1), { file: 'Second.mp4', localFrame: 0, id: 'ep' });
});

test('file names and chapter IDs must be unique across the entire plan', () => {
  const a = part('a');
  assert.throws(() => masterPlan([a, { ...part('b'), file: a.file }]), /Duplicate file/);
  assert.throws(() => masterPlan([a, { ...a, file: 'b.mp4' }]), /Duplicate chapter ID/);
  const second = { id: 'a', title: '另一章', start: 1, end: 2 };
  assert.throws(() => masterPlan([{ ...a, frames: 2, chapters: [...a.chapters, second] }]), /Duplicate chapter ID/);
});

test('chapter IDs and titles must be nonblank Unicode without NUL', () => {
  for (const field of ['id', 'title']) {
    for (const value of [undefined, 1, '', ' \t\n', 'a\0b', '\uD800', '\uDFFF']) {
      const input = part('x');
      input.chapters[0][field] = value;
      assert.throws(() => masterPlan([input]), TypeError);
    }
  }
});

test('each local timeline must tile [0, frames) with positive integer intervals in order', () => {
  for (const ranges of [
    [[1, 4]], [[0, 3]], [[0, 5]], [[0, 1], [2, 4]], [[0, 3], [2, 4]],
    [[0, 2], [2, 2], [2, 4]], [[0, 3], [3, 2], [2, 4]], [[2, 4], [0, 2]],
    [[0, 1.5], [1.5, 4]], [['0', 4]], [[0, '4']], [[0, NaN]], [[0]],
  ]) {
    const chapters = ranges.map(([start, end], i) => ({ id: `c${i}`, title: '章', start, end }));
    assert.throws(() => masterPlan([{ file: 'x.mp4', frames: 4, chapters }]), RangeError);
  }
});

const logo = Object.freeze({ id: 'series-logo', title: '系列标志' });

test('insertChapter inserts 48 frames at 186 and retains both sides of the original chapter', () => {
  for (const total of [288_525, 303_921]) {
    const { chapters } = masterPlan([part('intro', 120), {
      file: 'main.mp4', frames: total - 120,
      chapters: [
        { id: 'story', title: '正文 🎬', start: 0, end: 180 },
        { id: 'rest', title: '后续', start: 180, end: total - 120 },
      ],
    }]);
    const before = structuredClone(chapters);
    const result = insertChapter(chapters, 186, 48, logo);
    assert.deepEqual(result, [
      { id: 'intro', title: '片头', start: 0, end: 120 },
      { id: 'story', title: '正文 🎬', start: 120, end: 186 },
      { ...logo, start: 186, end: 234 },
      { id: 'story-resume', title: '正文 🎬', start: 234, end: 348 },
      { id: 'rest', title: '后续', start: 348, end: total + 48 },
    ]);
    assert.deepEqual(chapters, before);
    assert.notStrictEqual(result[0], chapters[0]);
  }
});

test('insertion at the start, a shared boundary or the end does not split any chapter', () => {
  const { chapters } = masterPlan([part('a', 186), part('b', 100)]);
  function ranges(at) {
    return insertChapter(chapters, at, 48, logo).map(({ id, start, end }) => [id, start, end]);
  }
  assert.deepEqual(ranges(0), [['series-logo', 0, 48], ['a', 48, 234], ['b', 234, 334]]);
  assert.deepEqual(ranges(186), [['a', 0, 186], ['series-logo', 186, 234], ['b', 234, 334]]);
  assert.deepEqual(ranges(286), [['a', 0, 186], ['b', 186, 286], ['series-logo', 286, 334]]);
});

test('split IDs skip both future and inserted IDs; duplicate supplied IDs are rejected', () => {
  const { chapters } = masterPlan([part('a', 2), part('a-resume'), part('a-resume-3')]);
  const result = insertChapter(chapters, 1, 1, { ...logo, id: 'a-resume-2' });
  assert.deepEqual(result.map(c => c.id), ['a', 'a-resume-2', 'a-resume-4', 'a-resume', 'a-resume-3']);
  assert.throws(() => insertChapter(chapters, 1, 1, { ...logo, id: 'a-resume-3' }), /Duplicate chapter ID/);
  const duplicate = { ...chapters[1], id: 'a' };
  assert.throws(() => insertChapter([chapters[0], duplicate], 0, 1, logo), /Duplicate chapter ID/);
});

test('insertChapter rejects invalid positions, lengths and chapter descriptions', () => {
  const chapters = part('a', 10).chapters;
  for (const at of [-1, 11, 1.5, NaN, Infinity, '0', 2 ** 53]) {
    assert.throws(() => insertChapter(chapters, at, 1, logo), RangeError);
  }
  for (const count of [0, -1, 0.5, NaN, Infinity, '1', 2 ** 53]) {
    assert.throws(() => insertChapter(chapters, 0, count, logo), RangeError);
  }
  for (const invalid of [null, [], {}, { ...logo, id: ' ' }, { ...logo, title: 'a\0b' }, { ...logo, id: '\uD800' }]) {
    assert.throws(() => insertChapter(chapters, 0, 1, invalid), TypeError);
  }
});

test('insertChapter requires a complete continuous input from frame zero', () => {
  const [first] = part('a', 3).chapters;
  const next = { id: 'b', title: '正文', start: 3, end: 6 };
  for (const chapters of [null, [], Array(1), [null], [first, { ...next, title: '' }]]) {
    assert.throws(() => insertChapter(chapters, 0, 1, logo), TypeError);
  }
  for (const chapters of [
    [next], [first, { ...next, start: 4 }], [first, { ...next, start: 2 }],
    [first, { ...next, end: 3 }], [first, { ...next, end: 4.5 }], [first, { ...next, end: 2 ** 53 }],
  ]) {
    assert.throws(() => insertChapter(chapters, 0, 1, logo), RangeError);
  }
});

test('insertChapter checks the shifted final frame, not only the inserted end', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const chapters = part('a', max - 48).chapters;
  const result = insertChapter(chapters, max - 49, 48, logo);
  assert.deepEqual(result.at(-1), { id: 'a-resume', title: '片头', start: max - 1, end: max });
  assert.throws(() => insertChapter(chapters, 0, 49, logo), /Total frame count/);
});
