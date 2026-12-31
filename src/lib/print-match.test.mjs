import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePrints, seriesIssues } from './print-match.mjs';

function fixture() {
  const parts = [
    {
      file: 'chapter-01.mp4', frames: 300,
      chapters: [
        { id: 'report-title', title: '题名', start: 0, end: 100 },
        { id: 'ident', title: '系列片头 🎬', start: 100, end: 148 },
        { id: 'textbook', title: '教科书', start: 148, end: 300 },
      ],
    },
    {
      file: 'chapter-02.mp4', frames: 210,
      chapters: [{ id: 'next', title: '第二章 — 日本語', start: 0, end: 210 }],
    },
    {
      file: 'chapter-03.mp4', frames: 90,
      chapters: [{ id: 'last', title: '结尾 / 終章', start: 0, end: 90 }],
    },
  ];
  const master = {
    frames: 600,
    chapters: [
      { id: 'report-title', title: '题名', start: 0, end: 100 },
      { id: 'ident', title: '系列片头 🎬', start: 100, end: 148 },
      { id: 'textbook', title: '教科书', start: 148, end: 300 },
      { id: 'next', title: '第二章 — 日本語', start: 300, end: 510 },
      { id: 'last', title: '结尾 / 終章', start: 510, end: 600 },
    ],
  };
  return { parts, master };
}

test('valid nine-chapter-style mapping returns every global chapter offset', () => {
  const { parts, master } = fixture();
  const result = comparePrints(parts, master);
  assert.deepEqual(result, { issues: [], offsets: [0, 100, 148, 300, 510] });
});

test('same total frame count does not hide compensating chapter-length errors', () => {
  const { parts, master } = fixture();
  parts[1].frames = 220;
  parts[1].chapters[0].end = 220;
  parts[2].frames = 80;
  parts[2].chapters[0].end = 80;
  const result = comparePrints(parts, master);
  assert.ok(result.issues.some(issue => /boundary mismatch/.test(issue)));
  assert.ok(!result.issues.some(issue => /Frame total mismatch/.test(issue)));
  assert.deepEqual(result.offsets, [0, 100, 148, 300, 520]);
});

test('an omitted chapter and segment is reported in sequence and total frames', () => {
  const { parts, master } = fixture();
  parts.splice(1, 1);
  const result = comparePrints(parts, master);
  assert.ok(result.issues.some(issue => /Missing chapter|Unexpected chapter/.test(issue)));
  assert.ok(result.issues.some(issue => /Frame total mismatch/.test(issue)));
});

test('ident must occur once in the first part and span exactly 48 frames', () => {
  const { parts, master } = fixture();
  parts[0].chapters.splice(2, 0, {
    id: 'ident', title: '系列片头 🎬', start: 148, end: 196,
  });
  parts[0].chapters[3].start = 196;
  const duplicate = comparePrints(parts, master);
  assert.ok(duplicate.issues.some(issue => /ident must occur exactly once/.test(issue)));

  const wrongLength = fixture();
  wrongLength.parts[0].chapters[1].end = 149;
  wrongLength.parts[0].chapters[2].start = 149;
  const length = comparePrints(wrongLength.parts, wrongLength.master);
  assert.ok(length.issues.some(issue => /ident must span exactly 48 frames/.test(issue)));

  const later = fixture();
  const ident = later.parts[0].chapters.splice(1, 1)[0];
  later.parts[1].chapters.push(ident);
  later.parts[1].chapters[0].start = 0;
  const misplaced = comparePrints(later.parts, later.master);
  assert.ok(misplaced.issues.some(issue => /ident must be in the first part/.test(issue)));
});

test('Unicode titles are compared exactly, not reduced to ASCII', () => {
  const { parts, master } = fixture();
  parts[1].chapters[0].title = '第二章 — 한국어';
  const result = comparePrints(parts, master);
  assert.ok(result.issues.some(issue => /title mismatch/.test(issue)));

  const valid = fixture();
  valid.master.chapters[3].title = '第二章 — 한국어';
  valid.parts[1].chapters[0].title = '第二章 — 한국어';
  assert.deepEqual(comparePrints(valid.parts, valid.master).issues, []);
});

test('a first-chapter post-ident drift is caught even when the local end is unchanged', () => {
  const { parts, master } = fixture();
  parts[0].chapters[2].start = 149;
  const result = comparePrints(parts, master);
  assert.ok(result.issues.some(issue => /not continuous/.test(issue)));
  assert.ok(result.issues.some(issue => /boundary mismatch/.test(issue)));
  assert.deepEqual(result.offsets, [0, 100, 149, 300, 510]);
});

test('comparison is pure and rejects non-integral timeline fields as issues', () => {
  const { parts, master } = fixture();
  parts[1].frames = 210.5;
  master.chapters[2].end = 148.5;
  const beforeParts = structuredClone(parts);
  const beforeMaster = structuredClone(master);
  const result = comparePrints(parts, master);
  assert.ok(result.issues.length > 0);
  assert.deepEqual(parts, beforeParts, 'comparison must not normalize parts');
  assert.deepEqual(master, beforeMaster, 'comparison must not normalize master');
});

test('malformed top-level values still return the stable result shape', () => {
  assert.deepEqual(comparePrints([], { frames: 1, chapters: [] }), {
    issues: [
      'parts must be a non-empty array',
      'master.chapters must be a non-empty array',
      'ident must occur exactly once; found 0',
    ],
    offsets: [],
  });
});

test('matching obsolete opening timelines and a one-frame shift both fail review', () => {
  const {parts, master} = fixture();
  assert.deepEqual(seriesIssues(master.chapters, 100), []);
  assert.match(seriesIssues(master.chapters, 99)[0], /first frame/);
  for (const chapters of [parts[0].chapters, master.chapters]) {
    chapters[0].id = 'reply';
    chapters[2].id = 'reply-resume';
  }
  assert.match(comparePrints(parts, master).issues[0], /report-title, ident, textbook/);
});
