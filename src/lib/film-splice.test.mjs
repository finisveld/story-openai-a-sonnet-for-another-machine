import assert from 'node:assert/strict';
import test from 'node:test';
import { spliceFrames } from './film-splice.mjs';

const MAX = Number.MAX_SAFE_INTEGER;
const source = (frame) => ({ kind: 'source', frame });
const ident = (frame) => ({ kind: 'ident', frame });

test('a middle splice shifts only the source frames at or after the cut', () => {
  const film = spliceFrames(5, 2, 3);
  assert.equal(film.length, 8);
  assert.deepEqual(film.at(1), source(1));
  assert.deepEqual(film.at(2), ident(0));
  assert.deepEqual(film.at(4), ident(2));
  assert.deepEqual(film.at(5), source(2));
  assert.deepEqual(film.at(7), source(4));
  assert.equal(film.output(1), 1);
  assert.equal(film.output(2), 5);
  assert.equal(film.output(4), 7);
});

test('prepending shifts every source frame; appending shifts none', () => {
  const head = spliceFrames(3, 0, 2);
  assert.equal(head.length, 5);
  assert.deepEqual(head.at(0), ident(0));
  assert.deepEqual(head.at(1), ident(1));
  assert.deepEqual(head.at(2), source(0));
  assert.equal(head.output(0), 2);
  assert.equal(head.output(2), 4);

  const tail = spliceFrames(3, 3, 2);
  assert.equal(tail.length, 5);
  assert.deepEqual(tail.at(2), source(2));
  assert.deepEqual(tail.at(3), ident(0));
  assert.deepEqual(tail.at(4), ident(1));
  assert.equal(tail.output(2), 2);
});

test('an empty source has no valid source frame, even with an ident', () => {
  const onlyIdent = spliceFrames(0, 0, 2);
  assert.equal(onlyIdent.length, 2);
  assert.deepEqual(onlyIdent.at(0), ident(0));
  assert.deepEqual(onlyIdent.at(1), ident(1));
  assert.throws(() => onlyIdent.output(0), RangeError);

  const empty = spliceFrames(0, 0, 0);
  assert.equal(empty.length, 0);
  assert.throws(() => empty.at(0), RangeError);
  assert.throws(() => empty.output(0), RangeError);
});

test('a zero-length ident leaves every frame unchanged at any cut', () => {
  for (let cut = 0; cut <= 3; cut++) {
    const film = spliceFrames(3, cut, 0);
    assert.equal(film.length, 3);
    for (let i = 0; i < 3; i++) {
      assert.deepEqual(film.at(i), source(i));
      assert.equal(film.output(i), i);
    }
  }
});

test('source frames round-trip across every cut in a short film', () => {
  for (let cut = 0; cut <= 5; cut++) {
    const film = spliceFrames(5, cut, 2);
    for (let i = 0; i < 5; i++) {
      assert.deepEqual(film.at(film.output(i)), source(i));
    }
  }
});

test('the maximum safe length is exact on both sides of the ident', () => {
  const film = spliceFrames(MAX - 2, MAX - 3, 2);
  assert.equal(film.length, MAX);
  assert.deepEqual(film.at(MAX - 4), source(MAX - 4));
  assert.deepEqual(film.at(MAX - 3), ident(0));
  assert.deepEqual(film.at(MAX - 2), ident(1));
  assert.deepEqual(film.at(MAX - 1), source(MAX - 3));
  assert.equal(film.output(MAX - 3), MAX - 1);
  assert.throws(() => film.at(MAX), RangeError);
  assert.deepEqual(spliceFrames(0, 0, MAX).at(MAX - 1), ident(MAX - 1));
  assert.equal(spliceFrames(MAX, MAX, 0).output(MAX - 1), MAX - 1);
});

test('rejects length overflow even when both lengths are safe', () => {
  assert.throws(() => spliceFrames(MAX, MAX, 1), RangeError);
  assert.throws(() => spliceFrames(1, 0, MAX), RangeError);
});

test('rejects cuts past the source and indices at either exclusive limit', () => {
  assert.throws(() => spliceFrames(0, 1, 0), RangeError);
  assert.throws(() => spliceFrames(3, 4, 1), RangeError);
  const film = spliceFrames(3, 1, 2);
  assert.throws(() => film.at(5), RangeError);
  assert.throws(() => film.output(3), RangeError);
});

test('all inputs require non-negative safe integers without coercion', () => {
  const film = spliceFrames(3, 1, 2);
  for (const bad of [-1, 0.5, NaN, Infinity, -Infinity, MAX + 1, '1', 1n, true, null, undefined]) {
    assert.throws(() => spliceFrames(bad, 0, 0), RangeError);
    assert.throws(() => spliceFrames(3, bad, 1), RangeError);
    assert.throws(() => spliceFrames(3, 1, bad), RangeError);
    assert.throws(() => film.at(bad), RangeError);
    assert.throws(() => film.output(bad), RangeError);
  }
  assert.deepEqual(film.at(-0), source(0));
  assert.equal(film.output(-0), 0);
});

import { chapterRanges, cutChapters, selectChapter } from './film-splice.mjs';

test('a single chapter includes the last partial frame without extending its time', () => {
  const marks = Object.freeze([Object.freeze({ id: 'full', ms: 0 })]);
  const chapters = cutChapters(marks, 1000.125, 24);
  const range = { startMs: 0, endMs: 1000.125, startFrame: 0, endFrame: 25 };
  assert.deepEqual(chapters, [{ id: 'full', ...range }]);
  assert.deepEqual(selectChapter(chapters, 'full', 'full'), range);
  assert.equal(cutChapters(marks, 1000, 24)[0].endFrame, 24);
  assert.equal(cutChapters(marks, Number.MIN_VALUE, 24)[0].endFrame, 1);
});

test('an exact playback timestamp and the next representable time cut different frames', () => {
  const hit = 1000 / 60;
  const after = hit + Number.EPSILON * hit;
  const end = 2000 / 60;
  const chapters = cutChapters([
    { id: 'before', ms: 0 },
    { id: 'hit', ms: hit },
    { id: 'after', ms: after },
  ], end, 60);
  assert.deepEqual(chapters, [
    { id: 'before', startMs: 0, endMs: hit, startFrame: 0, endFrame: 1 },
    { id: 'hit', startMs: hit, endMs: after, startFrame: 1, endFrame: 2 },
    { id: 'after', startMs: after, endMs: end, startFrame: 2, endFrame: 2 },
  ]);
});

function denseChapters() {
  return cutChapters([
    { id: 'intro', ms: 0 },
    { id: 'b', ms: 1.5 },
    { id: 'c', ms: 2 },
    { id: 'd', ms: 3 },
    { id: 'e', ms: 80.25 },
    { id: 'credits', ms: 120 },
  ], 121, 25);
}

test('shared frame boundaries preserve all chapters and inclusive selection uses absolute ends', () => {
  const chapters = denseChapters();
  assert.deepEqual(chapters.map(({ id, startFrame, endFrame }) => [id, startFrame, endFrame]), [
    ['intro', 0, 1], ['b', 1, 1], ['c', 1, 1], ['d', 1, 3], ['e', 3, 3], ['credits', 3, 4],
  ]);
  assert.deepEqual(selectChapter(chapters, 'b', 'c'), {
    startMs: 1.5, endMs: 3, startFrame: 1, endFrame: 1,
  });
  assert.deepEqual(selectChapter(chapters, 'b', 'd'), {
    startMs: 1.5, endMs: 80.25, startFrame: 1, endFrame: 3,
  });
  assert.deepEqual(selectChapter(chapters, 'credits', 'credits'), {
    startMs: 120, endMs: 121, startFrame: 3, endFrame: 4,
  });
});

test('long fractional-rate timelines use the first matching absolute frame at every cut', () => {
  const fps = 30000 / 1001;
  const times = [0, Number.MIN_VALUE, 1000 / fps, 123456789 * 1000 / fps, 200000012345.678];
  const durationMs = 200000012345.679;
  const marks = times.map((ms, i) => ({ id: `part-${i}`, ms }));
  const chapters = cutChapters(marks, durationMs, fps);
  assert.equal(chapters.length, marks.length);
  assert.ok(chapters.at(-1).endFrame > 2 ** 32);
  for (const [i, chapter] of chapters.entries()) {
    assert.equal(chapter.startMs, times[i]);
    assert.equal(chapter.endMs, times[i + 1] ?? durationMs);
    if (i > 0) assert.equal(chapter.startFrame, chapters[i - 1].endFrame);
    for (const [ms, frame] of [[chapter.startMs, chapter.startFrame], [chapter.endMs, chapter.endFrame]]) {
      assert.ok(Number.isSafeInteger(frame) && frame >= 0);
      assert.ok(frame * 1000 / fps >= ms);
      assert.ok(frame === 0 || (frame - 1) * 1000 / fps < ms);
    }
  }
});

test('accepts a safe exclusive limit at MAX but rejects unreachable frame limits', () => {
  const first = { id: 'first', ms: 0 };
  const chapters = cutChapters([first, { id: 'last', ms: MAX - 1 }], MAX, 1000);
  assert.deepEqual(selectChapter(chapters, 'last', 'last'), {
    startMs: MAX - 1, endMs: MAX, startFrame: MAX - 1, endFrame: MAX,
  });
  assert.throws(() => cutChapters([first], MAX + 1, 1000), RangeError);
  assert.throws(() => cutChapters([first], Number.MAX_VALUE, 24), RangeError);
  assert.throws(() => cutChapters([first], 1000, Number.MAX_VALUE), RangeError);
});

test('duration and frame rate must be positive finite numbers', () => {
  const marks = [{ id: 'one', ms: 0 }];
  for (const bad of [0, -1, NaN, Infinity, -Infinity, '25', null, undefined, 1n]) {
    assert.throws(() => cutChapters(marks, bad, 25), RangeError);
    assert.throws(() => cutChapters(marks, 100, bad), RangeError);
  }
});

test('rejects empty, malformed, duplicate and out-of-order chapter marks', () => {
  const first = { id: 'a', ms: 0 };
  for (const marks of [null, {}, [], Array(1), [null], [{}], [{ id: 'a', ms: 1 }]]) {
    assert.throws(() => cutChapters(marks, 100, 25));
  }
  for (const id of ['', '   ', null, 1, undefined, 'a']) {
    assert.throws(() => cutChapters([first, { id, ms: 1 }], 100, 25));
  }
  for (const ms of [-1, 0, 100, 101, NaN, Infinity, '1', null, undefined]) {
    assert.throws(() => cutChapters([first, { id: 'b', ms }], 100, 25), RangeError);
  }
  const reversed = [first, { id: 'b', ms: 50 }, { id: 'c', ms: 49.5 }];
  assert.throws(() => cutChapters(reversed, 100, 25), RangeError);
});

test('selection rejects unknown and reversed ids even when both chapters have no frames', () => {
  const chapters = denseChapters();
  for (const [from, to] of [
    ['c', 'b'], ['credits', 'intro'], ['missing', 'b'], ['b', 'missing'], [0, 1], ['intro', undefined],
  ]) {
    assert.throws(() => selectChapter(chapters, from, to), RangeError);
  }
});

test('selection rejects invalid, ambiguous or discontinuous chapter lists', () => {
  const [a, b] = cutChapters([{ id: 'a', ms: 0 }, { id: 'b', ms: 50 }], 100, 40);
  for (const chapters of [
    null, [], [null], [b, a], [a, { ...b, id: 'a' }],
    [a, { ...b, startMs: 51 }], [a, { ...b, startFrame: 3 }],
    [a, { ...b, endMs: 50 }], [a, { ...b, endFrame: 1 }],
    [a, { ...b, endFrame: MAX + 1 }], [a, { ...b, endFrame: 3.5 }],
  ]) {
    assert.throws(() => selectChapter(chapters, 'a', 'a'));
  }
});

test('the absolute chapter cut at frame 186 composes with two ident splices', () => {
  const chapters = cutChapters([{ id: 'intro', ms: 0 }, { id: 'main', ms: 7750 }], 10000, 24);
  const film = selectChapter(chapters, 'intro', 'main');
  const main = selectChapter(chapters, 'main', 'main');
  assert.equal(main.startFrame, 186);
  assert.equal(film.endFrame, 240);

  const first = spliceFrames(film.endFrame, main.startFrame, 12);
  const second = spliceFrames(first.length, first.output(main.startFrame), 24);
  assert.equal(second.length, 276);
  assert.deepEqual(first.at(186), ident(0));
  assert.deepEqual(second.at(198), ident(0));
  assert.equal(second.output(first.output(186)), 222);
  assert.deepEqual(second.at(222), source(198));
  assert.deepEqual(first.at(198), source(186));
});

test('batch ranges skip the prefix, use book order and include the final partial frame', () => {
  const chapters = cutChapters([
    { id: 'cover', ms: 0 },
    { id: 'preface', ms: 10 },
    { id: 'z', ms: 40.25 },
    { id: 'notes', ms: 100 },
    { id: 'a', ms: 160 },
    { id: '__proto__', ms: 200.125 },
    { id: 'coda', ms: 320.5 },
  ], 400.125, 25);
  const firstIds = Object.freeze(['z', 'a', '__proto__']);
  const ranges = chapterRanges(Object.freeze(chapters.map(Object.freeze)), firstIds);
  assert.deepEqual(ranges, [
    { from: 'z', to: 'notes', startFrame: 2, endFrame: 4, startMs: 40.25, endMs: 160 },
    { from: 'a', to: 'a', startFrame: 4, endFrame: 6, startMs: 160, endMs: 200.125 },
    { from: '__proto__', to: 'coda', startFrame: 6, endFrame: 11, startMs: 200.125, endMs: 400.125 },
  ]);
  for (const { from, to, ...interval } of ranges) {
    assert.deepEqual(interval, selectChapter(chapters, from, to));
  }
});

test('a single requested start can be the last section, even at the safe frame limit', () => {
  const chapters = cutChapters([
    { id: 'cover', ms: 0 }, { id: 'body', ms: 0.125 }, { id: 'last', ms: MAX - 1 },
  ], MAX, 1000);
  assert.deepEqual(chapterRanges(chapters, ['last']), [
    { from: 'last', to: 'last', startFrame: MAX - 1, endFrame: MAX, startMs: MAX - 1, endMs: MAX },
  ]);
  assert.deepEqual(chapterRanges(chapters, ['body']), [
    { from: 'body', to: 'last', startFrame: 1, endFrame: MAX, startMs: 0.125, endMs: MAX },
  ]);
});

test('zero-frame sections can start a group that contains later frames', () => {
  assert.deepEqual(chapterRanges(denseChapters(), ['b', 'e']), [
    { from: 'b', to: 'd', startFrame: 1, endFrame: 3, startMs: 1.5, endMs: 80.25 },
    { from: 'e', to: 'credits', startFrame: 3, endFrame: 4, startMs: 80.25, endMs: 121 },
  ]);
});

test('batch starts must be a non-empty list of valid non-first section ids', () => {
  const chapters = denseChapters();
  for (const invalid of [null, undefined, {}, 'd', []]) {
    assert.throws(() => chapterRanges(chapters, invalid), /firstIds must be a non-empty array/);
  }
  for (const invalid of [Array(1), [''], ['  '], [null], [1], ['d', undefined]]) {
    assert.throws(() => chapterRanges(chapters, invalid), TypeError);
  }
  assert.throws(() => chapterRanges(chapters, ['intro']), /first chapter/);
  assert.throws(() => chapterRanges(chapters, ['d', 'missing']), /Unknown chapter id.*missing/);
});

test('batch starts reject duplicates and reversals by section position, not by frame', () => {
  const chapters = denseChapters();
  assert.throws(() => chapterRanges(chapters, ['d', 'd']), /Duplicate.*d/);
  assert.throws(() => chapterRanges(chapters, ['d', 'credits', 'd']), /Duplicate.*d/);
  assert.throws(() => chapterRanges(chapters, ['credits', 'd']), /Out-of-order/);
  assert.throws(() => chapterRanges(chapters, ['c', 'b']), /Out-of-order/);
});

test('an empty frame group fails the batch at the beginning, middle or end', () => {
  const chapters = denseChapters();
  assert.throws(() => chapterRanges(chapters, ['b', 'd']), /Empty frame range from b to c/);
  assert.throws(() => chapterRanges(chapters, ['b', 'e', 'credits']), /Empty frame range from e to e/);
  const tail = cutChapters([
    { id: 'cover', ms: 0 }, { id: 'work', ms: 1 }, { id: 'tail', ms: 81 }, { id: 'end', ms: 99 },
  ], 100, 25);
  assert.throws(() => chapterRanges(tail, ['work', 'tail']), /Empty frame range from tail to end/);
  assert.deepEqual(chapterRanges(tail, ['work']), [
    { from: 'work', to: 'end', startFrame: 1, endFrame: 3, startMs: 1, endMs: 100 },
  ]);
});

test('batch validation catches missing or damaged sections even in the skipped prefix', () => {
  const [intro, b, c, d, e, credits] = denseChapters();
  assert.throws(() => chapterRanges([], ['credits']), /chapters must be a non-empty array/);
  assert.throws(() => chapterRanges([intro, c, d, e, credits], ['credits']), /contiguous/);
  assert.throws(() => chapterRanges([intro, { ...b, id: 'c' }, c, d, e, credits], ['credits']), /Duplicate/);
  assert.throws(() => chapterRanges([{ ...intro, endFrame: MAX + 1 }, b, c, d, e, credits], ['credits']), /endFrame/);
});
