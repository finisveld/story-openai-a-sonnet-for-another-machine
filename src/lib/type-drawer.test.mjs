import assert from 'node:assert/strict';
import test from 'node:test';
import { letterDrawer } from './type-drawer.mjs';

const cell = (x, y, opacity = 1) => ({ x, y, opacity });
const items = ['甲', '乙', '丙', '丁', '戊'];
const groups = [['丁', '乙', '丁'], ['戊', '丁', '甲']];
const all = [cell(0, 0), cell(1, 0), cell(2, 0), cell(0, 1), cell(1, 1)];

test('stable layouts keep results indexed by items, not by display order', () => {
  const frame = letterDrawer(items, groups, 3);
  // Display order: 乙 丁 甲 / 丙 戊. The repeated 丁 takes only one slot.
  const first = [
    cell(2, 0, 0.18), cell(0, 0), cell(0, 1, 0.18), cell(1, 0), cell(1, 1, 0.18),
  ];
  // Display order: 甲 丁 戊 / 乙 丙. Both groups contain 丁.
  const second = [
    cell(0, 0), cell(0, 1, 0.18), cell(1, 1, 0.18), cell(1, 0), cell(2, 0),
  ];
  assert.deepEqual(frame(-1, 0, 0), all);
  assert.deepEqual(frame(-1, 0, 1), first);
  assert.deepEqual(frame(0, 1, 0), first);
  assert.deepEqual(frame(0, 1, 1), second);
  assert.deepEqual(frame(1, -1, 1), all);
  assert.deepEqual(frame(0, 0, 0.37), first);
  assert.deepEqual(frame(0, 1, 0.5), [
    cell(1, 0, 0.59), cell(0, 0.5, 0.59), cell(0.5, 1, 0.18), cell(1, 0), cell(1.5, 0.5, 0.59),
  ]);
});

test('progress clamps and eases both positions and opacity', () => {
  const frame = letterDrawer(items, groups, 3);
  for (const t of [-Infinity, -0.1]) assert.deepEqual(frame(-1, 0, t), all);
  for (const t of [1.1, Infinity]) assert.deepEqual(frame(0, -1, t), all);
  const quarter = frame(-1, 0, 0.25);
  assert.equal(quarter[0].x, 2 * 0.15625);
  assert.equal(quarter[2].y, 0.15625);
  assert.ok(Math.abs(quarter[0].opacity - 0.871875) < 1e-12);
});

test('swapping endpoints and reversing time retraces each glyph', () => {
  const frame = letterDrawer(items, groups, 3);
  for (const [from, to] of [[-1, 0], [0, 1], [1, -1]]) {
    for (const t of [0, 0.1, 0.25, 0.5, 0.73, 1]) {
      const forward = frame(from, to, t);
      const reverse = frame(to, from, 1 - t);
      forward.forEach((point, i) => {
        for (const key of ['x', 'y', 'opacity']) {
          assert.ok(Math.abs(point[key] - reverse[i][key]) < 1e-12);
        }
      });
    }
  }
});

test('a supplementary character and a variation sequence each occupy one cell', () => {
  const variant = '木\u{E0100}';
  const frame = letterDrawer(['木', '𠮷', variant], [[variant, '𠮷'], [variant]], 1);
  assert.deepEqual(frame(-1, 0, 1), [cell(0, 2, 0.18), cell(0, 0), cell(0, 1)]);
  const snapshot = frame(-1, 0, 0.5);
  assert.deepEqual(frame.resume(snapshot, 1, 0), snapshot);
  assert.deepEqual(frame.resume(snapshot, 1, 1), [cell(0, 1, 0.18), cell(0, 2, 0.18), cell(0, 0)]);
});

test('empty and full selections, no groups and an empty grid', () => {
  const frame = letterDrawer(['水', '火'], [[], ['火', '水']], 5);
  assert.deepEqual(frame(-1, 0, 1), [cell(0, 0, 0.18), cell(1, 0, 0.18)]);
  assert.deepEqual(frame(0, 1, 1), [cell(0, 0), cell(1, 0)]);
  assert.deepEqual(letterDrawer(['水'], [], 1)(-1, -1, 0.5), [cell(0, 0)]);
  assert.deepEqual(letterDrawer([], [[]], 1)(-1, 0, 0.5), []);
});

test('input edits and returned objects cannot change a later frame', () => {
  const source = ['甲', '乙'];
  const selections = [['乙']];
  const frame = letterDrawer(source, selections, 2);
  const result = frame(-1, 0, 1);
  result[0].x = 42;
  result.pop();
  source.reverse();
  selections[0].push('甲');
  selections.length = 0;
  assert.deepEqual(frame(0, -1, 0), [cell(1, 0, 0.18), cell(0, 0)]);
  assert.deepEqual(frame(-1, 0, 1), [cell(1, 0, 0.18), cell(0, 0)]);
});

test('invalid glyphs, groups, and column counts fail during setup', () => {
  for (const bad of ['甲', [''], ['甲', '甲'], [1], Array(1)]) {
    assert.throws(() => letterDrawer(bad, [], 1));
  }
  for (const bad of [null, ['甲'], [['己']], [[1]], Array(1)]) {
    assert.throws(() => letterDrawer(items, bad, 1));
  }
  for (const cols of [0, -1, 1.5, '2', NaN, Infinity]) {
    assert.throws(() => letterDrawer(items, groups, cols), RangeError);
  }
});

test('invalid group indices and non-numeric progress are rejected', () => {
  const frame = letterDrawer(items, groups, 3);
  for (const index of [-2, groups.length, 0.5, '0', NaN, Infinity]) {
    assert.throws(() => frame(index, -1, 1), RangeError);
    assert.throws(() => frame(-1, index, 0), RangeError);
  }
  for (const t of [undefined, null, '0.5', NaN]) {
    assert.throws(() => frame(-1, 0, t), TypeError);
  }
});

test('two successive redirects start at the last rendered positions and opacities', () => {
  const frame = letterDrawer(items, groups, 3);
  const first = frame(-1, 0, 0.5);
  assert.deepEqual(frame.resume(first, 1, 0), first);

  // 乙 starts at (0.5, 0), not at the previous target (0, 0).
  const second = frame.resume(first, 1, 0.25);
  assert.equal(second[1].x, 0.421875);
  assert.equal(second[1].y, 0.15625);
  assert.ok(Math.abs(second[1].opacity - 0.871875) < 1e-12);
  assert.deepEqual(frame.resume(second, -1, 0), second);

  const third = frame.resume(second, -1, 0.5);
  assert.equal(third[1].x, 0.7109375);
  assert.equal(third[1].y, 0.078125);
  assert.ok(Math.abs(third[1].opacity - 0.9359375) < 1e-12);
  assert.deepEqual(frame.resume(second, -1, 1), all);
});

test('resume preserves static frames and matches numeric transitions from a layout', () => {
  const frame = letterDrawer(items, groups, 3);
  const start = frame(0, 0, 0);
  for (const t of [0, 0.13, 0.5, 0.9, 1]) {
    assert.deepEqual(frame.resume(start, 0, t), start);
    assert.deepEqual(frame.resume(start, 1, t), frame(0, 1, t));
  }
  assert.deepEqual(letterDrawer([], [], 1).resume([], -1, 0.5), []);
});

test('resume clamps exactly and returns independent points even at endpoints', () => {
  const frame = letterDrawer(['水', '火'], [['火']], 2);
  const snapshot = Object.freeze([cell(-0, 0, 0.25), cell(0.3, 0, 0.8)].map(Object.freeze));
  const target = [cell(1, 0, 0.18), cell(0, 0)];
  for (const t of [-Infinity, -0.01, 0, 1, 1.01, Infinity]) {
    const result = frame.resume(snapshot, 0, t);
    assert.deepEqual(result, t <= 0 ? snapshot : target);
    result[0].x = 99;
    result.pop();
  }
  const mid = frame.resume(snapshot, 0, 0.5);
  mid[1].opacity = 0;
  assert.equal(frame.resume(snapshot, 0, 0.5)[1].opacity, 0.9);
  assert.deepEqual(frame(0, 0, 1), target);
});

test('blend redirects a manual transition to rapidly changing scroll frames', () => {
  const frame = letterDrawer(items, groups, 3);
  const manual = frame.resume(frame(-1, 0, 0.5), 1, 0.5);
  const scrollA = frame(-1, 0, 0.5);
  const scrollB = frame(0, 1, 0.5);
  const scrollC = frame(1, -1, 0.37);

  assert.deepEqual(frame.blend(manual, scrollA, 0), manual);
  // For 乙, smoothstep at 0.25 moves 5/32 of the way to the scroll frame.
  const shown = frame.blend(manual, scrollA, 0.25);
  assert.equal(shown[1].x, 0.2890625);
  assert.equal(shown[1].y, 0.421875);
  assert.ok(Math.abs(shown[1].opacity - 0.6540625) < 1e-12);

  assert.deepEqual(frame.blend(shown, scrollB, 0), shown);
  const redirected = frame.blend(shown, scrollB, 0.5);
  assert.equal(redirected[1].x, 0.14453125);
  assert.equal(redirected[1].y, 0.4609375);
  assert.ok(Math.abs(redirected[1].opacity - 0.62203125) < 1e-12);
  assert.deepEqual(frame.blend(redirected, scrollC, 0), redirected);
  assert.deepEqual(frame.blend(redirected, scrollC, 1), scrollC);
});

test('blend can return to the original frame and hold it without drift', () => {
  const frame = letterDrawer(items, groups, 3);
  const origin = frame(-1, 0, 0.37);
  const away = frame.blend(origin, frame(0, 1, 0.8), 0.63);
  const back = frame.blend(away, origin, 1);
  assert.deepEqual(back, origin);
  assert.deepEqual(frame.blend(back, origin, 0.13), origin);
  assert.deepEqual(frame.blend(origin, origin, 0.91), origin);
  assert.deepEqual(letterDrawer([], [], 1).blend([], [], 0.5), []);
});

test('blend clamps progress and copies both endpoints down to each point', () => {
  const frame = letterDrawer(['水', '火'], [], 2);
  const start = Object.freeze([cell(-0, 0.25, 0), cell(1.5, -0.5, 0.8)].map(Object.freeze));
  const end = Object.freeze([cell(0.75, 0.5, 1), cell(0.25, 0.5, 0.4)].map(Object.freeze));
  for (const t of [-Infinity, -0.1, 0, 1, 1.1, Infinity]) {
    const expected = t <= 0 ? start : end;
    const result = frame.blend(start, end, t);
    assert.deepEqual(result, expected);
    assert.notStrictEqual(result, expected);
    result.forEach((point, i) => assert.notStrictEqual(point, expected[i]));
  }
  assert.deepEqual(frame.blend(start, end, 0.25), frame.blend(end, start, 0.75));
});

test('resume and blend reject malformed snapshots even at progress boundaries', () => {
  const frame = letterDrawer(['水'], [['水']], 1);
  const valid = [cell(0, 0)];
  for (const bad of [null, {}, '水', Array(1), [null], [{ x: 0, y: 0 }],
    [cell(NaN, 0)], [cell(0, Infinity)], [cell('0', 0)], [cell(0, 0, -Infinity)]]) {
    assert.throws(() => frame.resume(bad, 0, 1), TypeError);
    assert.throws(() => frame.blend(bad, valid, 1), TypeError);
    assert.throws(() => frame.blend(valid, bad, 0), TypeError);
  }
  for (const bad of [[], [...valid, ...valid], [cell(0, 0, -0.1)], [cell(0, 0, 1.1)]]) {
    assert.throws(() => frame.resume(bad, 0, 0), RangeError);
    assert.throws(() => frame.blend(bad, valid, 1), RangeError);
    assert.throws(() => frame.blend(valid, bad, 0), RangeError);
  }
  assert.throws(() => frame.blend([], [], 0.5), RangeError);
  assert.throws(() => frame.resume(valid, 1, 0), RangeError);
  for (const t of [undefined, null, '0.5', NaN]) {
    assert.throws(() => frame.resume(valid, -1, t), TypeError);
    assert.throws(() => frame.blend(valid, valid, t), TypeError);
  }
});
