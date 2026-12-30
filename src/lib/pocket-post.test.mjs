import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPostRun } from './pocket-post.mjs';

const counts = [1, 2, 3, 4, 5];

test('rejects invalid counts and non-finite or non-numeric times', () => {
  for (const count of [-1, 0, 1.5, 6, NaN, Infinity, '4', null]) {
    assert.throws(() => createPostRun(count), RangeError);
  }
  const sample = createPostRun(4);
  for (const t of [NaN, Infinity, -Infinity, '0.5', null, undefined]) {
    assert.throws(() => sample(t), TypeError);
  }
});

test('default four-envelope column and single-envelope flight examples', () => {
  const column = (x) => [53, 105, 157, 209].map((y) => ({ x, y, turn: 0, opacity: 1 }));
  const four = createPostRun();
  assert.deepEqual(four(0), column(48));
  assert.deepEqual(four(1), column(688));

  const one = createPostRun(1);
  assert.deepEqual(one(0.5), [{ x: 368, y: 113, turn: 0, opacity: 1 }]);
  assert.ok(one(0.25)[0].turn < 0);
  assert.ok(one(0.75)[0].turn > 0);
});

test('holds both endpoints, staggers departures and arrivals, and overlaps flights', () => {
  for (const count of counts) {
    const sample = createPostRun(count);
    const start = sample(0);
    const end = sample(1);
    assert.equal(start.length, count);
    assert.deepEqual(sample(-1), start);
    assert.deepEqual(sample(1 / 8), start);
    assert.deepEqual(sample(7 / 8), end);
    assert.deepEqual(sample(2), end);

    const early = sample(5 / 32);
    const late = sample(27 / 32);
    assert.ok(early[0].x > start[0].x);
    assert.deepEqual(early.slice(1), start.slice(1));
    assert.ok(late.at(-1).x < end.at(-1).x);
    assert.deepEqual(late.slice(0, -1), end.slice(0, -1));

    const middle = sample(0.5);
    middle.forEach(({ x, y }, i) => {
      assert.ok(start[i].x < x && x < end[i].x);
      assert.ok(y < start[i].y);
      if (i > 0) assert.ok(x < middle[i - 1].x);
    });
  }
});

test('reverse playback reproduces forward frames even after editing a returned frame', () => {
  for (const count of counts) {
    const sample = createPostRun(count);
    const forward = Array.from({ length: 65 }, (_, i) => sample(i / 64));
    sample(0.5)[0].x = -1;
    for (let i = 64; i >= 0; i--) {
      assert.deepEqual(sample(i / 64), forward[i]);
    }
  }
});

// Axis-aligned bounds after rotating each envelope about its center.
function bounds({ x, y, turn }) {
  const angle = turn * Math.PI / 180;
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  const dx = 32 * c + 19 * s;
  const dy = 32 * s + 19 * c;
  return { left: x + 32 - dx, right: x + 32 + dx, top: y + 19 - dy, bottom: y + 19 + dy };
}

test('all sizes move forward and stay visible, inside the viewBox and separated', () => {
  for (const count of counts) {
    const sample = createPostRun(count);
    let previous = sample(0);
    for (let step = 0; step <= 512; step++) {
      const frame = sample(step / 512);
      const context = `count=${count}, step=${step}`;
      assert.equal(frame.length, count, context);
      const boxes = frame.map(bounds);
      boxes.forEach((a, i) => {
        assert.ok(frame[i].x >= previous[i].x, context);
        assert.ok(frame[i].opacity > 0 && frame[i].opacity <= 1, context);
        assert.ok(a.left >= 0 && a.right <= 800 && a.top >= 0 && a.bottom <= 300, context);
        for (let j = 0; j < i; j++) {
          const b = boxes[j];
          assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
            `${context}, envelopes ${j} and ${i}`);
        }
      });
      previous = frame;
    }
  }
});

// Forward SVG transform, independent of the hit test's inverse transform.
function svgPoint({ x, y, turn }, dx, dy) {
  const angle = turn * Math.PI / 180;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [x + 32 + dx * c - dy * s, y + 19 + dx * s + dy * c];
}

test('host SVG: four envelopes stay in frame and in order through the static handoff', () => {
  const sample = createPostRun(4);
  const rows = [72, 124, 176, 228];
  const corners = [[-32, -19], [32, -19], [32, 19], [-32, 19]];
  const steps = 3200; // 200 samples per stagger, including both hold boundaries.

  for (let step = 0; step <= steps; step++) {
    const t = step / steps;
    const frame = sample(t);
    assert.equal(frame.length, rows.length, `t=${t}`);
    let previousX = Infinity;
    let previousBottom = -Infinity;

    for (const [i, { x, y, turn, opacity }] of frame.entries()) {
      const cx = x + 32;
      const cy = y + 19;
      const context = `t=${t}, envelope=${i}`;
      if (t <= 1 / 8 || t >= 7 / 8) {
        // The host replaces the last hold with its unrotated right-hand column.
        assert.deepEqual([cx, cy, turn, opacity], [t <= 1 / 8 ? 80 : 720, rows[i], 0, 1], context);
      }
      assert.ok(cx <= previousX, `overtaking: ${context}`);
      previousX = cx;

      let bottom = -Infinity;
      for (const [dx, dy] of corners) {
        const [px, py] = svgPoint(frame[i], dx, dy);
        assert.ok(px >= 0 && px <= 800 && py >= 0 && py <= 300,
          `${context}, corner (${dx}, ${dy}) maps to (${px}, ${py})`);
        assert.ok(py > previousBottom, `row overlap: ${context}, y=${py}, above=${previousBottom}`);
        bottom = Math.max(bottom, py);
      }
      previousBottom = bottom;
    }
  }
});

// At 288 CSS pixels wide, allow a nominal 44 CSS pixel target height.
const phoneSlop = (44 * 800 / 288 - 38) / 2;

test('hit includes rotated edges and corners but not the empty parts of their bounds', () => {
  const run = createPostRun(4);
  for (const t of [1 / 4, 9 / 16]) {
    const first = run(t)[0];
    const box = bounds(first);
    assert.equal(run.hit(t, box.left, box.top), -1);
    for (const dx of [-32, 32]) {
      for (const dy of [-19, 19]) {
        assert.equal(run.hit(t, ...svgPoint(first, dx, dy)), 0);
      }
    }
    assert.equal(run.hit(t, ...svgPoint(first, 32.01, 0)), -1);
    const nearCorner = svgPoint(first, 35, -23); // 3 by 4 beyond the corner.
    assert.equal(run.hit(t, ...nearCorner, 4.99), -1);
    assert.equal(run.hit(t, ...nearCorner, 5), 0);
  }
});

test('phone targets expand in viewBox units without swallowing distant blanks', () => {
  const run = createPostRun(4);
  for (const [t, cx] of [[0, 80], [1, 720]]) {
    assert.equal(run.hit(t, cx, 53 - phoneSlop, phoneSlop), 0);
    assert.equal(run.hit(t, cx, 53 - phoneSlop - 0.01, phoneSlop), -1);
    assert.equal(run.hit(t, cx + 64, 53 - 32, phoneSlop), -1);
    assert.equal(run.hit(t, 400, 150, phoneSlop), -1);
    assert.equal(run.hit(t, cx, 98), -1);
    assert.equal(run.hit(t, cx, 97, phoneSlop), 0);
    assert.equal(run.hit(t, cx, 99, phoneSlop), 1);
    assert.equal(run.hit(t, cx, 98, 7), 1); // Full tie: last painted wins.
    assert.equal(run.hit(t, cx, 202, phoneSlop), 3);
  }
});

test('overlapping moving targets prefer rectangle distance, then center distance', () => {
  const run = createPostRun(4);
  const t = 7 / 16;
  const [upper, lower] = run(t);
  // The lower center is closer, but the upper corner is closer.
  assert.equal(run.hit(t, 400, 81, phoneSlop), 0);

  // Move along the perpendicular bisector of the facing corners toward
  // the upper center. The corners stay equidistant, despite paint order.
  const [ax, ay] = svgPoint(upper, -32, 19);
  const [bx, by] = svgPoint(lower, 32, -19);
  const x = (ax + bx) / 2 - (by - ay) / 10;
  const y = (ay + by) / 2 + (bx - ax) / 10;
  assert.equal(run.hit(t, x, y, phoneSlop), 0);
});

test('forward and reverse seeking pick the same destination row at each frame', () => {
  for (const count of counts) {
    const run = createPostRun(count);
    const taps = Array.from({ length: 129 }, (_, step) => {
      const t = step / 128;
      return run(t).map((envelope, i) => {
        const point = svgPoint(envelope, 0, -20); // One unit above the moving edge.
        assert.equal(run.hit(t, ...point), -1);
        assert.equal(run.hit(t, ...point, phoneSlop), i);
        assert.equal(run.hit(t, ...svgPoint(envelope, 0, 0)), i);
        return point;
      });
    });
    for (let step = taps.length - 1; step >= 0; step--) {
      taps[step].forEach((point, i) => {
        assert.equal(run.hit(step / 128, ...point, phoneSlop), i, `count=${count}, step=${step}`);
      });
    }
  }
});

test('hit shares the sampler holds and rejects invalid geometry', () => {
  const { hit } = createPostRun(4);
  assert.equal(hit(-1, 80, 72), 0);
  assert.equal(hit(2, 720, 228), 3);
  assert.throws(() => hit(NaN, 80, 72), TypeError);
  assert.throws(() => hit(0, Infinity, 72), TypeError);
  assert.throws(() => hit(0, 80, '72'), TypeError);
  assert.throws(() => hit(0, 80, 72, NaN), TypeError);
  assert.throws(() => hit(0, 80, 72, -1), RangeError);
});
