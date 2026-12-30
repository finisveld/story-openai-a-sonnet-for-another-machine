import assert from 'node:assert/strict';
import test from 'node:test';
import { readingSchedule } from './film-sheet.mjs';
import { compareSheets } from './compare-sheets.mjs';

function sheet(offsets = { a: 0, b: 100, c: 300, d: 500, e: 800 }, {
  first = ['a', 'd'], duration = 1000, fps = 30, label = '左',
} = {}) {
  const marks = Object.entries(offsets).map(([id, ms]) => ({ id, ms }));
  const titles = Object.fromEntries(marks.map(({ id }) => [id, `${label}-${id}`]));
  return readingSchedule(marks, titles, first, duration, fps);
}

test('compares lengths rather than absolute positions or localized titles', () => {
  const a = sheet();
  const b = sheet({ a: 0, b: 200, c: 200, d: 400, e: 1000 }, { duration: 1200, label: 'Right' });
  const before = structuredClone([a, b]);
  assert.deepEqual(compareSheets(a, b, 30), {
    groups: [
      {
        id: 'a', left: 15, right: 12, delta: -3,
        sections: [
          { id: 'a', left: 3, right: 6, delta: 3 },
          { id: 'b', left: 6, right: 0, delta: -6 },
          { id: 'c', left: 6, right: 6, delta: 0 },
        ],
      },
      {
        id: 'd', left: 15, right: 24, delta: 9,
        sections: [
          { id: 'd', left: 9, right: 18, delta: 9 },
          { id: 'e', left: 6, right: 6, delta: 0 },
        ],
      },
    ],
    totals: { left: 30, right: 36, delta: 6 },
  });
  assert.deepEqual([a, b], before);
});

test('keeps zero-frame groups and tail sections beside single-frame ranges', () => {
  const first = ['a', 'b', 'd'];
  const a = sheet({ a: 0, b: 1, c: 2, d: 3, e: 34 }, { first, duration: 35 });
  const b = sheet({ a: 0, b: 1, c: 2, d: 3, e: 4 }, { first, duration: 5 });
  const { groups, totals } = compareSheets(a, b, 30);
  assert.deepEqual(totals, { left: 2, right: 1, delta: -1 });
  assert.deepEqual(groups[1], {
    id: 'b', left: 0, right: 0, delta: 0,
    sections: [
      { id: 'b', left: 0, right: 0, delta: 0 },
      { id: 'c', left: 0, right: 0, delta: 0 },
    ],
  });
  assert.deepEqual(groups[2].sections, [
    { id: 'd', left: 1, right: 0, delta: -1 },
    { id: 'e', left: 0, right: 0, delta: 0 },
  ]);
});

test('preserves safe frame counts without 32-bit truncation', () => {
  const single = duration => sheet({ x: 0 }, { first: ['x'], duration, fps: 1000 });
  const max = Number.MAX_SAFE_INTEGER;
  const result = compareSheets(single(max), single(1), 1000);
  assert.deepEqual(result.totals, { left: max, right: 1, delta: 1 - max });
  assert.equal(result.groups[0].sections[0].delta, 1 - max);
});

test('rejects mismatched group order, regrouping, missing sections and swapped IDs', () => {
  const a = sheet();
  const reordered = sheet({ d: 0, e: 100, a: 300, b: 500, c: 800 }, { first: ['d', 'a'] });
  assert.throws(() => compareSheets(a, reordered, 30), /b\.groups\[0\]\.id/);
  const regrouped = sheet(undefined, { first: ['a', 'c'] });
  assert.throws(() => compareSheets(a, regrouped, 30), /b\.groups\[1\]\.id/);
  const merged = sheet(undefined, { first: ['a'] });
  assert.throws(() => compareSheets(a, merged, 30), /b\.groups\.length/);
  const missing = sheet({ a: 0, c: 300, d: 500, e: 800 });
  assert.throws(() => compareSheets(a, missing, 30), /b\.groups\[0\]\.sections\.length/);
  const swapped = sheet({ a: 0, c: 100, b: 300, d: 500, e: 800 });
  assert.throws(() => compareSheets(a, swapped, 30), /b\.groups\[0\]\.sections\[1\]\.id/);
});

test('checks uniqueness across groups, even when both sheets share the same defect', () => {
  const a = sheet();
  a.groups[1].id = 'a';
  assert.throws(() => compareSheets(a, a, 30), /a\.groups\[1\]\.id: duplicate/);
  const b = sheet();
  b.groups[1].sections[1].id = 'b';
  b.groups[1].to = 'b';
  assert.throws(() => compareSheets(b, b, 30), /sections\[1\]\.id: duplicate/);
});

test('reports the input and field for gaps, overlaps, reversed or invalid endpoints', () => {
  const a = sheet();
  for (const [i, field, value] of [
    [0, 'firstFrame', 1], [1, 'firstFrame', 14], [1, 'firstFrame', 16],
    [1, 'endFrame', 29], [1, 'endFrame', 31],
  ]) {
    const b = sheet();
    b.groups[i][field] = value;
    const path = `b.groups[${i}].${field}`;
    assert.throws(() => compareSheets(a, b, 30), error => error.message.includes(path));
  }
  for (const [i, j, field, value] of [
    [0, 1, 'startFrame', 2], [0, 1, 'startFrame', 4], [1, 0, 'startFrame', 0],
    [0, 1, 'endFrame', 2], [0, 1, 'endFrame', 3.5], [1, 1, 'endFrame', 29],
    [1, 1, 'endFrame', NaN], [1, 1, 'endFrame', 2 ** 53],
  ]) {
    const b = sheet();
    b.groups[i].sections[j][field] = value;
    const path = `b.groups[${i}].sections[${j}].${field}`;
    assert.throws(() => compareSheets(a, b, 30), error => error.message.includes(path));
  }
});

test('checks schedule shape, IDs and chapter boundary metadata', () => {
  const a = sheet();
  assert.throws(() => compareSheets(null, a, 30), /a:/);
  for (const frames of [0, -1, 1.5, Infinity, '30', 2 ** 53]) {
    assert.throws(() => compareSheets(a, { ...a, frames }, 30), /b\.frames/);
  }
  for (const groups of [null, [], Array(1)]) {
    assert.throws(() => compareSheets({ ...a, groups }, a, 30), /a\.groups/);
  }
  for (const patch of [{ id: ' ' }, { id: 'x' }, { from: 'b' }, { to: 'd' }, { sections: [] }]) {
    const b = sheet();
    Object.assign(b.groups[0], patch);
    assert.throws(() => compareSheets(a, b, 30), /b\.groups\[0\]/);
  }
});

test('checks fps and both timecodes against each sheet’s own frame boundaries', () => {
  const a = sheet();
  for (const fps of [0, -1, 29.97, NaN, Infinity, '30', 2 ** 31]) {
    assert.throws(() => compareSheets(a, a, fps), /fps/);
  }
  const b = sheet(undefined, { fps: 25 });
  assert.throws(() => compareSheets(a, b, 30), /b\.groups\[1\]\.endTime/);
  const stale = sheet();
  stale.groups[1].startTime = '00:00:00:14';
  assert.throws(() => compareSheets(stale, a, 30), /a\.groups\[1\]\.startTime/);
});
