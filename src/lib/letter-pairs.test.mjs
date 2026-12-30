import test from 'node:test';
import assert from 'node:assert/strict';
import { createCorrespondence, radius } from './letter-pairs.mjs';

// 4 and 13 begin at the same height, in the reverse of their landing order.
const pairs = [[4, 13], [0, 16]];
const ends = new Map([[4, [-202, -78]], [13, [202, -78]], [0, [-202, 78]], [16, [202, 78]]]);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const norm = p => Math.hypot(p.x, p.y);
function near(actual, expected, eps = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} should be near ${expected}`);
}

test('count and indices must be integers in range, without coercion or duplicates', () => {
  const four = [[0, 1], [2, 3]];
  assert.equal(createCorrespondence(4, four)(0).dots.length, 4);
  for (const x of [undefined, null, false, '4', 4n, NaN, Infinity, -Infinity, 4.5]) {
    assert.throws(() => createCorrespondence(x, four), TypeError);
    assert.throws(() => createCorrespondence(17, [[0, 1], [2, x]]), TypeError);
  }
  for (const count of [-1, 0, 3, 2 ** 32, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => createCorrespondence(count, four), RangeError);
  }
  for (const bad of [[[-1, 1], [2, 3]], [[0, 1], [2, 4]], [[0, 0], [2, 3]], [[0, 1], [2, -0]]]) {
    assert.throws(() => createCorrespondence(4, bad), RangeError);
  }
});

test('both levels must be dense pairs, not merely four flattened values', () => {
  for (const bad of [undefined, null, {}, [], [0, 1, 2, 3], Array(2), [[0, 1]],
    [[0, 1], [2, 3], []], [[0], [1, 2, 3]], [[0, 1], null], [Array(2), [2, 3]],
    [[0, [1]], [2, 3]], [new Uint8Array([0, 1]), [2, 3]]]) {
    assert.throws(() => createCorrespondence(4, bad), TypeError);
  }
});

test('only finite progress; both holds extend beyond the scroll range', () => {
  const sample = createCorrespondence(17, pairs);
  for (const p of [undefined, null, true, '0.5', 1n, {}, NaN, Infinity, -Infinity]) {
    assert.throws(() => sample(p), TypeError);
  }
  for (const p of [-Number.MAX_VALUE, -1, 0.05, 0.10]) assert.deepEqual(sample(p), sample(0));
  for (const p of [0.90, 0.95, 2, Number.MAX_VALUE]) assert.deepEqual(sample(p), sample(1));
  for (const p of [0, 1]) assert.deepEqual(sample(p).letters.map(l => l.opacity), [0, 0]);
});

test('initial ring, frame schema and exact pair-to-endpoint mapping', () => {
  const sample = createCorrespondence(17, pairs);
  const start = sample(0), end = sample(1);
  assert.equal(radius, 144);
  assert.deepEqual(Object.keys(start).sort(), ['dots', 'letters']);
  assert.equal(start.dots.length, 17);
  assert.equal(start.letters.length, 2);
  for (const letter of start.letters) {
    assert.deepEqual(Object.keys(letter).sort(), ['angle', 'opacity', 'x', 'y']);
  }
  start.dots.forEach((dot, i) => {
    assert.deepEqual(Object.keys(dot).sort(), ['opacity', 'x', 'y']);
    assert.equal(dot.opacity, 1);
    near(dot.x, radius * Math.sin(i * 2 * Math.PI / 17));
    near(dot.y, -radius * Math.cos(i * 2 * Math.PI / 17));
    if (ends.has(i)) {
      const [x, y] = ends.get(i);
      assert.deepEqual(end.dots[i], { x, y, opacity: 1 });
    } else {
      assert.ok(norm(end.dots[i]) > radius);
      assert.equal(end.dots[i].opacity, 0);
    }
  });
});

test('snapshot both input rows; returned objects and arrays cannot contaminate later samples', () => {
  const source = pairs.map(row => [...row]);
  const sample = createCorrespondence(17, source);
  const reference = createCorrespondence(17, Object.freeze(pairs.map(row => Object.freeze([...row]))));
  source[0].reverse();
  source[1][0] = 999;
  source.length = 0;
  const frame = sample(0.7);
  assert.deepEqual(frame, reference(0.7));
  frame.dots[4].x = NaN;
  frame.letters[1].angle = 99;
  frame.dots.pop();
  frame.letters.reverse();
  for (const p of [0.7, 0.21, 0.37, 1]) assert.deepEqual(sample(p), reference(p));
});

test('reverse playback and arbitrary seeks reproduce the exact forward frames', () => {
  const sample = createCorrespondence(17, pairs);
  const frames = Array.from({ length: 101 }, (_, i) => structuredClone(sample(i / 100)));
  for (let i = 100; i >= 0; i--) assert.deepEqual(sample(i / 100), frames[i]);
  for (const i of [61, 22, 88, 30, 61, 0, 100, 45]) assert.deepEqual(sample(i / 100), frames[i]);
});

test('radial retreat, continuous motion, and clearance between all visible dots', () => {
  const sample = createCorrespondence(17, pairs);
  const initial = sample(0).dots;
  let previous = initial;
  for (let k = 1; k <= 500; k++) {
    const { dots, letters } = sample(k / 1000);
    assert.ok(letters.every(l => l.opacity === 0));
    dots.forEach((dot, i) => {
      const last = previous[i];
      assert.ok(distance(dot, last) < 8);
      assert.ok(Math.abs(dot.x) <= 310 && Math.abs(dot.y) <= 190);
      if (ends.has(i)) {
        assert.equal(dot.opacity, 1);
      } else {
        assert.ok(norm(dot) >= norm(last) - 1e-9);
        near(dot.x * initial[i].y, dot.y * initial[i].x);
        assert.ok(dot.opacity >= 0 && dot.opacity <= last.opacity);
        assert.ok(last.opacity - dot.opacity < 0.02);
        if (k === 160) {
          assert.ok(norm(dot) > radius);
          assert.ok(dot.opacity > 0 && dot.opacity < 1);
        }
      }
      for (let j = 0; j < i; j++) {
        if (dot.opacity && dots[j].opacity) assert.ok(distance(dot, dots[j]) > 16);
      }
    });
    previous = dots;
  }
  assert.deepEqual(previous, sample(1).dots);
});

function* orders(indices) {
  if (!indices.length) yield [];
  for (const first of indices) {
    for (const rest of orders(indices.filter(i => i !== first))) yield [first, ...rest];
  }
}

test('all 24 assignments avoid collisions, including swaps and adjacent starts', () => {
  for (const [count, ids] of [[4, [0, 1, 2, 3]], [17, [3, 4, 5, 6]], [64, [63, 0, 1, 2]]]) {
    const clearance = Math.min(16, 2 * radius * Math.sin(Math.PI / count) / 3);
    for (const [a, b, c, d] of orders(ids)) {
      const sample = createCorrespondence(count, [[a, b], [c, d]]);
      for (let k = 75; k <= 250; k++) {
        const { dots } = sample(k / 500);
        for (let i = 1; i < 4; i++) {
          for (let j = 0; j < i; j++) {
            assert.ok(distance(dots[ids[i]], dots[ids[j]]) >= clearance - 1e-9);
          }
        }
      }
    }
  }
});

// Host artwork, in viewBox units. The 44 x 28 envelope rotates about its center.
const envW = 22, envH = 14; // half-extents
const dotRadius = 8;
const outside = (dx, dy) => Math.hypot(Math.max(0, dx), Math.max(0, dy));

function dotLetterGap(dot, letter) {
  const c = Math.cos(letter.angle), s = Math.sin(letter.angle);
  const dx = dot.x - letter.x, dy = dot.y - letter.y;
  return outside(Math.abs(dx * c + dy * s) - envW, Math.abs(dy * c - dx * s) - envH) - dotRadius;
}

test('staggered flights after landing: rightward waves, tangent tilt, text and glyph clearance', () => {
  const sample = createCorrespondence(17, pairs);
  const landed = sample(1).dots;
  const flights = [[], []];
  const envelopeRadius = Math.hypot(envW, envH);
  let previous = sample(0).letters;
  for (let k = 1; k <= 1000; k++) {
    const { dots, letters } = sample(k / 1000);
    letters.forEach((l, row) => {
      const last = previous[row];
      assert.ok(l.x >= last.x && distance(l, last) < 2);
      assert.ok(Math.abs(l.y - (row ? 78 : -78)) <= 10);
      assert.ok(Math.abs(l.angle) < 0.2);
      assert.ok(l.opacity >= 0 && l.opacity <= 1);
      assert.ok(Math.abs(l.opacity - last.opacity) < 0.09);
      if (!l.opacity) return;
      flights[row].push({ ...l, k });
      assert.deepEqual(dots, landed);
      const extentY = envW * Math.abs(Math.sin(l.angle)) + envH * Math.abs(Math.cos(l.angle));
      assert.ok(Math.abs(l.y) + extentY < 110);
      for (const dot of dots) {
        if (dot.opacity) assert.ok(dotLetterGap(dot, l) > 5);
      }
      if (l.x - last.x > 0.05) near(l.angle, Math.atan2(l.y - last.y, l.x - last.x), 0.01);
    });
    assert.ok(letters[1].y - letters[0].y > 2 * envelopeRadius);
    previous = letters;
  }
  for (const [row, flight] of flights.entries()) {
    const y = row ? 78 : -78;
    assert.ok(flight.length > 100);
    assert.ok(flight[0].x < -150 && flight.at(-1).x > 150);
    assert.ok(flight.some(l => l.opacity === 1 && l.y < y - 5));
    assert.ok(flight.some(l => l.opacity === 1 && l.y > y + 5));
  }
  assert.ok(flights[0][0].k + 50 < flights[1][0].k);
  assert.ok(flights[0].at(-1).k + 50 < flights[1].at(-1).k);
});

const takePairs = [[0, 1], [2, 3]];
const cast = takePairs.flat();
const nameW = 60, nameH = 14; // 120 x 28, from baseline - 28 to baseline
const nameCenter = (dot, baseline = 43) => ({ x: dot.x, y: dot.y + baseline - nameH });

test('17-person take: four names clear one another and all visible dots from .36 through landing', t => {
  const sample = createCorrespondence(17, takePairs);
  let min = Infinity, closest;
  for (let k = 360; k <= 510; k++) {
    const { dots } = sample(k / 1000);
    const names = cast.map(i => nameCenter(dots[i]));
    names.forEach((a, i) => {
      for (let j = 0; j < i; j++) {
        const b = names[j];
        const gap = outside(Math.abs(a.x - b.x) - 2 * nameW, Math.abs(a.y - b.y) - 2 * nameH);
        if (gap < min) {
          min = gap;
          closest = `${cast[j]}/${cast[i]} at ${k / 1000}`;
        }
      }
      dots.forEach((d, j) => {
        if (!d.opacity) return;
        const gap = outside(Math.abs(a.x - d.x) - nameW, Math.abs(a.y - d.y) - nameH) - dotRadius;
        assert.ok(gap >= (j === cast[i] ? 7 - 1e-9 : 52), `name ${cast[i]} vs dot ${j} at ${k / 1000}`);
      });
    });
  }
  t.diagnostic(`Closest names: ${closest}, gap ${min.toFixed(3)}`);
  assert.ok(min > 75);
});

// Separating axes of the name (x,y) and the envelope (local x,y).
// Negative = penetration depth with reversed sign; positive = separation lower bound.
function nameLetterGap(name, letter) {
  const dx = name.x - letter.x, dy = name.y - letter.y;
  const c = Math.cos(letter.angle), s = Math.sin(letter.angle);
  const C = Math.abs(c), S = Math.abs(s);
  return Math.max(
    Math.abs(dx) - nameW - envW * C - envH * S,
    Math.abs(dy) - nameH - envW * S - envH * C,
    Math.abs(dx * c + dy * s) - envW - nameW * C - nameH * S,
    Math.abs(dy * c - dx * s) - envH - nameW * S - nameH * C,
  );
}

test('a centered 44 x 28 envelope can clip a name by rotation alone', () => {
  const sender = nameCenter({ x: -202, y: -78 });
  const letter = { x: -166, y: -78, angle: 0 };
  near(nameLetterGap(sender, letter), 1);
  assert.ok(nameLetterGap(sender, { ...letter, angle: -0.15 }) < -2);
});

test('17-person take: bound name contacts during fades and full flights, including a persistent end layout', t => {
  const sample = createCorrespondence(17, takePairs);
  // Known risk windows at +43, not required collisions: a future fix can shrink or remove them.
  const windows = [[0.50, 0.535], [0.713, 0.78], [0.62, 0.655], [0.833, 0.90]];
  const hits = cast.map(() => ({ min: Infinity }));
  for (let k = 48000; k <= 90000; k++) {
    const p = k / 100000;
    const { dots, letters } = sample(p);
    letters.forEach((letter, row) => {
      if (!letter.opacity) return;
      cast.forEach((id, i) => {
        const gap = nameLetterGap(nameCenter(dots[id]), letter);
        // Optional static caption rail; this does not change the animation.
        assert.ok(nameLetterGap(nameCenter(dots[id], 56), letter) > 2);
        if (gap > 0) return;
        const [start, end] = windows[i];
        assert.ok(row === Math.floor(i / 2) && p > start && p < end && gap > -3,
          `letter ${row} vs name ${id} at ${p}: ${gap}`);
        if (p <= 0.51) assert.ok(letter.opacity < 0.005 && gap > -2.2);
        const hit = hits[i];
        hit.first ??= p;
        hit.last = p;
        if (gap < hit.min) Object.assign(hit, { min: gap, at: p });
      });
    });
  }
  hits.forEach(({ first, last, min, at }, i) => {
    if (first != null) t.diagnostic(`Name ${cast[i]}: contact ${first}..${last}, gap ${min.toFixed(3)} at ${at}`);
  });
});
