import test from 'node:test';
import assert from 'node:assert/strict';
import { leaf, liftedLeaf } from './leaf.mjs';

const screens = [[320, 880], [393, 852], [768, 768], [1920, 1080], [3440, 1440]];

function near(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

function cross([ax, ay], [bx, by], [cx, cy]) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function area(poly) {
  let sum = 0;
  for (let i = 1; i + 1 < poly.length; i++) sum += cross(poly[0], poly[i], poly[i + 1]);
  return sum / 2;
}

function distance({ nx, ny, offset }, [x, y]) {
  return nx * x + ny * y - offset;
}

function reflect(fold, point) {
  const d = distance(fold, point);
  return [point[0] - 2 * d * fold.nx, point[1] - 2 * d * fold.ny];
}

function hasVertex(poly, [x, y], tolerance) {
  return poly.some(([u, v]) => Math.hypot(u - x, v - y) <= tolerance);
}

function checkPolygon(poly, w, h, fold) {
  const n = poly.length;
  assert.ok(n === 0 || n >= 3);
  for (let i = 0; i < n; i++) {
    const [x, y] = poly[i];
    assert.ok(x >= 0 && x <= w && y >= 0 && y <= h, `outside ${w}x${h}: ${x},${y}`);
    assert.ok(distance(fold, poly[i]) <= 1e-10 * w);
    // Strictly clockwise in CSS coordinates, without duplicate corners.
    assert.ok(cross(poly[i], poly[(i + 1) % n], poly[(i + 2) % n]) > 0);
  }
}

test('closed and retired sheets, clamping and unusable dimensions', () => {
  const start = leaf(320, 480, 0);
  assert.deepEqual(start.face, [[0, 0], [320, 0], [320, 480], [0, 480]]);
  assert.deepEqual(start.reverse, []);
  near(distance(start, [320, 480]), 0);
  for (const p of [-1, -Infinity, NaN]) assert.deepEqual(leaf(320, 480, p), start);

  const end = leaf(320, 480, 1);
  assert.deepEqual([end.face, end.reverse, end.offset], [[], [], 0]);
  for (const p of [2, Infinity]) assert.deepEqual(leaf(320, 480, p), end);
  for (const [w, h] of [[0, 10], [10, -1], [NaN, 3], [2, Infinity]]) {
    const f = leaf(w, h, 0.5);
    assert.deepEqual([f.face, f.reverse, f.offset], [[], [], 0]);
    near(Math.hypot(f.nx, f.ny), 1);
  }
});

test('opening triangle is the reflected lower-right corner, with no area loss', () => {
  assert.ok(leaf(320, 880, 0.5).ny < leaf(1920, 1080, 0.5).ny);
  for (const [w, h] of screens) {
    const f = leaf(w, h, 0.03);
    assert.equal(f.face.length, 5);
    assert.equal(f.reverse.length, 3);
    assert.ok(hasVertex(f.reverse, reflect(f, [w, h]), 1e-10 * w));
    near(area(f.face) / (w * h), 0.97);
    near(area(f.reverse) / (w * h), 0.03);
  }
});

test('unit normal, shared crease, convex clips and continuous area across sizes', () => {
  const steps = 200;
  for (const [w, h] of [...screens, [0.375, 0.625], [1, 4096], [4096, 1]]) {
    const start = leaf(w, h, 0);
    near(Math.hypot(start.nx, start.ny), 1);
    assert.ok(start.ny > 0 && start.nx > 2 * start.ny);
    let prev = start;
    for (let i = 1; i <= steps; i++) {
      const p = i / steps;
      const f = leaf(w, h, p);
      assert.equal(f.nx, start.nx);
      assert.equal(f.ny, start.ny);
      assert.ok(f.offset < prev.offset && f.offset >= 0);
      if (p > 0.8) assert.ok(prev.offset - f.offset <= 3 * w / steps);
      checkPolygon(f.face, w, h, f);
      checkPolygon(f.reverse, w, h, f);
      const front = area(f.face) / (w * h);
      const back = area(f.reverse) / (w * h);
      const lost = area(prev.face) / (w * h) - front;
      assert.ok(lost > 0 && lost <= 2 / steps);
      if (p <= 0.8) near(front, 1 - p);
      assert.ok(back <= front + 1e-10);
      if (p < 1) {
        assert.ok(back > 0);
        const seam = f.face.filter(point => Math.abs(distance(f, point)) <= w * 1e-10);
        assert.equal(seam.length, 2);
        for (const point of seam) assert.ok(hasVertex(f.reverse, point, w * 1e-10));
      }
      prev = f;
    }
  }
});

test('visible back matches reflected paper, not the whole turned area or a second wipe', () => {
  for (const [w, h] of screens) {
    const mid = leaf(w, h, 0.5);
    near(distance(mid, [w / 2, h / 2]), 0);
    assert.ok(area(mid.reverse) < w * h / 2); // folded corners have left the stage
    for (const p of [0.23, 0.5, 0.71, 0.93]) {
      const f = leaf(w, h, p);
      for (let i = 1; i < 16; i++) {
        for (let j = 1; j < 16; j++) {
          const point = [i * w / 16, j * h / 16];
          const [x, y] = reflect(f, point);
          const expected = distance(f, point) <= 1e-10 && x >= 0 && x <= w + 1e-10 && y >= 0 && y <= h + 1e-10;
          const poly = f.reverse;
          const covered = poly.length > 0 && poly.every((a, k) =>
            cross(a, poly[(k + 1) % poly.length], point) >= -1e-10 * w * h);
          assert.equal(covered, expected, `${w}x${h}, p=${p}, point=${point}`);
        }
      }
    }
  }
});

test('crease through a corner and one-ulp perturbations do not create slivers', () => {
  for (const [w, h] of screens) {
    const { nx, ny } = leaf(w, h, 0);
    const cap = ny * h / (2 * nx * w);
    for (const delta of [-Number.EPSILON, 0, Number.EPSILON]) {
      const first = leaf(w, h, cap + delta);
      const last = leaf(w, h, 1 - cap + delta);
      near(distance(first, [w, 0]), 0);
      near(distance(last, [0, h]), 0);
      assert.equal(first.face.length, 4);
      assert.equal(last.face.length, 3);
      near(area(last.reverse) / (w * h), cap);
      for (const f of [first, last, leaf(w, h, delta), leaf(w, h, 1 + delta)]) {
        checkPolygon(f.face, w, h, f);
        checkPolygon(f.reverse, w, h, f);
      }
    }
  }
});

test('uniform scaling preserves both clips, even below a pixel', () => {
  const base = leaf(1, 0.5, 0.02);
  for (const width of [1e-12, 1234.5, 1e308]) {
    const f = leaf(width, width / 2, 0.02);
    near(f.offset / width, base.offset);
    for (const layer of ['face', 'reverse']) {
      assert.equal(f[layer].length, base[layer].length);
      f[layer].forEach(([x, y], i) => {
        near(x / width, base[layer][i][0]);
        near(y / width, base[layer][i][1]);
      });
    }
  }
});

test('scrubbing back after a resize reproduces the exact same geometry', () => {
  const path = [0, 0.01, 0.14, 0.33, 0.5, 0.81, 0.99, 1];
  const frames = path.map(p => leaf(412.5, 893.75, p));
  for (let i = path.length - 1; i >= 0; i--) {
    leaf(2560, 1080, path[i]);
    assert.deepEqual(leaf(412.5, 893.75, path[i]), frames[i]);
  }
});

const liftedScreens = [...screens, [390, 844], [1280, 800], [5120, 1440], [12000, 360]];

test('resting lift confines both the missing corner and the visible back', () => {
  for (const [w, h] of liftedScreens) {
    const f = liftedLeaf(w, h, 0);
    const cut = f.face.filter(([x, y]) => x > 0 && y > 0);
    assert.equal(cut.length, 2);
    assert.equal(f.reverse.length, 3);
    for (const [x, y] of [...cut, ...f.reverse]) {
      assert.ok(w - x <= 0.047 * w && h - y <= 0.09 * h, `${w}x${h}: ${x},${y}`);
    }
    const [x, y] = reflect(f, [w, h]);
    near(w - x, h - y, 1e-8);
    assert.ok(area(f.reverse) > 0.0005 * Math.min(w, h) ** 2);
    assert.ok(hasVertex(f.reverse, [x, y], 1e-8));
  }
});

test('both crease endpoints and the reflected tip advance without retreat', () => {
  for (const [w, h] of liftedScreens) {
    const { nx, ny } = leaf(w, h, 0);
    const join = ny * h / (4 * nx * w);
    let previous;
    let previousArea = w * h;
    for (let i = 0; i <= 120; i++) {
      const f = liftedLeaf(w, h, join * i / 120);
      near(Math.hypot(f.nx, f.ny), 1);
      assert.ok(f.nx > 0 && f.ny > 0);
      checkPolygon(f.face, w, h, f);
      checkPolygon(f.reverse, w, h, f);
      assert.ok(area(f.face) < previousArea);
      near((area(f.face) + area(f.reverse)) / (w * h), 1);
      const d = distance(f, [w, h]);
      const points = [[w - d / f.nx, h], [w, h - d / f.ny], reflect(f, [w, h])];
      points.forEach(([x, y], index) => {
        if (index < 2) assert.ok(hasVertex(f.face, [x, y], 1e-8));
        assert.ok(hasVertex(f.reverse, [x, y], 1e-8));
        if (previous) {
          assert.ok(x <= previous[index][0] + 1e-8);
          assert.ok(y <= previous[index][1] + 1e-8);
        }
      });
      previous = points;
      previousArea = area(f.face);
    }
  }
});

test('lift starts at rest and joins the ordinary crease with continuous velocity', () => {
  for (const [w, h] of liftedScreens) {
    const { nx, ny } = leaf(w, h, 0);
    const join = ny * h / (4 * nx * w);
    const sample = t => {
      const f = liftedLeaf(w, h, join * t);
      const d = distance(f, [w, h]);
      return [f.nx, f.ny, f.offset / (w + h), d / (f.nx * w), d / (f.ny * h)];
    };
    const dt = 1e-6;
    for (const t of [0, 1]) {
      const before = sample(t - dt);
      const after = sample(t + dt);
      sample(t).forEach((v, i) => near((v - before[i]) / dt, (after[i] - v) / dt, 0.0003));
    }
  }
});

test('lift clamps, scrubs reversibly and leaves the main turn and exit unchanged', () => {
  const w = 412.5, h = 893.75;
  const path = [0, 0.0001, 0.01, 0.06, 0.08, 0.5, 0.99, 1];
  const frames = path.map(p => liftedLeaf(w, h, p));
  for (let i = path.length - 1; i >= 0; i--) {
    liftedLeaf(5120, 1440, path[i]);
    assert.deepEqual(liftedLeaf(w, h, path[i]), frames[i]);
  }
  for (const p of [-1, -Infinity, NaN]) assert.deepEqual(liftedLeaf(w, h, p), frames[0]);
  for (const [width, height] of liftedScreens) {
    for (const p of [0.08, 0.25, 0.5, 0.97, 1, Infinity]) {
      assert.deepEqual(liftedLeaf(width, height, p), leaf(width, height, p));
    }
  }
  for (const [width, height] of [[0, h], [w, -1], [Infinity, h], [w, NaN]]) {
    assert.deepEqual(liftedLeaf(width, height, 0), leaf(width, height, 0));
  }
});
