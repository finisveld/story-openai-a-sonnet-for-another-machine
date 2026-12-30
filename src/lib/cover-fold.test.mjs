import assert from 'node:assert/strict';
import test from 'node:test';
import { coverSlices, createCoverFold, createStairReveal } from './cover-fold.mjs';

const aligned = { x: 0, y: 0, turn: 0, opacity: 1 };

test('four covers fan out in row order and the middle pair closes first', () => {
  const fold = createCoverFold(4);
  const start = fold(0);
  const [a, b, c, d] = start;
  assert.ok(a.x < b.x && b.x < 0 && c.x > 0 && c.x < d.x);
  assert.ok(a.y !== b.y && b.y !== c.y && c.y !== d.y);
  assert.ok(a.turn < 0 && d.turn > 0);

  const early = fold(0.1);
  assert.deepEqual(early[0], a);
  assert.deepEqual(early[3], d);
  for (const i of [1, 2]) {
    assert.ok(Math.abs(early[i].x) < Math.abs(start[i].x));
    assert.ok(early[i].opacity > start[i].opacity);
  }

  const late = fold(0.75);
  assert.deepEqual(late.slice(1, 3), [aligned, aligned]);
  assert.notDeepEqual(late[0], aligned);
  assert.notDeepEqual(late[3], aligned);
});

test('an odd row starts with a single center and then successive pairs', () => {
  const fold = createCoverFold(7);
  const start = fold(0);
  const moved = (t) => fold(t).flatMap(({ y }, i) => y !== start[i].y ? [i] : []);
  assert.deepEqual(moved(0.1), [3]);
  assert.deepEqual(moved(0.2), [2, 3, 4]);
  assert.deepEqual(moved(0.35), [1, 2, 3, 4, 5]);
  assert.deepEqual(moved(0.5), [0, 1, 2, 3, 4, 5, 6]);
});

test('two covers ease just past the seam and gently return', () => {
  const fold = createCoverFold(2);
  const [left, right] = fold(0.68);
  assert.ok(left.x > 0 && right.x < 0);
  assert.ok(left.x < Math.abs(fold(0)[0].x) * 0.05);
  assert.ok(Math.abs(fold(0.8)[0].x) < left.x);
});

test('all supported row sizes stay compact and hold an exact final pose', () => {
  for (let count = 2; count <= 8; count++) {
    const fold = createCoverFold(count);
    assert.deepEqual(fold(-1), fold(0));
    for (let step = 0; step <= 100; step++) {
      const frame = fold(step / 100);
      assert.equal(frame.length, count);
      for (const { x, y, turn, opacity } of frame) {
        assert.ok(Math.abs(x) <= 12 && Math.abs(y) <= 4);
        assert.ok(Math.abs(turn) <= 4);
        assert.ok(opacity >= 0.9 && opacity <= 1);
      }
    }
    for (const t of [0.85, 0.95, 1, 2]) {
      assert.deepEqual(fold(t), Array(count).fill(aligned));
    }
  }
});

test('seeking in either direction and editing a result cannot affect other frames', () => {
  const fold = createCoverFold(5);
  const expected = createCoverFold(5)(0.4);
  fold(0.4)[0].x = 999;
  fold(1);
  assert.deepEqual(fold(0.4), expected);
  fold(0);
  assert.deepEqual(fold(0.4), expected);
});

test('unsupported counts fail for both motion and layout', () => {
  for (const count of [1, 9, 2.5, NaN, Infinity]) {
    assert.throws(() => createCoverFold(count), RangeError);
    assert.throws(() => createStairReveal(count), RangeError);
    assert.throws(() => coverSlices(287.5, count, 2), RangeError);
  }
});

test('scrubbing across the four-cover handoff has no pose jump or history', () => {
  const fold = createCoverFold(4);
  const before = fold(0.849);
  for (const { x, y, turn, opacity } of before) {
    assert.ok(Math.abs(x) < 0.001 && Math.abs(y) < 0.001);
    assert.ok(Math.abs(turn) < 0.001 && opacity > 0.9999);
  }
  for (const t of [0.85, 0.851, 0.85]) {
    assert.deepEqual(fold(t), Array(4).fill(aligned));
    assert.deepEqual(fold(0.849), before);
  }
});

test('the four visible sheets start and settle one at a time from left to right', () => {
  const reveal = createStairReveal();
  const start = reveal(0);
  assert.equal(start.length, 4);
  const takeoffs = [0, 0.17, 0.34, 0.51];
  const landings = [0.34, 0.51, 0.68, 0.85];
  for (const [i, sheet] of start.entries()) {
    assert.ok(sheet.y <= -10 && sheet.y >= -25 && sheet.opacity >= 0.9);
    assert.ok(Math.abs(sheet.turn) <= 1 && Math.abs(sheet.x) <= 6);
    if (i > 0) assert.ok(sheet.y < start[i - 1].y);

    assert.deepEqual(reveal(takeoffs[i])[i], sheet);
    assert.ok(reveal(takeoffs[i] + 0.05)[i].y > sheet.y);
    assert.ok(reveal(landings[i] - 0.001)[i].y < 0);
    assert.deepEqual(reveal(landings[i])[i], aligned);
  }
});

test('stair motion stays continuous and ordered without overshoot or flashes', () => {
  for (let count = 2; count <= 8; count++) {
    const reveal = createStairReveal(count);
    let previous = reveal(0);
    for (let step = 1; step <= 850; step++) {
      const frame = reveal(step / 1000);
      for (const [i, { x, y, turn, opacity }] of frame.entries()) {
        const prev = previous[i];
        // Bound each change over 0.001 progress, including starts and landings.
        assert.ok(y >= prev.y && y <= 0 && y - prev.y < 0.25);
        assert.ok(x <= prev.x && x >= 0 && prev.x - x < 0.1);
        assert.ok(turn <= prev.turn && turn >= 0 && prev.turn - turn < 0.02);
        assert.ok(opacity >= prev.opacity && opacity <= 1 && opacity - prev.opacity < 0.002);
        if (i > 0) assert.ok(frame[i - 1].x <= x && frame[i - 1].y >= y);
      }
      previous = frame;
    }
  }
});

test('the last sheet lands at exactly 0.85 and the whole image holds on every row size', () => {
  for (let count = 2; count <= 8; count++) {
    const reveal = createStairReveal(count);
    assert.deepEqual(reveal(-1), reveal(0));
    const before = reveal(0.849999);
    assert.deepEqual(before.slice(0, -1), Array(count - 1).fill(aligned));
    assert.ok(before[count - 1].y < 0);
    for (const t of [0.85, 0.851, 1, 2]) {
      assert.deepEqual(reveal(t), Array(count).fill(aligned));
    }
  }
});

test('reverse scrubbing retraces the same staircase even after editing a frame', () => {
  const reveal = createStairReveal();
  const times = [0, 0.2, 0.45, 0.68, 0.849, 0.85, 1];
  const forward = times.map(t => reveal(t));
  reveal(0.45)[2].y = 999;
  for (let i = times.length - 1; i >= 0; i--) {
    assert.deepEqual(reveal(times[i]), forward[i]);
  }
});

test('a 287.5 CSS px tray snaps the internal cuts but not the far edge', () => {
  for (const [dpr, deviceCuts] of [
    [1, [0, 72, 144, 216]],
    [1.25, [0, 90, 180, 270]],
    [2, [0, 144, 288, 431]],
    [3, [0, 216, 431, 647]],
  ]) {
    const slices = coverSlices(287.5, 4, dpr);
    assert.deepEqual(slices.map(({ left }) => left), deviceCuts.map(px => px / dpr));
    assert.equal(slices[3].left + slices[3].width, 287.5);
  }
});

test('adjacent clips share cuts without cumulative rounding drift', () => {
  for (let count = 2; count <= 8; count++) {
    for (const width of [287.5, 319.125]) {
      for (const dpr of [1, 1.25, 2, 3]) {
        const slices = coverSlices(width, count, dpr);
        assert.equal(slices.length, count);
        assert.equal(slices[0].left, 0);
        let end = 0;
        for (const [i, slice] of slices.entries()) {
          assert.ok(slice.width > 0);
          assert.ok(Math.abs(slice.left - end) < 1e-9);
          const pixel = slice.left * dpr;
          assert.ok(Math.abs(pixel - Math.round(pixel)) < 1e-9);
          assert.ok(Math.abs(pixel - width * dpr * i / count) <= 0.5 + 1e-9);
          end = slice.left + slice.width;
        }
        assert.equal(end, width);
      }
    }
  }
});

test('a narrow tray needs at least one device pixel per cover', () => {
  assert.deepEqual(coverSlices(0, 4, 2), []);
  assert.deepEqual(coverSlices(1.99, 4, 2), []);
  assert.equal(coverSlices(2, 4, 2).length, 4);
  assert.deepEqual(coverSlices(2.375, 4, 2), [
    { left: 0, width: 0.5 },
    { left: 0.5, width: 0.5 },
    { left: 1, width: 0.5 },
    { left: 1.5, width: 0.875 },
  ]);
});

test('invalid CSS widths and device scales cannot produce clip coordinates', () => {
  for (const width of [-1, NaN, Infinity, Number.MAX_VALUE]) {
    assert.throws(() => coverSlices(width, 4, 2), RangeError);
  }
  for (const dpr of [0, -1, NaN, Infinity]) {
    assert.throws(() => coverSlices(287.5, 4, dpr), RangeError);
  }
});
