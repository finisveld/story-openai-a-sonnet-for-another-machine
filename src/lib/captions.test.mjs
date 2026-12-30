import assert from 'node:assert/strict';
import test from 'node:test';
import { captionAt, compileTracks, srt, webVtt } from './captions.mjs';

const adjacent = Object.freeze([
  Object.freeze({ start: 0, end: 1, text: '雨停了。\nRain stops.' }),
  Object.freeze({ start: 1, end: 2, text: '檐下，水珠落地。' }),
]);

test('captionAt keeps the original text and half-open frame intervals', () => {
  assert.equal(captionAt(adjacent, 0), adjacent[0].text);
  assert.equal(captionAt(adjacent, 1), adjacent[1].text);
  assert.equal(captionAt(adjacent, 2), '');
  assert.equal(captionAt([], 0), '');
});

test('compileTracks follows the supplied language order without mutating or escaping input', () => {
  const locales = Object.freeze(['fr', 'zh-Hans', 'en']);
  const rows = Object.freeze([
    Object.freeze([0, 2, 'Brume', '晨雾。', 'Mist']),
    Object.freeze([2, 5, 'Vent léger', '轻风，\r\n风速 < 3。', 'Wind & mist']),
  ]);
  const tracks = compileTracks(rows, locales, 5);
  assert.deepEqual(Object.keys(tracks), locales);
  assert.deepEqual(tracks['zh-Hans'], [
    { start: 0, end: 2, text: '晨雾。' },
    { start: 2, end: 5, text: '轻风，\r\n风速 < 3。' },
  ]);
  assert.equal(captionAt(tracks.fr, 2), 'Vent léger');
  assert.equal(captionAt(tracks.en, 4), 'Wind & mist');
  assert.ok(webVtt(tracks['zh-Hans'], 24).endsWith('轻风，\n风速 &lt; 3。\n\n'));
  assert.ok(srt(tracks.en, 24).endsWith('Wind &amp; mist\n\n'));

  const reordered = rows.map(([start, end, fr, zh, en]) => [start, end, en, fr, zh]);
  const other = compileTracks(reordered, ['en', 'fr', 'zh-Hans'], 5);
  for (const locale of locales) assert.deepEqual(other[locale], tracks[locale]);
});

test('compiled tracks cover the last frame at three hours and at an odd frame count', () => {
  for (const [totalFrames, fps, lastTiming] of [
    [323676, 29.97, '02:59:59.967 --> 03:00:00.000'],
    [101, 24, '00:00:04.167 --> 00:00:04.208'],
  ]) {
    const locales = ['zh', 'en'];
    const rows = [[0, totalFrames - 1, '晨光', 'Dawn'], [totalFrames - 1, totalFrames, '暮色', 'Dusk']];
    const tracks = compileTracks(rows, locales, totalFrames);
    for (const [i, locale] of locales.entries()) {
      const cues = tracks[locale];
      const text = rows[1][i + 2];
      assert.equal(captionAt(cues, totalFrames - 1), text);
      assert.equal(captionAt(cues, totalFrames), '');
      assert.ok(webVtt(cues, fps).endsWith(`${lastTiming}\n${text}\n\n`));
      assert.ok(srt(cues, fps).endsWith(`2\n${lastTiming.replace(/\./g, ',')}\n${text}\n\n`));
    }
    for (const actual of [totalFrames - 1, totalFrames + 1]) {
      assert.throws(() => compileTracks(rows, locales, actual), /rows\[1\].*totalFrames/);
    }
  }
});

test('compileTracks rejects missing or duplicate locale names', () => {
  const rows = [[0, 1, '雾', 'Mist']];
  for (const locales of [null, 'zh', [], new Array(2), ['zh', null], ['zh', ''], ['zh', '　']]) {
    assert.throws(() => compileTracks(rows, locales, 1), /locales/);
  }
  for (const duplicate of ['en', 'EN']) {
    assert.throws(() => compileTracks(rows, ['en', duplicate], 1), /locales\[1\].*duplicate/);
  }
});

test('compileTracks locates malformed rows and missing or invalid translations', () => {
  const compile = rows => compileTracks(rows, ['zh', 'en'], 2);
  const first = [0, 1, '雾', 'Mist'];
  for (const rows of [null, {}, [], new Array(1), [first, null]]) {
    assert.throws(() => compile(rows), /rows/);
  }
  for (const row of [[], [1, 2, '雨'], [1, 2, '雨', 'Rain', 'Pluie']]) {
    assert.throws(() => compile([first, row]), /rows\[1\].*columns/);
  }
  for (const text of [undefined, null, 0, '', ' \r\n　', '\u0085', 'a\0b', '\ud800']) {
    assert.throws(() => compile([first, [1, 2, '雨', text]]), /rows\[1\].*\(en\)/);
  }
  assert.throws(() => compile([first, [1, 2, , 'Rain']]), /rows\[1\].*\(zh\)/);
});

test('compileTracks requires valid frame counts and gapless coverage from frame zero', () => {
  for (const count of [undefined, null, '5', 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => compileTracks([[0, 5, '风']], ['zh'], count), /totalFrames/);
  }
  const compile = spans => compileTracks(spans.map(([s, e]) => [s, e, '风']), ['zh'], 5);
  for (const span of [[-1, 5], [0, 0], [2, 1], ['0', 5], [0.5, 5], [0, 4.5], [NaN, 5], [0, Infinity]]) {
    assert.throws(() => compile([span]), /rows\[0\].*frames/);
  }
  assert.throws(() => compile([[1, 5]]), /rows\[0\].*gap/);
  assert.throws(() => compile([[0, 2], [3, 5]]), /rows\[1\].*gap/);
  assert.throws(() => compile([[0, 3], [2, 5]]), /rows\[1\].*overlap/);
});

test('WebVTT uses a header, dot milliseconds and a shared rounded boundary', () => {
  assert.equal(webVtt(adjacent, 24),
    'WEBVTT\n\n' +
    '00:00:00.000 --> 00:00:00.042\n雨停了。\nRain stops.\n\n' +
    '00:00:00.042 --> 00:00:00.083\n檐下，水珠落地。\n\n');
});

test('SRT numbers blocks from one and uses comma milliseconds', () => {
  assert.equal(srt(adjacent, 60),
    '1\n00:00:00,000 --> 00:00:00,017\n雨停了。\nRain stops.\n\n' +
    '2\n00:00:00,017 --> 00:00:00,033\n檐下，水珠落地。\n\n');
});

test('empty tracks have no phantom cue', () => {
  assert.equal(webVtt([], 30), 'WEBVTT\n\n');
  assert.equal(srt([], 30), '');
});

test('absolute times near three hours use the supplied rate, not a rounded frame length', () => {
  for (const [fps, end, from, to] of [
    [24, 259200, '02:59:59.958', '03:00:00.000'],
    [30, 324000, '02:59:59.967', '03:00:00.000'],
    [60, 648000, '02:59:59.983', '03:00:00.000'],
    [29.97, 323676, '02:59:59.967', '03:00:00.000'],
    [30000 / 1001, 323676, '02:59:59.956', '02:59:59.989'],
  ]) {
    const tail = [{ start: end - 1, end, text: '夜灯亮起。' }];
    assert.equal(webVtt(tail, fps), `WEBVTT\n\n${from} --> ${to}\n夜灯亮起。\n\n`);
    assert.equal(srt(tail, fps), `1\n${from.replace('.', ',')} --> ${to.replace('.', ',')}\n夜灯亮起。\n\n`);
  }
});

test('blank lines, markup and timing-like text cannot split a cue', () => {
  const text = '\r\n　\r\n  <b>灯</b> & 海面。🏮\rWind > 2\r\n \t\r\n\r\n' +
    '2\n00:00:05.000 --> 00:00:06.000\u2028雾散了。\n \n';
  const cues = [{ start: 0, end: 30, text }];
  const payload = '  &lt;b&gt;灯&lt;/b&gt; &amp; 海面。🏮\nWind &gt; 2\n' +
    '2\n00:00:05.000 --&gt; 00:00:06.000\n雾散了。\n\n';
  assert.equal(webVtt(cues, 30), 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n' + payload);
  assert.equal(srt(cues, 30), '1\n00:00:00,000 --> 00:00:01,000\n' + payload);
  assert.equal(captionAt(cues, 0), text);
});

for (const encode of [webVtt, srt]) {
  test(`${encode.name} rejects invalid rates and unrepresentable intervals`, () => {
    for (const fps of [undefined, null, '30', 0, -1, NaN, Infinity]) {
      assert.throws(() => encode([], fps), /fps/);
    }
    assert.throws(() => encode(adjacent, 3000), /millisecond/);
    assert.throws(() => encode(adjacent, Number.MIN_VALUE), /millisecond/);
  });

  test(`${encode.name} rejects invalid cues, including overlap and reversed order`, () => {
    const cue = { start: 2, end: 4, text: 'Sea mist' };
    for (const input of [null, {}, [null], new Array(1), [{}]]) {
      assert.throws(() => encode(input, 30), /cues/);
    }
    for (const change of [
      { start: -1 }, { start: 1.5 }, { start: '1' }, { start: NaN },
      { end: 2 }, { end: 1 }, { end: 4.5 }, { end: Infinity },
      { end: Number.MAX_SAFE_INTEGER + 1 },
      { text: null }, { text: '' }, { text: ' \r\n　' }, { text: 'a\0b' }, { text: '\ud800' },
    ]) {
      assert.throws(() => encode([{ ...cue, ...change }], 30), /cues\[0\]/);
    }
    assert.throws(() => encode([cue, { ...cue, start: 3, end: 5 }], 30), /overlap/);
    assert.throws(() => encode([cue, { ...cue, start: 0, end: 2 }], 30), /order/);
  });
}
