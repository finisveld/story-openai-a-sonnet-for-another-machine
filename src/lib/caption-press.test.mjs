import assert from 'node:assert/strict';
import test from 'node:test';
import { asVtt, chapterCues, createScreenIndex, trimCues } from './caption-press.mjs';

test('serializes a complete film track with adjacent multilingual cues', () => {
  const entries = Object.freeze([
    Object.freeze({ start: 0, end: 1_005, text: '第一章：黎明 🌅\r\nالفجر' }),
    Object.freeze({ start: 1_005, end: 61_090, text: '列车进站 · Arrivée' }),
  ]);
  assert.equal(asVtt(entries),
    'WEBVTT\n\n' +
    '00:00:00.000 --> 00:00:01.005\n第一章：黎明 🌅\nالفجر\n\n' +
    '00:00:01.005 --> 00:01:01.090\n列车进站 · Arrivée\n\n');
});

test('keeps millisecond precision across the hour and beyond two hour digits', () => {
  assert.equal(asVtt([
    { start: 3_599_999, end: 3_600_000, text: 'A' },
    { start: 360_000_001, end: 363_723_004, text: 'B' },
  ]), 'WEBVTT\n\n' +
    '00:59:59.999 --> 01:00:00.000\nA\n\n' +
    '100:00:00.001 --> 101:02:03.004\nB\n\n');
});

test('treats tags, entities and arrows as literal text', () => {
  const text = '<b>A & B</b> --> &lt; &#10; → NOTEBOOK';
  assert.equal(asVtt([{ start: 0, end: 1, text }]),
    'WEBVTT\n\n00:00:00.000 --> 00:00:00.001\n' +
    '&lt;b&gt;A &amp; B&lt;/b&gt; --&gt; &amp;lt; &amp;#10; → NOTEBOOK\n\n');
});

test('preserves blank lines without allowing new blocks or cue timings', () => {
  const text = '\r\n开场\r\n\r\nNOTE comment\rSTYLE\n  REGION\u2028WEBVTT\u2029' +
    ' \t\n\n00:00:02.000 --> 00:00:03.000\nNOTEBOOK\r';
  const result = asVtt([{ start: 0, end: 1_000, text }]);
  assert.equal(result, 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n' +
    '&nbsp;\n开场\n&nbsp;\n&#78;OTE comment\n&#83;TYLE\n  &#82;EGION\n&#87;EBVTT\n' +
    '&nbsp;\n&nbsp;\n00:00:02.000 --&gt; 00:00:03.000\nNOTEBOOK\n&nbsp;\n\n');
  assert.equal(result.match(/-->/g).length, 1);
});

test('rejects invalid intervals and non-integer or unsafe milliseconds', () => {
  for (const [start, end] of [
    [-1, 1], [0, 0], [2, 1], [0.5, 1], [0, 1.5], [NaN, 1], [0, Infinity],
    ['0', 1], [0, '1'], [null, 1], [0, undefined], [0, Number.MAX_SAFE_INTEGER + 1],
  ]) {
    assert.throws(() => asVtt([{ start, end, text: 'A' }]), RangeError, `${start} to ${end}`);
  }
});

test('rejects overlap and reverse order rather than sorting cues', () => {
  const first = { start: 10, end: 20, text: 'A' };
  for (const [start, end] of [[19, 21], [10, 20], [0, 10]]) {
    assert.throws(() => asVtt([first, { start, end, text: 'B' }]), RangeError);
  }
});

test('rejects empty tracks, malformed entries and blank or invalid text', () => {
  assert.throws(() => asVtt([]), RangeError);
  for (const input of [null, {}, [null], [42], [[]], new Array(1)]) {
    assert.throws(() => asVtt(input), TypeError);
  }
  for (const text of ['', ' \t\r\n\u3000', 'A\0B', null, undefined, 123]) {
    assert.throws(() => asVtt([{ start: 0, end: 1, text }]), TypeError);
  }
});

test('trimCues clips both edges, preserves gaps and leaves literal text untouched', () => {
  const entries = Object.freeze([
    Object.freeze({ start: 45, end: 70, text: '甲 & 乙\r\n-->' }),
    Object.freeze({ start: 70, end: 80, text: 'سلام', id: 'original' }),
    Object.freeze({ start: 90, end: 170, text: 'Fin' }),
  ]);
  const result = trimCues(entries, 50, 150);
  assert.deepEqual(result, [
    { start: 0, end: 20, text: '甲 & 乙\r\n-->' },
    { start: 20, end: 30, text: 'سلام' },
    { start: 40, end: 100, text: 'Fin' },
  ]);
  assert.notEqual(result[1], entries[1]);
});

test('trimCues excludes touching cues and measures initial silence from the window', () => {
  const entries = [
    { start: 0, end: 10, text: 'before' },
    { start: 15, end: 16, text: 'inside' },
    { start: 20, end: 21, text: 'after' },
  ];
  assert.deepEqual(trimCues(entries, 10, 20), [{ start: 5, end: 6, text: 'inside' }]);
  assert.deepEqual(trimCues(entries, 10, 15), []);
  assert.deepEqual(trimCues([], 0, 1), []);
});

test('trimCues splits a spanning cue exactly across adjacent one-millisecond windows', () => {
  const last = Number.MAX_SAFE_INTEGER;
  const entries = [{ start: 0, end: last, text: 'A' }];
  const expected = [{ start: 0, end: 1, text: 'A' }];
  assert.deepEqual(trimCues(entries, last - 2, last - 1), expected);
  assert.deepEqual(trimCues(entries, last - 1, last), expected);
});

test('trimCues validates the window and the whole track, even outside the cut', () => {
  for (const [start, end] of [[-1, 2], [1, 1], [2, 1], [0.5, 2], [0, '2'], [0, Infinity]]) {
    assert.throws(() => trimCues([], start, end), RangeError);
  }
  const cue = { start: 30, end: 40, text: 'A' };
  for (const entries of [null, new Array(1), [{ ...cue, text: ' ' }], [cue, null]]) {
    assert.throws(() => trimCues(entries, 10, 20), TypeError);
  }
  for (const entries of [[cue, cue], [cue, { ...cue, start: 0, end: 1 }], [{ ...cue, end: 40.1 }]]) {
    assert.throws(() => trimCues(entries, 10, 20), RangeError);
  }
});

test('chapterCues sorts a copy and caps each cue by chapter end, next start and maxMs', () => {
  const chapters = Object.freeze([
    Object.freeze({ id: 'C', startMs: 20.25, endMs: 21.01 }),
    Object.freeze({ id: 'A', startMs: 0.2, endMs: 50 }),
    Object.freeze({ id: 'D', startMs: 22, endMs: 100 }),
    Object.freeze({ id: 'B', startMs: 4.5, endMs: 30 }),
  ]);
  const titles = Object.freeze({ A: '序', B: '旅', C: '帰', D: '終' });
  assert.deepEqual(chapterCues(chapters, titles, 7), [
    { start: 1, end: 5, text: '序' },
    { start: 5, end: 12, text: '旅' },
    { start: 21, end: 22, text: '帰' },
    { start: 22, end: 29, text: '終' },
  ]);
});

test('chapterCues orders rounding ties by raw time and ignores empty chapters completely', () => {
  const chapters = [
    { id: 'later', startMs: 4.9, endMs: 10.01 },
    { id: 'earlier', startMs: 4.1, endMs: 6.1 },
    { id: 'tiny', startMs: 8.1, endMs: 8.9 },
    { id: 'point', startMs: 10, endMs: 10 },
  ];
  assert.deepEqual(chapterCues(chapters, { later: 'B' }, 10), [{ start: 5, end: 11, text: 'B' }]);
  assert.deepEqual(chapterCues([], { unused: 'Title' }, 1), []);
});

test('chapterCues keeps a one-millisecond title at the safe integer boundary', () => {
  const last = Number.MAX_SAFE_INTEGER;
  assert.deepEqual(chapterCues([{ id: 1, startMs: last - 1, endMs: last }], { 1: 'Fin' }, last),
    [{ start: last - 1, end: last, text: 'Fin' }]);
});

test('chapterCues resolves prototype names only as own data in either dictionary form', () => {
  const ids = ['__proto__', 'prototype', 'constructor', 'toString', 'hasOwnProperty'];
  const chapters = ids.map((id, i) => ({ id, startMs: i, endMs: i + 1 }));
  const titles = Object.fromEntries(ids.map((id, i) => [id, `章 ${i}`]));
  const expected = ids.map((_, i) => ({ start: i, end: i + 1, text: `章 ${i}` }));
  assert.deepEqual(chapterCues(chapters, titles, 2), expected);
  assert.deepEqual(chapterCues(chapters, Object.assign(Object.create(null), titles), 2), expected);
  for (const chapter of chapters) {
    assert.throws(() => chapterCues([chapter], {}, 2), /Missing own title/);
  }
});

test('chapterCues rejects missing or invalid translations without invoking getters', () => {
  const chapters = [{ id: 'intro', startMs: 0, endMs: 1 }];
  const accessor = Object.defineProperty({}, 'intro', { get() { assert.fail('Unexpected title lookup'); } });
  for (const titles of [null, [], new Map(), Object.create({ intro: 'Inherited' }), {}, accessor]) {
    assert.throws(() => chapterCues(chapters, titles, 1), TypeError);
  }
  for (const intro of [undefined, 1, ' \t', 'Bad\0title']) {
    assert.throws(() => chapterCues(chapters, { intro }, 1), TypeError);
  }
});

test('chapterCues rejects invalid chapters, times and duration limits', () => {
  const titles = { A: 'Title' };
  for (const chapters of [null, {}, new Array(1), [null], [{ startMs: 0, endMs: 1 }]]) {
    assert.throws(() => chapterCues(chapters, titles, 1), TypeError);
  }
  for (const [startMs, endMs] of [
    [-0.1, 1], [1.9, 1.5], [NaN, 1], [0, Infinity], ['0', 1], [0, undefined], [0, 2 ** 53],
  ]) {
    assert.throws(() => chapterCues([{ id: 'A', startMs, endMs }], titles, 1), RangeError);
  }
  for (const maxMs of [0, -1, 0.5, '5', NaN, Infinity, 2 ** 53]) {
    assert.throws(() => chapterCues([], titles, maxMs), RangeError);
  }
});

test('chapterCues and trimCues feed asVtt in two languages with exactly one escaping pass', () => {
  const chapters = [
    { id: 'open', startMs: 3_599_999.5, endMs: 3_600_010 },
    { id: 'end', startMs: 3_600_003.5, endMs: 3_600_020 },
  ];
  const render = titles => asVtt(trimCues(chapterCues(chapters, titles, 10), 3_600_001, 3_600_006));
  assert.equal(render({ open: '风 & 雨', end: '终 -->' }),
    'WEBVTT\n\n00:00:00.000 --> 00:00:00.003\n风 &amp; 雨\n\n' +
    '00:00:00.003 --> 00:00:00.005\n终 --&gt;\n\n');
  assert.equal(render({ open: 'البداية', end: '<Fin>' }),
    'WEBVTT\n\n00:00:00.000 --> 00:00:00.003\nالبداية\n\n' +
    '00:00:00.003 --> 00:00:00.005\n&lt;Fin&gt;\n\n');
});

test('30 fps counterexample: ceiling a cut can put it after the first PTS of the next chapter', () => {
  const fps = 30;
  const frameMs = n => n * 1_000 / fps;
  const local = [
    { id: 'a', startMs: 0, endMs: frameMs(100) },
    { id: 'b', startMs: frameMs(100), endMs: frameMs(200) },
  ];
  const titles = { a: '甲 < 乙 & 丙', b: '第二节' };
  const cues = chapterCues(local, titles, 4_000);
  assert.equal(asVtt(cues),
    'WEBVTT\n\n00:00:00.000 --> 00:00:03.334\n甲 &lt; 乙 &amp; 丙\n\n' +
    '00:00:03.334 --> 00:00:06.667\n第二节\n\n');

  // Compare exact frame PTS to half-open cue times by cross multiplication, not browser paint time.
  const atFrame = n => cues
    .filter(({ start, end }) => start * fps <= n * 1_000 && n * 1_000 < end * fps)
    .map(({ text }) => text);
  assert.deepEqual([0, 99, 100, 101, 199, 200, 201].map(atFrame), [
    [titles.a], [titles.a], [titles.a], [titles.b], [titles.b], [titles.b], [],
  ]);
});

test('screen navigation uses frame 100 and 200 PTS, not the stored ceiling milliseconds', () => {
  const { at, seek } = createScreenIndex([
    { id: '序', ms: 0 },
    { id: 'river', ms: 3_334 },
    { id: '海', ms: 6_667 },
  ], 201);
  for (const [frame, before, current] of [[100, '序', 'river'], [200, 'river', '海']]) {
    const cut = frame / 30;
    assert.equal(seek(current), cut);
    assert.equal(at((frame - 1) / 30), before);
    assert.equal(at(cut - 1e-6), before);
    assert.equal(at(cut - 1e-12), current);
    assert.equal(at(cut), current);
    assert.equal(at(cut + 1e-12), current);
  }
  // A timeupdate listener can query in either direction, even outside the media range.
  assert.deepEqual([1e10, 201 / 30, 7, 4, 0, -1, 100 / 30].map(at),
    ['海', '海', '海', 'river', '序', '序', 'river']);
});

test('screen navigation handles paused Chrome currentTime floored to microseconds after seek', () => {
  const { at, seek } = createScreenIndex([
    { id: 'intro', ms: 0 },
    { id: 'river', ms: 3_334 },
    { id: 'reply', ms: 6_667 },
    { id: 'report-title', ms: 9_434 },
  ], 300);
  const readBack = seconds => Math.floor(seconds * 1_000_000) / 1_000_000;
  for (const [frame, before, current, observed] of [
    [100, 'intro', 'river', 3.333333],
    [200, 'river', 'reply', 6.666666],
    [283, 'reply', 'report-title', 9.433333],
  ]) {
    const cut = seek(current);
    assert.equal(cut, frame / 30);
    assert.equal(readBack(cut), observed);
    assert.equal(at(observed), current);
    assert.equal(at(cut - 1e-6), before);
    assert.equal(at(cut - 1.001e-6), before);
    assert.equal(at(observed - 1e-6), before);
  }

  // Walk backwards across the same cuts, including the neighboring frame starts.
  const frames = [284, 283, 282, 201, 200, 199, 101, 100, 99];
  assert.deepEqual(frames.map(n => at(readBack(n / 30))), [
    'report-title', 'report-title', 'reply', 'reply', 'reply', 'river', 'river', 'river', 'intro',
  ]);
});

test('a cut on an exact microsecond does not consume the previous clock tick', () => {
  const { at } = createScreenIndex([{ id: 'a', ms: 0 }, { id: 'b', ms: 3_300 }], 101);
  assert.equal(at(3.299999), 'a');
  assert.equal(at(3.3 - 1e-12), 'b');
  assert.equal(at(3.3), 'b');
});

test('ident keeps the preceding book section active without moving either seek point', () => {
  const index = createScreenIndex([
    { id: 'intro', ms: 0 },
    { id: 'left', ms: 3_334 },
    { id: 'ident', ms: 5_000 },
    { id: 'right', ms: 6_667 },
  ], 240);
  assert.deepEqual([99, 100, 149, 150, 199, 200, 150, 99].map(n => index.at(n / 30)),
    ['intro', 'left', 'left', 'left', 'left', 'right', 'left', 'intro']);
  assert.equal(index.seek('ident'), 5);
  assert.equal(index.at(index.seek('ident')), 'left');

  // Simulate assigning the returned seconds to a media element, without a DOM.
  const video = { currentTime: 0 };
  for (const [id, frame] of [['right', 200], ['left', 100], ['intro', 0]]) {
    video.currentTime = index.seek(id);
    assert.equal(video.currentTime, frame / 30);
    assert.equal(index.at(video.currentTime), id);
  }
});

test('consecutive one-frame sections round-trip across frame rates without early switching', () => {
  for (const fps of [24, 29.97, 30, 60, 1_000]) {
    const marks = Array.from({ length: 241 }, (_, n) => ({ id: `p${n}`, ms: Math.ceil(n * 1_000 / fps) }));
    const { at, seek } = createScreenIndex(marks, marks.length, fps);
    for (let n = marks.length - 1; n >= 0; n--) {
      const id = marks[n].id;
      assert.equal(seek(id), n / fps);
      assert.equal(at(n / fps), id);
      assert.equal(at((n + 0.99) / fps), id);
    }
  }
});

test('screen index snapshots marks, including prototype-like names and a single-frame film', () => {
  const marks = [{ id: '__proto__', ms: 0 }, { id: 'constructor', ms: 34 }];
  const { at, seek } = createScreenIndex(marks, 2);
  marks[0].id = 'changed';
  marks[1].ms = 0;
  marks.pop();
  assert.equal(at(0), '__proto__');
  assert.equal(seek('__proto__'), 0);
  assert.equal(at(1 / 30), 'constructor');
  assert.equal(seek('constructor'), 1 / 30);
  const single = createScreenIndex([{ id: 'only', ms: 0 }], 1);
  assert.deepEqual([-1, 0, 1].map(single.at), ['only', 'only', 'only']);
});

test('screen marks must be ordered, unambiguous and inside the film on the ceiling grid', () => {
  const first = { id: 'a', ms: 0 };
  const insert = { id: 'ident', ms: 34 };
  const last = { id: 'b', ms: 100 };
  for (const marks of [
    [], [last], [first, { id: 'b', ms: 0 }], [first, last, { id: 'c', ms: 67 }],
    [first, { id: 'a', ms: 34 }], [{ id: 'ident', ms: 0 }, last], [first, insert],
    [first, insert, { id: 'ident', ms: 67 }, last],
  ]) {
    assert.throws(() => createScreenIndex(marks, 201), RangeError);
  }
  for (const ms of [-1, 0.5, 33, 3_333, 3_335, 6_700, 7_000, '34', Infinity, NaN, 2 ** 53]) {
    assert.throws(() => createScreenIndex([first, { id: 'b', ms }], 201), RangeError);
  }
});

test('screen index rejects malformed inputs, invalid playback times and unknown seek targets', () => {
  const marks = [{ id: 'start', ms: 0 }];
  for (const input of [null, {}, [null], new Array(1), [{}], [Object.create(marks[0])]]) {
    assert.throws(() => createScreenIndex(input, 1), TypeError);
  }
  for (const id of [null, 1, '', ' ', 'a\0b', ' a']) {
    assert.throws(() => createScreenIndex([{ id, ms: 0 }], 1), TypeError);
  }
  for (const frames of [0, -1, 1.5, 2 ** 53, '1', NaN, Infinity]) {
    assert.throws(() => createScreenIndex(marks, frames), RangeError);
  }
  for (const fps of [0, -1, 1_001, '30', NaN, Infinity, Number.MIN_VALUE]) {
    assert.throws(() => createScreenIndex(marks, 1, fps), RangeError);
  }
  const { at, seek } = createScreenIndex(marks, 1);
  for (const time of [null, undefined, '0', NaN, Infinity, -Infinity]) {
    assert.throws(() => at(time), TypeError);
  }
  for (const id of ['missing', 'toString', null, 0]) {
    assert.throws(() => seek(id), RangeError);
  }
});
