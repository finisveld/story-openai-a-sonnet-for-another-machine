import test from 'node:test';
import assert from 'node:assert/strict';
import { compareVtt } from './text-roundtrip.mjs';

const track = (...blocks) => `WEBVTT\n\n${blocks.join('\n\n')}\n\n`;
const cue = (start, end, text) => `${start} --> ${end}\n${text}`;
const single = text => track(cue('00:00.000', '00:01.000', text));
const first = cue('00:00.000', '00:01.000', 'one');
const second = cue('00:01.000', '00:02.000', 'two');
const third = cue('00:02.000', '00:03.000', 'three');

test('optional tracks: absence is not a wildcard', () => {
  const empty = { expectedCount: 0, decodedCount: 0, issues: [] };
  assert.deepEqual(compareVtt(), empty);
  assert.deepEqual(compareVtt(null, track('NOTE generated\nno cues')), empty);
  assert.deepEqual(compareVtt('WEBVTT\n\n', '  '), empty);
  assert.deepEqual(compareVtt('\t\r\n', '\ufeffWEBVTT\r\n\r\n'), empty);
  assert.deepEqual(compareVtt(track(first), null), {
    expectedCount: 1, decodedCount: 0, issues: ['expected[0] missing decoded cue'],
  });
  assert.deepEqual(compareVtt('', track(first)), {
    expectedCount: 0, decodedCount: 1, issues: ['decoded[0] unexpected cue'],
  });
});

test('matching empty cues are still counted and rejected on each track', () => {
  const timing = '00:01.000 --> 00:02.000';
  for (const suffix of ['', '\n \t', '\n<b><i></i></b>', '\n<c.green>\t&nbsp;&#32;</c>']) {
    const both = track(first, timing + suffix, third);
    assert.deepEqual(compareVtt(both, both), {
      expectedCount: 3, decodedCount: 3, issues: ['expected[1] empty text', 'decoded[1] empty text'],
    });
  }
});

test('literal angle brackets survive; escaped styling is visible, not empty markup', () => {
  const escaped = single('1 &lt; 2 &gt; 0 &lt;chapter&gt;');
  assert.deepEqual(compareVtt(escaped, single('1 < 2 > 0 <chapter>')).issues, []);
  assert.deepEqual(compareVtt(escaped, single('1 2 0 chapter')).issues, ['cue[0] text mismatch']);
  assert.deepEqual(compareVtt(single('&lt;i&gt;&lt;/i&gt;'), single('<i></i>')).issues,
    ['decoded[0] empty text', 'cue[0] text mismatch']);
});

test('renaming an identifier to NOTE cannot hide a timed cue', () => {
  const plain = track(`chapter\n${first}`);
  for (const id of ['NOTE', 'NOTE chapter', 'NOTE-1']) {
    const renamed = track('NOTE actual comment\nnot a cue', `${id}\n${first}`);
    assert.deepEqual(compareVtt(plain, renamed), { expectedCount: 1, decodedCount: 1, issues: [] });
  }
  const empty = track('NOTE\n00:00.000 --> 00:01.000');
  assert.deepEqual(compareVtt(empty, empty), {
    expectedCount: 1, decodedCount: 1, issues: ['expected[0] empty text', 'decoded[0] empty text'],
  });
});

test('truncated and corrupt signatures are not absent tracks or cue text', () => {
  for (const header of ['W', '\ufeffWEBVT', 'WEBVTTx', '\tWEBVTT', '\ufeff\ufeffWEBVTT',
    'WEBVTT\ufeff', 'WEBVTT \0private']) {
    assert.deepEqual(compareVtt(header, header), {
      expectedCount: 0, decodedCount: 0,
      issues: ['expected[0] invalid WEBVTT header', 'decoded[0] invalid WEBVTT header'],
    });
  }
  assert.deepEqual(compareVtt(track(first), first), {
    expectedCount: 1, decodedCount: 1, issues: ['decoded[0] invalid WEBVTT header'],
  });
});

test('source and ffmpeg forms: IDs, notes, BOM, settings, CRLF, clocks, tags and wraps', () => {
  const source = [
    '\ufeffWEBVTT source\nKind: captions',
    'NOTE header\nmultiline comment',
    'intro\n00:00:00.000 --> 00:00:01.234 align:start\nFirst &amp; second\n&nbsp;\n&lt;3 🍂',
    'NOTE\nnot a cue',
    '42\n00:00:01.234 --> 00:00:02.334\n你好，世界！ Next',
  ].join('\n\n').replaceAll('\n', '\r\n');
  const decoded = track(
    cue('00:00.002', '00:01.232', '<v Host><i>First</i> &#38;\n<b>second</b> &lt;3 &#x1F342;</v>'),
    cue('00:01.236', '00:02.336', '<c.green><lang zh>你好&#xff0c;\n世界！</lang></c>\n<u>Next</u>'),
  );
  assert.deepEqual(compareVtt(source, decoded), { expectedCount: 2, decodedCount: 2, issues: [] });
});

test('wide hours, one-pass escapes, nonbreaking spaces and escaped arrows', () => {
  const wrap = text => track(cue('100:59:59.999', '101:00:00.001', text));
  const source = wrap('&quot;A&quot;&nbsp;&apos;B&apos; --&gt; &amp;lt;');
  const decoded = wrap(`"A"\t 'B' --> &#38;lt;`);
  assert.deepEqual(compareVtt(source, decoded).issues, []);
  assert.deepEqual(compareVtt(single('A --&gt; B'), single('A --> B')).issues, []);
});

test('visible differences are not normalized away or copied into diagnostics', () => {
  for (const [a, b] of [
    ['保密，内容。', '保密内容。'],
    ['保密，内容。', '保密,内容。'],
    ['Private', 'Private extra'],
    ['A B', 'AB'],
    ['Hello', 'hello'],
    ['&lt;i&gt;literal&lt;/i&gt;', '<i>literal</i>'],
    ['&amp;lt;', '&lt;'],
    ['<unknown>value', 'value'],
    ['&#x110000;', '\ufffd'],
  ]) {
    assert.deepEqual(compareVtt(single(a), single(b)).issues, ['cue[0] text mismatch']);
  }
  assert.deepEqual(compareVtt(single('private'), single('')).issues,
    ['decoded[0] empty text', 'cue[0] text mismatch']);
});

test('each clock has its own inclusive tolerance; zero means exact', () => {
  const source = track(second);
  const offset = (start, end, options) => compareVtt(source, track(cue(start, end, 'two')), options).issues;
  assert.deepEqual(offset('00:00.998', '00:02.002'), []);
  assert.deepEqual(offset('00:00.997', '00:02.002'), ['cue[0] start time drift']);
  assert.deepEqual(offset('00:01.002', '00:01.997'), ['cue[0] end time drift']);
  assert.deepEqual(offset('00:01.003', '00:01.997', { toleranceMs: 3 }), []);
  assert.deepEqual(offset('00:01.001', '00:01.999', { toleranceMs: 0 }),
    ['cue[0] start time drift', 'cue[0] end time drift']);
  for (const toleranceMs of [-1, NaN, Infinity, '2']) {
    assert.throws(() => compareVtt(source, source, { toleranceMs }), RangeError);
  }
});

test('film duration bounds both tracks, including exactly the allowed end tolerance', () => {
  const pair = track(first, second);
  const check = options => compareVtt(pair, pair, options).issues;
  assert.deepEqual(check({ durationMs: 2000, toleranceMs: 0 }), []);
  assert.deepEqual(check({ durationMs: 1998 }), []);
  assert.deepEqual(check({ durationMs: 1997.5, toleranceMs: 2.5 }), []);
  const overruns = ['expected[1] end exceeds film duration', 'decoded[1] end exceeds film duration'];
  assert.deepEqual(check({ durationMs: 1997 }), overruns);
  assert.deepEqual(check({ durationMs: 1999, toleranceMs: 0 }), overruns);

  // The two copies differ by only 1 ms, but just one fits the local film.
  const longer = track(first, cue('00:01.000', '00:02.001', 'two'));
  assert.deepEqual(compareVtt(pair, longer, { durationMs: 1998 }).issues, [overruns[1]]);
  assert.deepEqual(compareVtt(longer, pair, { durationMs: 1998 }).issues, [overruns[0]]);
});

const insertion = { excludedRanges: [{ startMs: 6200, endMs: 7800 }] };

test('touching an insertion is legal; 1 ms inside either edge is not', () => {
  const around = (end, start) => track(cue('00:06.000', end, 'before'), cue(start, '00:08.000', 'after'));
  const clear = around('00:06.200', '00:07.800');
  const inside = around('00:06.201', '00:07.799');
  assert.deepEqual(compareVtt(clear, clear, insertion).issues, []);
  assert.deepEqual(compareVtt(clear, inside, insertion).issues,
    ['decoded[0] overlaps excluded range[0]', 'decoded[1] overlaps excluded range[0]']);
  assert.deepEqual(compareVtt(inside, clear, insertion).issues,
    ['expected[0] overlaps excluded range[0]', 'expected[1] overlaps excluded range[0]']);
});

test('matching captions cannot lie inside, equal or span the entire insertion', () => {
  for (const [start, end] of [
    ['00:06.500', '00:06.501'],
    ['00:06.200', '00:07.800'],
    ['00:06.000', '00:08.000'],
  ]) {
    const both = track(cue(start, end, 'private'));
    assert.deepEqual(compareVtt(both, both, insertion).issues,
      ['expected[0] overlaps excluded range[0]', 'decoded[0] overlaps excluded range[0]']);
  }
});

test('adjacent exclusions at zero and later ranges also apply to unpaired cues', () => {
  const excludedRanges = Object.freeze([
    { startMs: 0, endMs: 500 }, { startMs: 500, endMs: 1000 }, { startMs: 2000, endMs: 2500 },
  ]);
  assert.deepEqual(compareVtt(track(second), track(first, second, third), {
    durationMs: 2500, excludedRanges,
  }).issues, [
    'decoded[0] overlaps excluded range[0]',
    'decoded[2] end exceeds film duration',
    'decoded[2] overlaps excluded range[2]',
    'decoded[0] unexpected cue',
    'decoded[2] unexpected cue',
  ]);
});

test('reordered cues are still checked against earlier exclusions', () => {
  const reversed = track(third, first);
  const excludedRanges = [{ startMs: 0, endMs: 1000 }];
  const { issues } = compareVtt(reversed, reversed, { excludedRanges });
  assert.ok(issues.includes('expected[1] overlaps excluded range[0]'));
  assert.ok(issues.includes('decoded[1] overlaps excluded range[0]'));
});

test('invalid film bounds and exclusions fail even without captions', () => {
  for (const durationMs of [0, -1, null, '2000', Infinity, NaN]) {
    assert.throws(() => compareVtt('', '', { durationMs }), /durationMs/);
  }
  const gap = { startMs: 10, endMs: 20 };
  for (const excludedRanges of [
    null, gap, [null], [[]], [{}], [{ startMs: -1, endMs: 1 }],
    [{ startMs: 1, endMs: 1 }], [{ startMs: 2, endMs: 1 }],
    [{ startMs: NaN, endMs: 1 }], [{ startMs: 0, endMs: Infinity }],
    [gap, { startMs: 19, endMs: 30 }], [gap, { startMs: 0, endMs: 5 }],
  ]) {
    assert.throws(() => compareVtt('', '', { excludedRanges }), /excludedRanges/);
  }
});

test('localizes a dropped or inserted middle cue without blaming the suffix', () => {
  const full = track(first, second, third);
  const short = track(first, cue('00:01.998', '00:03.000', 'three'));
  assert.deepEqual(compareVtt(full, short), {
    expectedCount: 3, decodedCount: 2, issues: ['expected[1] missing decoded cue'],
  });
  assert.deepEqual(compareVtt(short, full), {
    expectedCount: 2, decodedCount: 3, issues: ['decoded[1] unexpected cue'],
  });
});

test('does not sort reordered cues or treat swapped payloads as a set', () => {
  const source = track(first, second);
  const reversed = track(second, first);
  assert.ok(compareVtt(source, reversed).issues.includes('decoded[1] out of order'));
  assert.ok(compareVtt(reversed, source).issues.includes('expected[1] out of order'));
  const swapped = track(first.replace('one', 'two'), second.replace('two', 'one'));
  assert.deepEqual(compareVtt(source, swapped).issues, ['cue[0] text mismatch', 'cue[1] text mismatch']);
});

test('adjacency is legal; even one millisecond of overlap is not drift', () => {
  const adjacent = track(first, second);
  const overlap = track(first, cue('00:00.999', '00:02.000', 'two'));
  assert.deepEqual(compareVtt(adjacent, adjacent).issues, []);
  assert.deepEqual(compareVtt(adjacent, overlap).issues, ['decoded[1] overlap']);
  assert.deepEqual(compareVtt(overlap, adjacent).issues, ['expected[1] overlap']);
});

test('identical malformed clocks and non-positive ranges still fail on both sides', () => {
  for (const start of ['00:01.000', '00:02.000', '-00:00.100', '60:00.000', '00:60.000',
    '00:00.01', '999999999999:00:00.000', 'private']) {
    const bad = track(cue(start, '00:01.000', 'private'));
    assert.deepEqual(compareVtt(bad, bad).issues,
      ['expected[0] invalid time range', 'decoded[0] invalid time range']);
  }
});

test('malformed input is not silently treated as no captions', () => {
  assert.ok(compareVtt('', 'private').issues.includes('decoded[0] invalid WEBVTT header'));
  assert.deepEqual(compareVtt('', track('private id\nnot a timing line')).issues,
    ['decoded[0] missing or invalid cue timing']);
  const joined = track(`${first}\n${second}`);
  assert.ok(compareVtt(joined, joined).issues.includes('expected[0] missing cue separator'));
});
