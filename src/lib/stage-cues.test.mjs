import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createReelClock } from './stage-cues.mjs';

const sections = [
  { id: 'intro', start: 28, end: 30 },
  { id: 'title', start: 30, end: 31 },
  { id: 'main', start: 31, end: 95 },
];
const max = Number.MAX_SAFE_INTEGER;
const full = [{ id: 'all', start: 0, end: max }];

test('default 30 fps uses absolute frames and half-open sections, even for one frame', () => {
  const clock = createReelClock(sections);
  assert.equal(clock.format(28), '00:00:00:28');
  assert.equal(clock.parse('00:00:01:00'), 30);
  assert.equal(clock.format(94), '00:00:03:04');
  for (const { id, start, end } of sections) {
    for (let frame = start; frame < end; frame++) {
      assert.equal(clock.parse(clock.format(frame)), frame);
      assert.equal(clock.resolve(clock.describe(frame)), frame);
      assert.deepEqual(clock.at(frame), { id, offset: frame - start });
    }
  }
});

test('advance goes to the adjacent start, not the current start or a wraparound', () => {
  const clock = createReelClock(sections);
  assert.equal(clock.advance(29, -1), null);
  assert.equal(clock.advance(29, 'next'), 30);
  assert.equal(clock.advance(30, -1), 28);
  assert.equal(clock.advance(30, 1), 31);
  assert.equal(clock.advance(31, 'prev'), 30);
  assert.equal(clock.advance(94, -1), 30);
  assert.equal(clock.advance(31, 1), null);
  for (const direction of [0, 2, -2, 0.5, '1', 'forward', true, null, undefined]) {
    assert.throws(() => clock.advance(30, direction), RangeError);
  }
});

test('validated section data is independent of later edits; frame zero is not null', () => {
  const source = [{ id: 'a', start: -0, end: 1 }, { id: 'b', start: 1, end: 2 }];
  const clock = createReelClock(source);
  source[0].id = 'changed';
  source[0].end = 2;
  source.pop();
  assert.deepEqual(clock.at(-0), { id: 'a', offset: 0 });
  assert.deepEqual(clock.at(1), { id: 'b', offset: 0 });
  assert.equal(clock.advance(1, -1), 0);
  assert.equal(clock.resolve('#a'), 0);
  assert.equal(clock.describe(1), '#b');
  assert.throws(() => clock.resolve('#changed'), RangeError);
});

test('24 fps carries every label without dropping frames or wrapping hours', () => {
  const clock = createReelClock(full, 24);
  for (const [frame, code] of [
    [0, '00:00:00:00'],
    [23, '00:00:00:23'],
    [24, '00:00:01:00'],
    [60 * 24 - 1, '00:00:59:23'],
    [60 * 24, '00:01:00:00'],
    [3600 * 24, '01:00:00:00'],
    [24 * 3600 * 24, '24:00:00:00'],
    [25 * 3600 * 24, '25:00:00:00'],
    [(100 * 3600 + 123) * 24 + 4, '100:02:03:04'],
  ]) {
    assert.equal(clock.format(frame), code);
    assert.equal(clock.parse(code), frame);
  }
  assert.equal(clock.advance(23, 1), null);
  assert.equal(clock.advance(23, -1), null);
});

test('strict non-drop labels and the two-digit FF limit', () => {
  const clock = createReelClock(full, 24);
  for (const value of [null, 0, undefined, ['00:00:00:00']]) {
    assert.throws(() => clock.parse(value), TypeError);
  }
  for (const code of [
    '', '0:00:00:00', '000:00:00:00', '00:0:00:00', '00:00:0:00', '00:00:00:0',
    '00:00:00:000', '00:00:00;00', '00:00:00.01', '00:00:00', '-1:00:00:00',
    ' 00:00:00:00', '00:00:00:00 ', '00:00:00:00\n', '00:60:00:00',
    '00:00:60:00', '00:00:00:24',
  ]) {
    assert.throws(() => clock.parse(code), RangeError, code);
  }
  assert.equal(createReelClock(full, 100).parse('00:00:00:99'), 99);
  assert.throws(() => createReelClock(full, 1).parse('00:00:00:01'), RangeError);
  for (const fps of [0, -1, 29.97, 101, NaN, Infinity, '30', null]) {
    assert.throws(() => createReelClock(full, fps), RangeError);
  }
});

test('all operations reject invalid or out-of-reel frames, including the exclusive end', () => {
  const clock = createReelClock(sections);
  for (const frame of [-1, 27, 95, 96, 30.5, NaN, Infinity, max + 1, '30', null]) {
    assert.throws(() => clock.format(frame), RangeError);
    assert.throws(() => clock.describe(frame), RangeError);
    assert.throws(() => clock.at(frame), RangeError);
    assert.throws(() => clock.advance(frame, 1), RangeError);
  }
  assert.throws(() => clock.parse('00:00:00:27'), RangeError);
  assert.throws(() => clock.parse('00:00:03:05'), RangeError);
});

test('the last representable reel frame stays exact; overflowing fields are rejected', () => {
  const tail = [{ id: 'tail', start: max - 2, end: max }];
  for (const [fps, code] of [
    [1, '2501999792983:36:30:00'],
    [30, '83399993099:27:13:00'],
    [100, '25019997929:50:09:90'],
  ]) {
    const clock = createReelClock(tail, fps);
    assert.equal(clock.format(max - 1), code);
    assert.equal(clock.parse(code), max - 1);
    assert.deepEqual(clock.at(max - 1), { id: 'tail', offset: 1 });
  }
  const clock = createReelClock(full);
  assert.throws(() => clock.parse('83399993099:27:13:01'), RangeError); // exclusive end
  assert.throws(() => clock.parse('83399993099:27:13:02'), RangeError); // frame overflow
  assert.throws(() => clock.parse('2501999792983:36:32:00'), RangeError); // second overflow
  assert.throws(() => clock.parse(`${'9'.repeat(1000)}:00:00:00`), RangeError);
});

test('section ids and the entire ordered timeline are checked at construction', () => {
  for (const list of [null, {}, []]) {
    assert.throws(() => createReelClock(list), RangeError);
  }
  for (const entry of [null, undefined, [], {}, { id: '   ' }, { id: 1 }]) {
    assert.throws(() => createReelClock([entry]), TypeError);
  }
  for (const [start, end] of [[-1, 2], [0, 0], [3, 2], [0.5, 1], [0, NaN], [0, max + 1]]) {
    assert.throws(() => createReelClock([{ id: 'a', start, end }]), RangeError);
  }
  const first = { id: 'a', start: 2, end: 5 };
  for (const second of [
    { id: 'a', start: 5, end: 6 }, // duplicate
    { id: 'b', start: 6, end: 7 }, // gap
    { id: 'b', start: 4, end: 6 }, // overlap
    { id: 'b', start: 0, end: 2 }, // out of order
  ]) {
    assert.throws(() => createReelClock([first, second]), RangeError);
  }
});

test('resolve converts local offsets and strict timecode to the same absolute frame', () => {
  const { resolve, describe, format } = createReelClock(sections, 24);
  assert.equal(resolve('#intro'), 28);
  assert.equal(resolve('#title+0'), 30);
  assert.equal(describe(30), '#title');
  assert.equal(resolve('#main+17'), 48);
  assert.equal(format(resolve('#main+17')), '00:00:02:00');
  assert.equal(resolve('00:00:02:00'), 48);
  assert.equal(describe(48), '#main+17');
  assert.equal(resolve('#main+63'), 94);
  for (const expr of ['00:00:01:03', '00:00:03:23', '00:00:01:24', '00:00:02;00']) {
    assert.throws(() => resolve(expr), RangeError);
  }
});

test('canonical references round-trip digits, Chinese, spaces, pluses and JSON escapes', () => {
  const cases = [
    ['片头', '#片头'],
    ['片头+2', '#"片头+2"'],
    ['007', '#007'],
    [' 片 尾 ', '#" 片 尾 "'],
    ['引"号\\路径#1', String.raw`#"引\"号\\路径#1"`],
    ['两\n行', String.raw`#"两\n行"`],
  ];
  const named = cases.map(([id], i) => ({ id, start: 100 + 4 * i, end: 104 + 4 * i }));
  const clock = createReelClock(named);
  assert.equal(clock.resolve('#片头+2'), 102);
  assert.equal(clock.resolve('#"片头+2"'), 104);
  assert.equal(clock.resolve('#"片头+2"+2'), 106);
  for (const [i, { start, end }] of named.entries()) {
    const ref = cases[i][1];
    assert.equal(clock.resolve(`${ref}+0`), start);
    for (let frame = start; frame < end; frame++) {
      const expr = clock.describe(frame);
      assert.equal(expr, frame === start ? ref : `${ref}+${frame - start}`);
      assert.equal(clock.resolve(expr), frame);
    }
  }
});

test('resolve rejects ambiguous spellings, malformed offsets and cross-section jumps', () => {
  const clock = createReelClock([
    { id: 'A', start: 0, end: 4 },
    { id: 'A+4', start: 4, end: 8 },
    { id: '尾 声', start: 8, end: 9 },
  ]);
  assert.equal(clock.resolve('#"A+4"'), 4);
  assert.equal(clock.resolve('#"尾 声"'), 8);
  for (const expr of [null, undefined, 1, ['#A']]) {
    assert.throws(() => clock.resolve(expr), TypeError);
  }
  for (const expr of [
    '', '#', 'A', '#missing', '#+1', '#A+', '#A++1', '#A+1+1', '#A+-1', '#A+00',
    '#A+01', '#A+1.0', '#A+1e0', '#A+ 1', '#A+1\n', ' #A', '#A ', '#尾 声',
    '#"A"', '#"A+4', '#"A+4"x', String.raw`#"A\+4"`, '#A+4', '#"A+4"+4', '#"尾 声"+1',
  ]) {
    assert.throws(() => clock.resolve(expr), RangeError, expr);
  }
});

test('offsets stay exact near the safe integer limit and are bounded before addition', () => {
  const clock = createReelClock(full);
  assert.equal(clock.describe(max - 1), `#all+${max - 1}`);
  assert.equal(clock.resolve(`#all+${max - 1}`), max - 1);
  for (const offset of [max, max + 1, '9'.repeat(1000)]) {
    assert.throws(() => clock.resolve(`#all+${offset}`), RangeError);
  }
  const tail = createReelClock([{ id: 'tail', start: max - 2, end: max }]);
  assert.equal(tail.resolve('#tail+1'), max - 1);
  assert.throws(() => tail.resolve('#tail+2'), RangeError);
  assert.throws(() => tail.resolve('#tail+3'), RangeError);
});

test('range stops before the next section and keeps a single last frame', () => {
  const clock = createReelClock(sections);
  assert.deepEqual(clock.range('#intro+1', '#title'), [
    { id: 'intro', start: 29, end: 30, offset: 1 },
  ]);
  assert.deepEqual(clock.range('00:00:01:00', '#main'), [
    { id: 'title', start: 30, end: 31, offset: 0 },
  ]);
  assert.deepEqual(clock.range('#title', '00:00:01:00'), []);
});

test('range clips both ends across cuts and measures offsets from each section start', () => {
  const { range } = createReelClock([
    { id: '开 场+1', start: 100, end: 110 },
    { id: '正文', start: 110, end: 131 },
    { id: '片尾', start: 131, end: 150 },
  ], 24);
  assert.deepEqual(range('#"开 场+1"+7', '00:00:05:15'), [
    { id: '开 场+1', start: 107, end: 110, offset: 7 },
    { id: '正文', start: 110, end: 131, offset: 0 },
    { id: '片尾', start: 131, end: 135, offset: 0 },
  ]);
  assert.deepEqual(range('00:00:05:14', '#片尾+7'), [
    { id: '片尾', start: 134, end: 138, offset: 3 },
  ]);
});

test('omitting the range end covers the full nonzero reel through its final frame', () => {
  const clock = createReelClock(sections);
  assert.deepEqual(clock.range('00:00:00:28'), sections.map(section => ({ ...section, offset: 0 })));
  assert.deepEqual(clock.range(clock.describe(94), undefined), [
    { id: 'main', start: 94, end: 95, offset: 63 },
  ]);
});

test('range rejects reversed intervals and applies resolve validation to both endpoints', () => {
  const clock = createReelClock(sections);
  assert.throws(() => clock.range('#main', '#intro+1'), RangeError);
  assert.throws(() => clock.range('#main+2', '#main+1'), RangeError);
  assert.throws(() => clock.range('00:00:00:27', '#title'), RangeError);
  assert.throws(() => clock.range('#intro', '00:00:03:05'), RangeError);
  assert.throws(() => clock.range('#intro', '#intro+2'), RangeError);
  assert.throws(() => clock.range('#intro', ''), RangeError);
  assert.throws(() => clock.range('#intro', null), TypeError);
  assert.throws(() => clock.range(), TypeError);
});

test('whole-reel and final-frame ranges preserve the maximum safe exclusive end', () => {
  const clock = createReelClock(full);
  assert.deepEqual(clock.range('#all'), [{ id: 'all', start: 0, end: max, offset: 0 }]);
  assert.deepEqual(clock.range(clock.describe(max - 1)), [
    { id: 'all', start: max - 1, end: max, offset: max - 1 },
  ]);
});
