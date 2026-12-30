import assert from 'node:assert/strict';
import test from 'node:test';
import { mailFrame, spoolFrame, spoolSegment } from './thread-spool.mjs';

// Read the move and both cubic segments, including their control points.
function points(d) {
  const [move, ...curves] = d.split(' C ');
  assert.match(move, /^M /);
  const parts = [move.slice(2), ...curves].map(s => s.split(' ').map(Number));
  assert.deepEqual(parts.map(p => p.length), [2, 6, 6]);
  const coords = parts.flat();
  assert.ok(coords.every(Number.isFinite));
  return Array.from({ length: 7 }, (_, i) => ({ x: coords[2 * i], y: coords[2 * i + 1] }));
}

test('the first and last frames are the same straight, seamless thread', () => {
  const start = spoolFrame(0);
  assert.equal(start.restored, 0);
  assert.deepEqual(spoolFrame(1), { ...start, restored: 1 });
  assert.deepEqual(start.loose, { x: 480, y: 130 });
  const left = points(start.before);
  const right = points(start.after);
  assert.deepEqual(left.at(-1), start.loose);
  assert.deepEqual(right[0], start.loose);
  assert.ok([...left, ...right].every(p => p.y === 130));
});

test('anchors stay fixed, tips separate then return, and only the last third fades in', () => {
  let previous = spoolFrame(0);
  for (let i = 0; i <= 120; i++) {
    const frame = spoolFrame(i / 120);
    const left = points(frame.before);
    const right = points(frame.after);
    assert.deepEqual(left[0], { x: 18, y: 130 });
    assert.deepEqual(right.at(-1), { x: 942, y: 130 });
    assert.deepEqual(left.at(-1), frame.loose);
    const path = [...left, ...right];
    assert.ok(path.every((p, j) => p.y >= 130 && p.y <= 260 && (!j || p.x >= path[j - 1].x)));
    if (i > 0 && i < 120) {
      assert.ok(frame.loose.x < 480 && right[0].x > 480);
      assert.ok(frame.loose.y > 130 && right[0].y > 130);
    }
    if (i > 0 && i <= 40) assert.ok(frame.loose.y > previous.loose.y);
    if (i <= 80) assert.equal(frame.restored, 0);
    else {
      assert.ok(frame.loose.y < previous.loose.y);
      assert.ok(frame.restored > previous.restored && frame.restored <= 1);
    }
    previous = frame;
  }
  assert.equal(spoolFrame(5 / 6).restored, 0.5);
});

test('both hanging tips move slightly during the middle third', () => {
  const tips = t => {
    const { loose, after } = spoolFrame(t);
    return [loose, points(after)[0]];
  };
  const mid = tips(0.5);
  assert.deepEqual(mid, [{ x: 442, y: 220 }, { x: 510, y: 212 }]);
  for (const t of [1 / 3, 5 / 12, 7 / 12, 2 / 3]) {
    tips(t).forEach((p, i) => {
      const motion = Math.hypot(p.x - mid[i].x, p.y - mid[i].y);
      assert.ok(motion > 0 && motion < 6);
    });
  }
});

test('both hanging curves have matching tangents at their internal joins', () => {
  for (const t of [1 / 3, 0.5, 0.53, 2 / 3]) {
    const { before, after } = spoolFrame(t);
    for (const d of [before, after]) {
      const [, , a, bend, b] = points(d);
      for (const axis of ['x', 'y']) {
        const incoming = bend[axis] - a[axis];
        const outgoing = b[axis] - bend[axis];
        assert.ok(Math.abs(incoming - outgoing) < 1e-9, `t=${t}, axis=${axis}`);
      }
    }
  }
});

function components({ before, after, loose, restored }) {
  return [...points(before), ...points(after), loose].flatMap(p => [p.x, p.y]).concat(restored);
}

function assertAtRest(sample, t, measure = components) {
  const at = measure(sample(t));
  // Check each side separately: a centered difference can hide a sudden stop.
  for (const h of [-1e-5, 1e-5]) {
    const near = measure(sample(t + h));
    const far = measure(sample(t + 2 * h));
    at.forEach((v, i) => {
      const velocity = (4 * (near[i] - v) - (far[i] - v)) / (2 * h);
      const where = `t=${t}, h=${h}, component=${i}`;
      assert.ok(Math.abs(near[i] - v) < 1e-6, where);
      assert.ok(Math.abs(velocity) < 1e-5, `${where}, velocity=${velocity}`);
    });
  }
}

test('all control points and opacity ease to rest on both sides of phase boundaries', () => {
  for (const t of [0, 1 / 3, 2 / 3, 1]) assertAtRest(spoolFrame, t);
});

test('reverse playback reproduces every sampled frame', () => {
  const times = [0, 0.12, 1 / 3, 0.41, 0.58, 2 / 3, 0.85, 1];
  const forward = times.map(spoolFrame);
  assert.deepEqual(times.reverse().map(spoolFrame), forward.reverse());
});

test('out-of-range progress clamps and NaN falls back to the first frame', () => {
  for (const t of [-Infinity, -1, NaN]) assert.deepEqual(spoolFrame(t), spoolFrame(0));
  for (const t of [1.5, Infinity]) assert.deepEqual(spoolFrame(t), spoolFrame(1));
});

test('the default cut finishes the swing before the pause, then starts rejoining', () => {
  const held = spoolSegment('first', 1);
  assert.deepEqual(held, spoolFrame(2 / 3));
  assert.deepEqual(spoolSegment('second', 0), held);
  assert.deepEqual(held.loose, { x: 442, y: 224 });
  assert.deepEqual(points(held.after)[0], { x: 510, y: 208 });
  assert.equal(held.restored, 0);
  assert.deepEqual(spoolSegment('first', 0.75), spoolFrame(0.5));
  assert.equal(spoolSegment('second', 0.5).restored, 0.5);
});

for (const split of [1 / 3, 0.53, 2 / 3]) {
  test(`split ${split}: both shots stop at both ends and hold the exact shared frame`, () => {
    const first = t => spoolSegment('first', t, split);
    const second = t => spoolSegment('second', t, split);
    const held = spoolFrame(split);
    for (const t of [1, 1.1, Infinity]) {
      assert.deepEqual(first(t), held);
      assert.deepEqual(second(t), spoolFrame(1));
    }
    for (const t of [0, -0.1, -Infinity, NaN]) {
      assert.deepEqual(first(t), spoolFrame(0));
      assert.deepEqual(second(t), held);
    }
    for (const sample of [first, second]) {
      assertAtRest(sample, 0);
      assertAtRest(sample, 1);
    }
  });

  test(`split ${split}: both shots retrace their own interval in reverse`, () => {
    const times = [0, 0.25, 0.5, 0.75, 1];
    // Interior cuts use smoothstep; natural stops keep the original timing.
    const progress = split === 0.53 ? [0, 5 / 32, 0.5, 27 / 32, 1] : times;
    for (const [shot, from, to] of [['first', 0, split], ['second', split, 1]]) {
      const sample = t => spoolSegment(shot, t, split);
      const expected = progress.map(u => spoolFrame(from + (to - from) * u));
      assert.deepEqual(times.map(sample), expected);
      assert.deepEqual(times.slice().reverse().map(sample), expected.reverse());
    }
  });
}

test('segment sampling rejects unknown shots and cuts outside the hanging third', () => {
  assert.throws(() => spoolSegment('unknown', 0.5), RangeError);
  for (const split of [0.3, 0.7, NaN]) {
    assert.throws(() => spoolSegment('first', 0.5, split), RangeError);
  }
});

function close(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`);
}

test('mail starts at the anchor, swings through the cut, joins, then arrives', () => {
  assert.deepEqual(mailFrame('first', 0).letter, { x: 18, y: 130, angle: 0 });
  const landed = mailFrame('first', 0.5);
  assert.deepEqual(landed.frame.loose, { x: 442, y: 224 });
  close(landed.letter.angle, Math.atan2(47, 8) * 180 / Math.PI);
  assert.deepEqual(mailFrame('first', 0.75).frame.loose, { x: 442, y: 220 });
  assert.deepEqual(mailFrame('first', 1), mailFrame('second', 0));
  assert.deepEqual(mailFrame('second', 0.5), {
    frame: spoolSegment('second', 1),
    letter: { x: 480, y: 130, angle: 0 },
  });
  close(mailFrame('second', 0.75).letter.x, 711);
  assert.deepEqual(mailFrame('second', 1).letter, { x: 942, y: 130, angle: 0 });
});

// Independent oracle: recover u from the SVG's strictly increasing x, then
// check the Bernstein polynomial and its derivative, not the motion vector.
function coordinate([a, b, c, d], axis, u) {
  const v = 1 - u;
  return v ** 3 * a[axis] + 3 * v * v * u * b[axis]
    + 3 * v * u * u * c[axis] + u ** 3 * d[axis];
}

function chordSum(curve, end = 1) {
  let { x, y } = curve[0];
  let length = 0;
  for (let i = 1; i <= 256; i++) {
    const u = end * i / 256;
    const nextX = coordinate(curve, 'x', u);
    const nextY = coordinate(curve, 'y', u);
    length += Math.hypot(nextX - x, nextY - y);
    x = nextX;
    y = nextY;
  }
  return length;
}

function assertLetter(d, { x, y, angle }, fraction) {
  const path = points(d);
  assert.ok(x >= path[0].x && x <= path[6].x);
  const first = path.slice(0, 4);
  const last = path.slice(3);
  const curve = x <= path[3].x ? first : last;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 52; i++) {
    const mid = (low + high) / 2;
    if (coordinate(curve, 'x', mid) < x) low = mid;
    else high = mid;
  }
  const u = (low + high) / 2;
  const v = 1 - u;
  const [a, b, c, end] = curve;
  const tangent = k => v * v * (b[k] - a[k]) + 2 * u * v * (c[k] - b[k])
    + u * u * (end[k] - c[k]);
  close(y, coordinate(curve, 'y', u));
  close(angle, Math.atan2(tangent('y'), tangent('x')) * 180 / Math.PI);

  // A fine polyline is sufficient to check timing, not position or heading.
  if (fraction > 0 && fraction < 1) {
    const bend = chordSum(first);
    const traveled = (curve === first ? 0 : bend) + chordSum(curve, u);
    close(traveled / (bend + chordSum(last)), fraction, 1e-5);
  }
}

test('the letter follows the emitted paths and rides the left tip until closure', () => {
  for (const shot of ['first', 'second']) {
    const second = shot === 'second';
    for (let i = 0; i <= 120; i++) {
      const t = i / 120;
      const { frame, letter } = mailFrame(shot, t);
      assert.deepEqual(frame, spoolSegment(shot, second ? Math.min(2 * t, 1) : t));
      const riding = second ? t <= 0.5 : t >= 0.5;
      if (riding) {
        assert.deepEqual({ x: letter.x, y: letter.y }, frame.loose);
        assertLetter(frame.before, letter, 1);
      } else {
        const u = second ? 2 * t - 1 : 2 * t;
        const distance = 3 * u ** 2 - 2 * u ** 3;
        if (second) {
          assert.equal(frame.restored, 1);
          assert.ok(letter.x > 480);
        } else {
          assert.ok(letter.x < frame.loose.x);
        }
        assertLetter(second ? frame.after : frame.before, letter, distance);
      }
    }
  }
});

test('path, position and heading come to rest at all mail handoffs and endpoints', () => {
  const measure = ({ frame, letter }) => [...components(frame), letter.x, letter.y, letter.angle];
  for (const shot of ['first', 'second']) {
    for (const t of [0, 0.5, 1]) assertAtRest(u => mailFrame(shot, u), t, measure);
  }
});

test('mail samples clamp locally and reproduce the same pose when scrolling back', () => {
  for (const shot of ['first', 'second']) {
    const sample = t => mailFrame(shot, t);
    const times = [0, 0.08, 0.31, 0.47, 0.5, 0.61, 0.83, 1];
    const forward = times.map(sample);
    assert.deepEqual(times.reverse().map(sample), forward.reverse());
    for (const t of [NaN, -Infinity, -0.1]) assert.deepEqual(sample(t), sample(0));
    for (const t of [1.1, Infinity]) assert.deepEqual(sample(t), sample(1));
  }
  assert.throws(() => mailFrame('unknown', 0.5), RangeError);
});
