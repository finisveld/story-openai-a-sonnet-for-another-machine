import assert from 'node:assert/strict';
import test from 'node:test';
import {createLedger, markHeight, spread} from './word-leaves.mjs';

const fold = 390;
const height = 420;
const travel = 2 * height;

test('rejects invalid counts and progress without coercion or clamping', () => {
  const {sample} = createLedger(1);
  for (const value of [undefined, null, false, '1', [1], {}, 1n, Symbol()]) {
    assert.throws(() => createLedger(value), TypeError);
    assert.throws(() => sample(value), TypeError);
  }
  for (const value of [NaN, Infinity, -Infinity, -1, 0, 1.5, 1001]) {
    assert.throws(() => createLedger(value), RangeError);
  }
  for (const value of [NaN, Infinity, -Infinity, -Number.EPSILON, 1 + Number.EPSILON]) {
    assert.throws(() => sample(value), RangeError);
  }
  assert.deepEqual(sample(-0), {visible: 0, left: 0, right: 0});
});

test('layout and frame snapshots are deterministic and read-only', () => {
  const ledger = createLedger(3);
  const {marks, sample} = ledger;
  assert.deepEqual(spread, {width: 780, height: 420});
  assert.equal(markHeight, 3);
  assert.deepEqual(marks, [
    {x: 174, y: 121, width: 23},
    {x: 174, y: 301, width: 26},
    {x: 564, y: 121, width: 30},
  ]);
  const frame = sample(0.25);
  assert.deepEqual(sample(1), {visible: 3, left: 420, right: 420});
  assert.deepEqual(frame, {visible: 1, left: 210, right: 0});
  assert.ok([spread, ledger, marks, ...marks, frame].every(Object.isFrozen));
  assert.throws(() => { marks[0].y = 400; }, TypeError);
  assert.throws(() => marks.pop(), TypeError);
  assert.throws(() => { frame.left = 0; }, TypeError);
  assert.deepEqual(sample(0.25), frame);
  assert.deepEqual(createLedger(3).marks, marks);
});

test('every size stays inside both page margins, with disjoint ink rectangles', () => {
  for (let count = 1; count <= 1000; count++) {
    const {marks, sample} = createLedger(count);
    const leftCount = Math.ceil(count / 2);
    assert.equal(marks.length, count);
    assert.deepEqual(sample(0.5), {visible: leftCount, left: height, right: 0});

    for (let i = 0; i < count; i++) {
      const {x, y, width} = marks[i];
      const left = i < leftCount;
      const origin = left ? 0 : fold;
      assert.ok(Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(width));
      assert.ok(width > 0 && x >= origin + 30 && x + width <= origin + fold - 30);
      assert.ok(y - markHeight >= 30 && y <= height - 30);

      // Strictly separated rows and ordered, separated neighbours within
      // each row prove non-intersection without a quadratic pair scan.
      if (i === 0 || i === leftCount) continue;
      const prev = marks[i - 1];
      if (prev.y === y) {
        assert.ok(left ? x + width < prev.x : prev.x + prev.width < x);
      } else {
        assert.ok(prev.y < y - markHeight);
      }
    }
  }
});

test('full pages align on a regular grid from the gutter out, with varied widths', () => {
  const {marks} = createLedger(1000);
  assert.deepEqual(createLedger(1000).marks, marks);
  for (let i = 0; i < 500; i++) {
    const a = marks[i];
    const b = marks[i + 500];
    assert.equal(a.y, b.y);
    assert.equal(a.y, 40 + 7 * Math.floor(i / 10));
    assert.equal(a.x, 330 - 33 * (i % 10));
    assert.equal(b.x, 423 + 33 * (i % 10));
  }
  for (const page of [marks.slice(0, 500), marks.slice(500)]) {
    assert.ok(new Set(page.map(m => m.width)).size >= 12);
  }
});

test('forward and reverse clips agree with an independent count from the SVG geometry', () => {
  for (const count of [1, 2, 3, 47, 321, 999, 1000]) {
    const {marks, sample} = createLedger(count);
    for (let tick = 0; tick <= 512; tick++) {
      const progress = 1 - Math.abs(tick - 256) / 256;
      const left = height * Math.min(1, 2 * progress);
      const right = height * Math.max(0, 2 * progress - 1);
      const visible = marks.filter(m => m.y <= (m.x < fold ? left : right)).length;
      assert.deepEqual(sample(progress), {visible, left, right});
    }
  }
});

test('every SVG unit agrees with full ink coverage by the two page clips', () => {
  // Intersect half-open rectangles without using mark order or page membership.
  function area({x, y, width}, pageX, clipHeight) {
    const w = Math.max(0, Math.min(x + width, pageX + fold) - Math.max(x, pageX));
    const h = Math.max(0, Math.min(y, clipHeight) - Math.max(y - markHeight, 0));
    return w * h;
  }

  // At 626 both pages end with one mark; odd neighbours have unequal tails.
  for (const count of [625, 626, 627]) {
    const {marks, sample} = createLedger(count);
    function check(distance) {
      const left = Math.min(height, distance);
      const right = Math.max(0, distance - height);
      let visible = 0;
      for (const m of marks) {
        const covered = area(m, 0, left) + area(m, fold, right);
        if (covered === m.width * markHeight) visible++;
      }
      assert.deepEqual(sample(distance / travel), {visible, left, right},
        `count=${count}, distance=${distance}`);
    }

    for (let d = 0; d <= travel; d++) check(d);
    for (let d = travel - 1; d >= 0; d--) check(d);
    for (const d of [height - 1, height, height + 1, height, height - 1]) check(d);
  }
});

function rowSizes(marks) {
  const rows = new Map();
  for (const {x, y} of marks) {
    const edge = x < fold ? y : height + y;
    rows.set(edge, (rows.get(edge) ?? 0) + 1);
  }
  return rows;
}

test('atRow returns null outside the spread or on an empty page', () => {
  const single = createLedger(1);
  assert.deepEqual(single.atRow(0, 0), {progress: single.marks[0].y / travel, first: 1, last: 1});
  assert.equal(single.atRow(fold, single.marks[0].y), null);
  assert.equal(single.atRow(spread.width, height), null);

  const {atRow} = createLedger(2);
  for (const v of [-0.01, NaN, Infinity, -Infinity, '0', undefined, null, 0n]) {
    assert.equal(atRow(v, 0), null);
    assert.equal(atRow(0, v), null);
  }
  assert.equal(atRow(spread.width + 0.01, 0), null);
  assert.equal(atRow(0, height + 0.01), null);
});

test('atRow selects the page before the nearest bottom, with midpoint ties going up', () => {
  const {atRow} = createLedger(626);
  // The first two bottoms are 36 and 45 on both pages.
  assert.deepEqual(atRow(fold - 0.01, 40.5), {progress: 36 / travel, first: 1, last: 8});
  assert.deepEqual(atRow(fold, 40.5), {progress: 456 / travel, first: 314, last: 321});
  assert.deepEqual(atRow(fold, 40.5 + 1e-9), {progress: 465 / travel, first: 322, last: 329});
  assert.deepEqual(atRow(0, height), {progress: 387 / travel, first: 313, last: 313});
  assert.deepEqual(atRow(spread.width, height), {progress: 807 / travel, first: 626, last: 626});

  // At 625 only the left page has a row at y=387. Stay on the right at the fold.
  assert.deepEqual(createLedger(625).atRow(fold, 387),
    {progress: 798 / travel, first: 618, last: 625});
});

test('atRow round-trips every row to its exact clip edge and one-based interval', () => {
  for (const count of [1, 3, 37, 625, 626, 627, 999, 1000]) {
    const {marks, atRow, sample} = createLedger(count);
    let first = 1;
    for (const [edge, size] of rowSizes(marks)) {
      const last = first + size - 1;
      const a = marks[first - 1];
      const b = marks[last - 1];
      const hit = atRow(a.x, a.y);
      assert.deepEqual(hit, {progress: edge / travel, first, last});
      assert.ok(Object.isFrozen(hit));
      assert.deepEqual(atRow(b.x + b.width / 2, b.y - markHeight / 2), hit);
      assert.deepEqual(sample(hit.progress), {
        visible: last, left: Math.min(edge, height), right: Math.max(0, edge - height),
      });
      assert.equal(sample(hit.progress - Number.EPSILON).visible, first - 1);
      first = last + 1;
    }
    assert.equal(first, count + 1);
  }
});

test('only the bottom edge completes a row, including ties and short last rows', () => {
  for (const count of [1, 37, 626, 997, 1000]) {
    const {marks, sample} = createLedger(count);
    let visible = 0;
    for (const [edge, size] of rowSizes(marks)) {
      const p = edge / travel;
      assert.equal(sample((edge - markHeight / 2) / travel).visible, visible);
      assert.equal(sample(p + Number.EPSILON).visible, visible + size);
      assert.equal(sample(p - Number.EPSILON).visible, visible);
      visible += size;
      assert.deepEqual(sample(p), {
        visible, left: Math.min(edge, height), right: Math.max(0, edge - height),
      });
    }
    assert.equal(visible, count);
  }
});
