import assert from 'node:assert/strict';
import test from 'node:test';
import { shortTimeline } from './short-timeline.mjs';
import { insertChapter } from './cut-master.mjs';
import { chapterSheet } from './film-sheet.mjs';

const original = [
  { id: 'sonnet-reader', title: 'Paper Moon', start: 0, end: 112 },
  { id: 'reply', title: 'Reply — Indigo', start: 112, end: 236 },
  { id: 'report-title', title: 'Lantern Walk', start: 236, end: 301 },
  { id: 'textbook', title: 'Last Light', start: 301, end: 353 },
];
const card = { id: 'ident', title: 'Series Card' };

function sheetAt(at) {
  const edited = insertChapter(original, at, 48, card);
  // chapterSheet prints mark IDs as titles. Keep the unique edit IDs separate.
  const marks = edited.map(({ title, start }) => ({ id: title, ms: Math.ceil(start * 1000 / 30) }));
  const durationMs = Math.floor(edited.at(-1).end * 1000 / 30);
  const sheet = chapterSheet(marks, durationMs, 30);
  assert.equal(sheet.frames, 353 + 48);
  assert.deepEqual(sheet.chapters, edited.map(({ title, start, end }) => ({ ids: [title], start, end })));
  return { edited, marks, durationMs, metadata: sheet.metadata };
}

test('a generic mid-chapter splice preserves the split section title in FFmetadata', () => {
  const { edited, marks, durationMs, metadata } = sheetAt(186);
  assert.equal(edited[3].id, 'reply-resume');
  assert.equal(edited[3].title, original[1].title);
  assert.deepEqual(marks.map(mark => mark.ms), [0, 3734, 6200, 7800, 9467, 11634]);
  assert.equal(durationMs, 13366);
  assert.deepEqual(metadata.split('[CHAPTER]\n'), [
    ';FFMETADATA1\n',
    'TIMEBASE=1/30\nSTART=0\nEND=112\ntitle=Paper Moon\n',
    'TIMEBASE=1/30\nSTART=112\nEND=186\ntitle=Reply — Indigo\n',
    'TIMEBASE=1/30\nSTART=186\nEND=234\ntitle=Series Card\n',
    'TIMEBASE=1/30\nSTART=234\nEND=284\ntitle=Reply — Indigo\n',
    'TIMEBASE=1/30\nSTART=284\nEND=349\ntitle=Lantern Walk\n',
    'TIMEBASE=1/30\nSTART=349\nEND=401\ntitle=Last Light\n',
  ]);
});

test('both fractional millisecond cases round card and resume marks up, not the duration', () => {
  for (const [at, cardMs, resumeMs] of [[187, 6234, 7834], [188, 6267, 7867]]) {
    const { marks, durationMs } = sheetAt(at);
    assert.equal(marks[2].ms, cardMs);
    assert.equal(marks[3].ms, resumeMs);
    assert.equal(durationMs, 13366);
  }
});

test('exact chapter and film boundaries add only the card, never a resume', () => {
  for (const [index, at] of [0, 112, 236, 301, 353].entries()) {
    const { edited } = sheetAt(at);
    const ids = original.map(chapter => chapter.id);
    ids.splice(index, 0, card.id);
    assert.deepEqual(edited.map(chapter => chapter.id), ids);
    assert.deepEqual(edited[index], { ...card, start: at, end: at + 48 });
  }
});

test('the short cut starts the series mark after the title and puts the assignment next', () => {
  const reader=sheetAt(301).edited.map(c=>c.id==='ident'?{...c,title:'Finisveld Story'}:c);
  const timing = {
    fps: 30,
    durationMs: 13366,
    holds: [{end: 1500}, {end: 6220}],
    marks: reader.map(({id, start}) => ({id, ms: Math.floor(start * 1000 / 30)})),
    titles: Object.fromEntries(reader.map(({id, title}) => [id, title])),
  };
  const {cut, frames, finalMarks, scoreMarks, sheet} = shortTimeline(timing);
  assert.equal(cut, 301);
  assert.equal(frames, 401);
  assert.equal(sheet.metadata, sheetAt(301).metadata.replace('Series Card', 'Finisveld Story'));
  assert.deepEqual(finalMarks.map(({id, ms}) => [id, ms]), [
    ['sonnet-reader', 0], ['reply', 3734], ['report-title', 7867], ['ident', 10034], ['textbook', 11634],
  ]);
  assert.deepEqual(scoreMarks,finalMarks);
  assert.deepEqual(shortTimeline({...timing, holds: []}).finalMarks, finalMarks);
  assert.throws(() => shortTimeline({...timing, marks: timing.marks.slice(0,-1)}));
});
