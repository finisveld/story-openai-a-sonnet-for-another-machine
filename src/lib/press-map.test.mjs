import assert from 'node:assert/strict';
import test from 'node:test';
import { spliceFrames } from './film-splice.mjs';
import { captionsVtt, mapCaptions, prioritizeMessages, titleCards } from './press-map.mjs';

const max = Number.MAX_SAFE_INTEGER;
const cue = (start, end, text) => ({ start, end, text });
const section = (start, end, title) => ({ start, end, title });

test('titleCards: short and repeated sections stay distinct with a 120-frame cap', () => {
  const sections = Object.freeze([
    section(-0, 1, '序'), section(1, 121, '序'), section(121, 400, '序'),
  ].map(Object.freeze));
  assert.deepEqual(titleCards(sections), [
    cue(0, 1, '序'), cue(1, 121, '序'), cue(121, 241, '序'),
  ]);
});

test('titleCards: blank titles leave gaps and custom limits preserve nonblank text', () => {
  assert.deepEqual(titleCards([]), []);
  const sections = [
    section(3, 10, 'A'), section(10, 20, ''), section(20, 50, ' \t\r\n　'),
    section(55, 60, ' B\nC '),
  ];
  assert.deepEqual(titleCards(sections, 3), [cue(3, 6, 'A'), cue(55, 58, ' B\nC ')]);
});

test('titleCards: rejects invalid limits, sections and titles without coercion', () => {
  for (const limit of [0, -1, 1.5, NaN, Infinity, '120', max + 1]) {
    assert.throws(() => titleCards([], limit), RangeError);
  }
  for (const entries of [null, {}, [null], new Array(1), [[]], [section(0, 1, 7)], [cue(0, 1, 'A')]]) {
    assert.throws(() => titleCards(entries), TypeError);
  }
});

test('titleCards: validation includes original spans even when capped or skipped', () => {
  for (const entries of [
    [section(-1, 1, 'A')], [section(0, 1.5, 'A')],
    [section(2, 2, '')], [section(3, 2, 'A')],
    [section(4, 6, 'A'), section(0, 1, 'B')],
    [section(0, 300, 'A'), section(200, 400, 'B')],
    [section(0, 20, ' '), section(19, 30, 'B')],
  ]) {
    assert.throws(() => titleCards(entries), RangeError);
  }
});

test('titleCards: caps before addition at the last safe exclusive endpoint', () => {
  const tail = [section(max - 1, max, '末帧')];
  assert.deepEqual(titleCards(tail), [cue(max - 1, max, '末帧')]);
  assert.deepEqual(titleCards(tail, max), [cue(max - 1, max, '末帧')]);
  assert.throws(() => titleCards([section(max - 1, max + 1, '末帧')], 1), RangeError);
});

test('titleCards → map: an exact boundary stops before the ident; an interior cut splits the card', () => {
  const cards = titleCards([section(10, 70, 'A'), section(70, 250, 'B')]);
  assert.deepEqual(mapCaptions(cards, 10, 250, 70, 48), [
    cue(0, 60, 'A'), cue(108, 228, 'B'),
  ]);
  assert.deepEqual(mapCaptions(cards, 10, 250, 100, 48), [
    cue(0, 60, 'A'), cue(60, 90, 'B'), cue(138, 228, 'B'),
  ]);
});

test('titleCards → map → VTT: stop at the first message and retain all nine full-length messages', () => {
  const messages = Array.from({ length: 9 }, (_, i) => cue(190 + i * 150, 340 + i * 150, `消息${i + 1}`));
  const [first, last] = titleCards([
    section(100, messages[0].start, '序 & 言'), section(messages.at(-1).end, 1940, '尾声'),
  ]);
  const mapped = mapCaptions([first, ...messages, last], 100, 1940, 190, 48);
  assert.deepEqual(mapped.slice(1, -1).map(m => m.end - m.start), Array(9).fill(150));
  const blocks = captionsVtt(mapped).trimEnd().split('\n\n');
  assert.equal(blocks.length, 12);
  assert.equal(blocks[0], 'WEBVTT');
  assert.equal(blocks[1], '00:00:00.000 --> 00:00:03.000\n序 &amp; 言');
  assert.deepEqual(blocks.slice(2, 11).map(block => block.split('\n')[1]), messages.map(m => m.text));
  assert.equal(blocks[2], '00:00:04.600 --> 00:00:09.600\n消息1');
  assert.equal(blocks[10], '00:00:44.600 --> 00:00:49.600\n消息9');
  assert.equal(blocks[11], '00:00:49.600 --> 00:00:53.600\n尾声');
});

test('prioritizeMessages: a same-frame message wins without leaving a title tail', () => {
  const text = '  第一条\r\n<原文> & -->  ';
  const cards = Object.freeze([cue(100, 220, '标题'), cue(220, 280, '保留')].map(Object.freeze));
  const messages = Object.freeze([Object.freeze(cue(100, 130, text))]);
  const merged = prioritizeMessages(cards, messages);
  assert.deepEqual(merged, [cue(100, 130, text), cue(220, 280, '保留')]);
  assert.notEqual(merged[0], messages[0]);
  assert.notEqual(merged[1], cards[1]);
});

test('prioritizeMessages: a message spanning three titles drops even one-frame overlaps', () => {
  const cards = [cue(0, 5, 'A'), cue(5, 9, 'B'), cue(9, 12, 'C'), cue(12, 16, 'D'), cue(16, 20, 'E')];
  assert.deepEqual(prioritizeMessages(cards, [cue(8, 13, '跨节')]), [
    cue(0, 5, 'A'), cue(8, 13, '跨节'), cue(16, 20, 'E'),
  ]);
});

test('prioritizeMessages: one title covering several messages disappears, touching cues survive', () => {
  const cards = [cue(2, 32, '长标题'), cue(32, 40, '相接'), cue(50, 55, '结尾')];
  const messages = [cue(0, 2, 'A'), cue(5, 9, 'B'), cue(9, 11, 'C'), cue(20, 32, 'D'), cue(40, 50, 'E')];
  assert.deepEqual(prioritizeMessages(cards, messages), [
    cue(0, 2, 'A'), cue(5, 9, 'B'), cue(9, 11, 'C'), cue(20, 32, 'D'),
    cue(32, 40, '相接'), cue(40, 50, 'E'), cue(50, 55, '结尾'),
  ]);
});

test('prioritizeMessages: either or both inputs may be empty', () => {
  const entries = [cue(0, 1, '首帧'), cue(max - 1, max, '末帧')];
  assert.deepEqual(prioritizeMessages([], []), []);
  assert.deepEqual(prioritizeMessages(entries, []), entries);
  assert.deepEqual(prioritizeMessages([], entries), entries);
});

test('prioritizeMessages: validates both lists, including discarded titles and unpaired tails', () => {
  const covering = [cue(0, 100, '整段')];
  for (const invalid of [
    [cue(-1, 1, 'A')], [cue(0, 1.5, 'A')], [cue(1, max + 1, 'A')],
    [cue(2, 2, 'A')], [cue(3, 2, 'A')],
    [cue(2, 10, 'A'), cue(9, 12, 'B')], [cue(8, 10, 'A'), cue(2, 4, 'B')],
    [cue(100, 110, 'A'), cue(110, 110, 'B')],
  ]) {
    assert.throws(() => prioritizeMessages(invalid, covering), RangeError);
    assert.throws(() => prioritizeMessages(covering, invalid), RangeError);
  }
  for (const invalid of [null, {}, [null], new Array(1), [cue(0, 1, 42)]]) {
    assert.throws(() => prioritizeMessages(invalid, []), TypeError);
    assert.throws(() => prioritizeMessages([], invalid), TypeError);
  }
});

test('prioritizeMessages → map → VTT: nine messages six seconds apart after a 48-frame ident', () => {
  const messages = Array.from({ length: 9 }, (_, i) => cue(100 + i * 180, 190 + i * 180, `消息${i + 1}`));
  const cards = titleCards([section(100, 280, '同帧标题'), section(280, 1720, '第二节')]);
  const merged = prioritizeMessages(cards, messages);
  assert.deepEqual(merged, messages);
  const mapped = mapCaptions(merged, 100, 1720, 100, 48);
  const blocks = captionsVtt(mapped).trimEnd().split('\n\n');
  assert.equal(blocks.length, 10);
  assert.equal(blocks[1], '00:00:01.600 --> 00:00:04.600\n消息1');
  assert.equal(blocks[2], '00:00:07.600 --> 00:00:10.600\n消息2');
  assert.equal(blocks[9], '00:00:49.600 --> 00:00:52.600\n消息9');
});

test('clips both ends, rebases, and splits only the cue crossing the ident', () => {
  const text = ' 第一行\n第二行 ';
  const cues = Object.freeze([
    cue(0, 9, 'before'), cue(10, 13, 'A'), cue(13, 21, text),
    cue(22, 27, 'C'), cue(27, 30, 'after'),
  ].map(Object.freeze));
  const mapped = mapCaptions(cues, 11, 25, 16, 3);
  assert.deepEqual(mapped, [
    cue(0, 2, 'A'), cue(2, 5, text), cue(8, 13, text), cue(14, 17, 'C'),
  ]);
});

test('touching half-open cues stay separate and neither covers the gap', () => {
  const cues = [cue(1, 10, 'before'), cue(10, 12, 'A'), cue(12, 15, 'A'), cue(15, 20, 'after')];
  assert.deepEqual(mapCaptions(cues, 10, 15, 12, 2), [cue(0, 2, 'A'), cue(4, 7, 'A')]);
  assert.deepEqual(mapCaptions(cues, 10, 15, 10, 2), [cue(2, 4, 'A'), cue(4, 7, 'A')]);
  assert.deepEqual(mapCaptions([], 10, 15, 12, 2), []);
});

test('outside or zero-length inserts neither move nor split cues', () => {
  const cues = [cue(1, 20, 'A')];
  for (const at of [3, 9, 10]) {
    assert.deepEqual(mapCaptions(cues, 4, 9, at, max), [cue(0, 5, 'A')]);
  }
  assert.deepEqual(mapCaptions(cues, 4, 9, 5, 0), [cue(0, 5, 'A')]);
});

test('identity cut returns fresh records and normalizes negative zero', () => {
  const cues = [cue(-0, 1, 'A')];
  const mapped = mapCaptions(cues, -0, 1, -0, -0);
  assert.deepEqual(mapped, [cue(0, 1, 'A')]);
  assert.notEqual(mapped, cues);
  assert.notEqual(mapped[0], cues[0]);
  assert.deepEqual(cues, [cue(-0, 1, 'A')]);
});

test('every output frame agrees with picture playback across small cuts', () => {
  const cues = [cue(0, 2, 'A'), cue(3, 6, 'B'), cue(6, 9, 'C')];
  function textAt(list, frame) {
    return list.find(c => c.start <= frame && frame < c.end)?.text;
  }
  for (let from = 0; from < 9; from++) {
    for (let to = from + 1; to <= 9; to++) {
      for (let at = from; at < to; at++) {
        const picture = spliceFrames(to - from, at - from, 2);
        const mapped = mapCaptions(cues, from, to, at, 2);
        for (let i = 0; i < picture.length; i++) {
          const { kind, frame } = picture.at(i);
          const expected = kind === 'ident' ? undefined : textAt(cues, from + frame);
          assert.equal(textAt(mapped, i), expected, `[${from}, ${to}) insert ${at}, output ${i}`);
        }
      }
    }
  }
});

test('bounds the local output length, not the absolute endpoint plus count', () => {
  assert.deepEqual(mapCaptions([cue(max - 12, max, 'A')], max - 10, max, max - 4, 7), [
    cue(0, 6, 'A'), cue(13, 17, 'A'),
  ]);
  assert.deepEqual(mapCaptions([cue(0, max, 'B')], 0, max - 1, max - 2, 1), [
    cue(0, max - 2, 'B'), cue(max - 1, max, 'B'),
  ]);
  assert.throws(() => mapCaptions([], 0, max, 0, 1), RangeError);
});

test('all frame arguments must be non-negative safe integers, even outside the cut', () => {
  for (const bad of [-1, 0.5, NaN, Infinity, '1', max + 1]) {
    assert.throws(() => mapCaptions([], bad, 3, 0, 0), RangeError);
    assert.throws(() => mapCaptions([], 0, bad, 0, 0), RangeError);
    assert.throws(() => mapCaptions([], 0, 3, bad, 0), RangeError);
    assert.throws(() => mapCaptions([], 1, 3, 0, bad), RangeError);
    assert.throws(() => mapCaptions([cue(bad, 3, 'A')], 4, 5, 0, 0), RangeError);
    assert.throws(() => mapCaptions([cue(0, bad, 'A')], 4, 5, 0, 0), RangeError);
  }
});

test('rejects empty or reversed cuts and invalid intervals before discarding cues', () => {
  assert.throws(() => mapCaptions([], 3, 3, 0, 0), RangeError);
  assert.throws(() => mapCaptions([], 4, 3, 0, 0), RangeError);
  for (const cues of [
    [cue(1, 1, 'empty')], [cue(2, 1, 'reversed')],
    [cue(0, 3, 'A'), cue(2, 4, 'overlap')],
    [cue(9, 10, 'A'), cue(7, 8, 'out of order')],
  ]) {
    assert.throws(() => mapCaptions(cues, 5, 6, 5, 1), RangeError);
  }
});

test('rejects malformed cue lists, records and text without coercion', () => {
  for (const cues of [null, {}, [null], new Array(1), [[]], [cue(0, 1, 42)]]) {
    assert.throws(() => mapCaptions(cues, 0, 2, 0, 1), TypeError);
    assert.throws(() => captionsVtt(cues), TypeError);
  }
});

test('WebVTT: a 48-frame gap leaves a split cue spanning the hour and its neighbor touching', () => {
  const cues = [cue(107950, 107953, '跨小时'), cue(107953, 107954, '下一句')];
  const mapped = mapCaptions(cues, 0, 108000, 107951, 48);
  assert.equal(captionsVtt(mapped),
    'WEBVTT\n\n' +
    '00:59:58.333 --> 00:59:58.367\n跨小时\n\n' +
    '00:59:59.967 --> 01:00:00.033\n跨小时\n\n' +
    '01:00:00.033 --> 01:00:00.067\n下一句\n\n');
});

test('WebVTT: adjacent single-frame cues after 48 frames use absolute rounding', () => {
  const cues = [cue(10, 11, 'A'), cue(11, 12, 'B'), cue(12, 13, 'C')];
  const mapped = mapCaptions(cues, 10, 13, 10, 48);
  assert.equal(captionsVtt(mapped, 30),
    'WEBVTT\n\n' +
    '00:00:01.600 --> 00:00:01.633\nA\n\n' +
    '00:00:01.633 --> 00:00:01.667\nB\n\n' +
    '00:00:01.667 --> 00:00:01.700\nC\n\n');
});

test('WebVTT: normalizes CRLF, CR and LF without turning blank lines into cue breaks', () => {
  const text = '\r\n  第一行  \r\n\r\n \t \r第二行\n第三行\n';
  const cues = Object.freeze([Object.freeze(cue(0, 30, text))]);
  assert.equal(captionsVtt(cues),
    'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n' +
    '&nbsp;\n  第一行  \n&nbsp;\n&nbsp;\n第二行\n第三行\n&nbsp;\n\n');
  assert.equal(cues[0].text, text);
});

test('WebVTT: markup, literal entities and timing-like lines remain plain text', () => {
  const text = '<i>A & B</i> &lt; &nbsp;\r\n\r\n00:00:01.000 --> 00:00:02.000';
  assert.equal(captionsVtt([cue(0, 1, text)]),
    'WEBVTT\n\n00:00:00.000 --> 00:00:00.033\n' +
    '&lt;i&gt;A &amp; B&lt;/i&gt; &amp;lt; &amp;nbsp;\n' +
    '&nbsp;\n00:00:01.000 --&gt; 00:00:02.000\n\n');
});

test('WebVTT: rejects entirely blank payloads and forbidden controls', () => {
  for (const text of ['', ' \r\n\t ', 'A\0B', 'A\bB', 'A\vB', 'A\fB', 'A\x1bB', 'A\x7fB', 'A\x85B', 'A\x9fB']) {
    assert.throws(() => captionsVtt([cue(0, 1, text)]), RangeError);
  }
});

test('WebVTT: empty list, half-up rounding, fractional rates and unbounded hour digits', () => {
  assert.equal(captionsVtt([]), 'WEBVTT\n\n');
  assert.equal(captionsVtt([cue(1, 3, 'A')], 16),
    'WEBVTT\n\n00:00:00.063 --> 00:00:00.188\nA\n\n');
  assert.equal(captionsVtt([cue(1, 2997, 'B')], 29.97),
    'WEBVTT\n\n00:00:00.033 --> 00:01:40.000\nB\n\n');
  assert.equal(captionsVtt([cue(max - 21, max - 20, 'C')], 1000),
    'WEBVTT\n\n2501999792:59:00.970 --> 2501999792:59:00.971\nC\n\n');
});

test('WebVTT: rejects invalid rates, unsafe or collapsed times and invalid input intervals', () => {
  for (const fps of [0, -1, NaN, Infinity, '30', null]) {
    assert.throws(() => captionsVtt([], fps), RangeError);
  }
  assert.throws(() => captionsVtt([cue(0, max, 'A')]), RangeError);
  assert.throws(() => captionsVtt([cue(0, 1, 'A')], 3000), RangeError);
  assert.throws(() => captionsVtt([cue(0, 1.5, 'A')]), RangeError);
  assert.throws(() => captionsVtt([cue(1, 1, 'A')]), RangeError);
  assert.throws(() => captionsVtt([cue(0, 2, 'A'), cue(1, 3, 'B')]), RangeError);
});
