import test from 'node:test';
import assert from 'node:assert/strict';
import { createRipple, createRollCall, hitBead, orbit, stepGuest } from './ripple.mjs';

const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

test('the original orbit still starts on the positive x axis', () => {
  assert.deepEqual(orbit(4, 12)[0], {x: 12, y: 0});
});

test('a narrow, varied reflection resolves into clockwise targets from twelve o’clock', () => {
  for (let count = 4; count <= 32; count++) {
    const frame = createRipple(count);
    const first = frame(0);
    const last = frame(1);
    assert.deepEqual(Object.keys(first).sort(), ['beads', 'rings']);
    assert.equal(first.beads.length, count);
    assert.equal(last.beads.length, count);
    assert.ok(first.beads.some(b => b.y < -110));
    assert.ok(first.beads.some(b => b.y > 110));
    assert.ok(new Set(first.beads.map(b => b.x)).size > 1);
    assert.ok(new Set(first.beads.map(b => b.opacity)).size > 1);
    for (const {x, r, opacity} of first.beads) {
      assert.ok(Math.abs(x) < 12 && r > 0 && r < 3);
      assert.ok(opacity > 0 && opacity < 0.75);
    }
    assert.deepEqual(last.beads[0], {x: 0, y: -162, opacity: 1, r: 5});
    last.beads.forEach((b, i) => {
      const angle = 2 * Math.PI * i / count;
      assert.ok(Math.abs(b.x - 162 * Math.sin(angle)) < 1e-9);
      assert.ok(Math.abs(b.y + 162 * Math.cos(angle)) < 1e-9);
      assert.equal(b.r, 5);
      assert.equal(b.opacity, 1);
    });
    for (const ring of [...first.rings, ...last.rings]) assert.equal(ring.opacity, 0);
  }
});

test('all counts keep the full marks inside the viewBox and the title area clear', () => {
  for (let count = 4; count <= 32; count++) {
    const frame = createRipple(count);
    for (let step = 0; step <= 200; step++) {
      const {beads, rings} = frame(step / 200);
      assert.equal(beads.length, count);
      assert.equal(rings.length, 3);
      for (const {x, y, r, opacity} of beads) {
        assert.ok([x, y, r, opacity].every(Number.isFinite));
        assert.ok(opacity >= 0 && opacity <= 1 && r > 0);
        assert.ok(Math.max(Math.abs(x), Math.abs(y)) + r <= 200);
        assert.ok(Math.hypot(x, y) - r >= 36);
      }
      rings.forEach(({rx, ry, opacity}, i) => {
        assert.ok([rx, ry, opacity].every(Number.isFinite));
        assert.ok(opacity >= 0 && opacity <= 1);
        assert.ok(36 <= ry && ry <= rx && rx < 200);
        if (i > 0) {
          assert.ok(rx - rings[i - 1].rx > 6);
          assert.ok(ry - rings[i - 1].ry > 6);
        }
      });
    }
  }
});

test('each wave expands, rounds out and fades; the drops ease into place', () => {
  const frame = createRipple(17);
  const early = frame(0.28).rings;
  const middle = frame(0.55).rings;
  const late = frame(0.85).rings;
  middle.forEach(({rx, ry, opacity}, i) => {
    assert.ok(early[i].rx < rx && rx < late[i].rx);
    assert.ok(early[i].ry / early[i].rx < 0.5);
    assert.ok(ry / rx > 0.5 && ry / rx < 0.9);
    assert.ok(late[i].ry / late[i].rx > 0.9);
    assert.ok(opacity > 0.2 && early[i].opacity < opacity && late[i].opacity < opacity);
  });
  const [a, b, c, d] = [0.78, 0.8, 0.98, 1].map(t => frame(t).beads);
  d.forEach((end, i) => assert.ok(distance(c[i], end) < distance(a[i], b[i]) / 2));
});

test('indexed paths stay continuous and wind around the center instead of crossing it', () => {
  for (const count of [4, 17, 32]) {
    const frame = createRipple(count);
    let previous = frame(0);
    const swept = Array(count).fill(0);
    for (let step = 1; step <= 1000; step++) {
      const next = frame(step / 1000);
      next.beads.forEach((b, i) => {
        const a = previous.beads[i];
        assert.ok(distance(a, b) < 2.5, `jump at ${count}:${i}, step ${step}`);
        assert.ok(Math.abs(a.r - b.r) < 0.01);
        assert.ok(Math.abs(a.opacity - b.opacity) < 0.005);
        // Signed angular increments stay valid across the -pi/pi seam.
        swept[i] += Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
      });
      next.rings.forEach((b, i) => {
        const a = previous.rings[i];
        assert.ok(Math.abs(a.rx - b.rx) < 0.1);
        assert.ok(Math.abs(a.ry - b.ry) < 0.35);
        assert.ok(Math.abs(a.opacity - b.opacity) < 0.005);
      });
      previous = next;
    }
    for (const angle of swept) assert.ok(angle > Math.PI * 0.9);
  }
});

test('rejects invalid inputs and clamps finite progress at either boundary', () => {
  for (const count of [3, 33, 4.5, NaN, Infinity, '8', null, undefined]) {
    assert.throws(() => createRipple(count), RangeError);
  }
  const frame = createRipple(4);
  assert.deepEqual(frame(-1), frame(0));
  assert.deepEqual(frame(1.01), frame(1));
  for (const t of [NaN, Infinity, -Infinity, '0.5', null, undefined]) {
    assert.throws(() => frame(t), TypeError);
  }
});

test('reverse playback, interleaved instances and edited frames are independent', () => {
  const a = createRipple(13);
  const b = createRipple(13);
  const other = createRipple(32);
  const times = [0, 0.07, 0.2, 0.301, 0.55, 0.72, 0.999, 1];
  const forward = times.map(t => structuredClone(a(t)));
  const reference = structuredClone(other(0.45));
  for (let i = times.length - 1; i >= 0; i--) {
    const t = times[i];
    const result = a(t);
    assert.deepEqual(result, forward[i]);
    result.beads[0].x = NaN;
    result.rings[1].rx = -1;
    result.beads.pop();
    result.rings.reverse();
    assert.deepEqual(other(0.45), reference);
    assert.deepEqual(b(t), forward[i]);
    assert.deepEqual(a(t), forward[i]);
  }
});

test('hit radius is an inclusive CSS pixel distance on small and large offset SVGs', () => {
  const frame = createRipple(4)(1);
  for (const bounds of [
    {left: 17.25, top: 62.5, width: 310, height: 310},
    {left: -421.5, top: -80.25, width: 1600, height: 1600}
  ]) {
    // The first center is 38 viewBox units below the top edge.
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height * 38 / 400;
    assert.equal(hitBead(frame, bounds, x + 22, y), 0);
    assert.equal(hitBead(frame, bounds, x + 22.01, y), -1);
    assert.equal(hitBead(frame, bounds, x + 16, y + 16), -1);
    assert.equal(hitBead(frame, bounds, x + 3, y + 4, 5), 0);
    assert.equal(hitBead(frame, bounds, x + 3, y + 4, 4.99), -1);
  }
});

test('overlapping mobile targets choose the nearest, then the lower index, including the seam', () => {
  const frame = createRipple(32)(1);
  const bounds = {left: 8.75, top: -19.5, width: 310, height: 310};
  const points = frame.beads.map(({x, y}) => ({
    x: bounds.left + (200 + x) * bounds.width / 400,
    y: bounds.top + (200 + y) * bounds.height / 400
  }));
  points.forEach((a, i) => {
    const j = (i + 1) % points.length;
    const b = points[j];
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    assert.equal(hitBead(frame, bounds, mx, my), Math.min(i, j));
    assert.equal(hitBead(frame, bounds, (mx + b.x) / 2, (my + b.y) / 2), j);
  });
  assert.deepEqual(frame, createRipple(32)(1));
});

test('xMidYMid meet rejects both kinds of letterbox even within 22px of a bead', () => {
  const frame = createRipple(4)(1);
  const wide = {left: 10, top: 20, width: 420, height: 200}; // x: 120..320
  assert.equal(hitBead(frame, wide, 301, 120, 1), 1);
  assert.equal(hitBead(frame, wide, 320, 120), 1);
  assert.equal(hitBead(frame, wide, 321, 120), -1);
  assert.equal(hitBead(frame, wide, 119, 120), -1);
  assert.equal(hitBead(frame, wide, 220, 19), -1);

  const tall = {left: -30, top: 75, width: 200, height: 440}; // y: 195..395
  assert.equal(hitBead(frame, tall, 70, 214, 1), 0);
  assert.equal(hitBead(frame, tall, 70, 376, 1), 2);
  assert.equal(hitBead(frame, tall, 70, 194), -1);
  assert.equal(hitBead(frame, tall, 70, 396), -1);
});

test('the title stays inactive even when the touch radius reaches across it', () => {
  const frame = createRipple(4)(1);
  const tiny = {left: 0, top: 0, width: 40, height: 40};
  assert.equal(hitBead(frame, tiny, 20, 20), -1);
  assert.equal(hitBead(frame, tiny, 20, 16.4), -1); // 36 units from center
  assert.equal(hitBead(frame, tiny, 20, 16.39), 0);
  assert.equal(hitBead(frame, tiny, 20, 3.8), 0);
  const large = {left: 50, top: 100, width: 800, height: 800};
  assert.equal(hitBead(frame, large, 450, 440, 400), -1);
});

test('invalid hit inputs miss; bad bead coordinates do not renumber valid targets', () => {
  const frame = createRipple(4)(1);
  const bounds = {left: 0, top: 0, width: 400, height: 400};
  for (const value of [NaN, Infinity, -Infinity, null, '200']) {
    assert.equal(hitBead(frame, bounds, value, 38), -1);
    assert.equal(hitBead(frame, bounds, 200, value), -1);
    assert.equal(hitBead(frame, bounds, 200, 38, value), -1);
  }
  assert.equal(hitBead(frame, bounds, 200, 38, -1), -1);
  for (const change of [{width: 0}, {height: -1}, {left: NaN}, {top: Infinity}]) {
    assert.equal(hitBead(frame, {...bounds, ...change}, 200, 38), -1);
  }
  assert.equal(hitBead(frame, null, 200, 38), -1);
  assert.equal(hitBead(null, bounds, 200, 38), -1);
  assert.equal(hitBead({beads: []}, bounds, 200, 38), -1);
  assert.equal(hitBead({beads: [{x: 201, y: 0}]}, bounds, 399, 200), -1);
  const beads = [null, {x: NaN, y: -162}, {x: '0', y: -162}, {x: 0, y: -162}];
  assert.equal(hitBead({beads}, bounds, 200, 38), 3);
});

test('170 frames visit all 17 guests once, accelerating into a 34-frame featured hold', () => {
  const sample = createRollCall(17, 14);
  const runs = [];
  for (let f = 0; f < 170; f++) {
    const {index, phase, glow} = sample(f / 169);
    assert.ok(phase >= 0 && phase <= 1);
    assert.equal(glow.length, 17);
    assert.ok(glow.every(g => Number.isFinite(g) && g >= 0 && g <= 1));
    if (index !== -1) {
      assert.ok(glow.every((g, i) => i === index || g < glow[index]));
    }
    if (runs.at(-1)?.index !== index) runs.push({index, frames: 0, lastPhase: -1});
    const run = runs.at(-1);
    assert.ok(phase > run.lastPhase);
    run.lastPhase = phase;
    run.frames++;
  }
  assert.deepEqual(runs.map(r => r.index),
    [-1, 15, 16, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, -1]);
  assert.equal(runs[0].frames, 14);
  assert.equal(runs.at(-2).frames, 34);
  assert.equal(runs.at(-1).frames, 14);

  // Compare groups to avoid rounding individual holds to whole video frames.
  const ordinary = runs.slice(1, -2);
  const quarters = [0, 4, 8, 12].map(i =>
    ordinary.slice(i, i + 4).reduce((sum, r) => sum + r.frames, 0));
  for (let i = 1; i < quarters.length; i++) assert.ok(quarters[i] < quarters[i - 1]);
});

test('local phase resets at cuts; only visited lights trail and the last one fades out', () => {
  const sample = createRollCall(5, 2); // 3, 4, 0, 1, 2
  const dark = [0, 0, 0, 0, 0];
  assert.deepEqual(sample(0), {index: -1, phase: 0, glow: dark});
  assert.deepEqual(sample(0.04), {index: -1, phase: 0.5, glow: dark});
  assert.deepEqual(sample(0.08), {index: 3, phase: 0, glow: [0, 0, 0, 1, 0]});
  const {index, glow} = sample(0.65);
  assert.equal(index, 1);
  assert.ok(glow[1] > glow[0] && glow[0] > glow[4] && glow[4] > glow[3] && glow[3] > 0);
  assert.equal(glow[2], 0);
  assert.equal(sample(0.72).index, 2);
  assert.equal(sample(0.72).phase, 0);
  assert.ok(Math.abs(sample(0.82).phase - 0.5) < 1e-12);
  assert.ok(sample(0.82).glow[1] < sample(0.72).glow[1]);
  assert.deepEqual(sample(0.92), {index: -1, phase: 0, glow: [0, 0, 1, 0, 0]});
  const halfway = sample(0.96);
  assert.ok(Math.abs(halfway.phase - 0.5) < 1e-12);
  assert.ok(halfway.glow[2] > 0 && halfway.glow[2] < 1);
  assert.ok(sample(0.99).glow[2] < halfway.glow[2]);
  assert.deepEqual(sample(1), {index: -1, phase: 1, glow: dark});
});

test('roll call is reproducible in reverse and on arbitrary seeks with fresh glow arrays', () => {
  const sample = createRollCall(17, 5);
  const forward = Array.from({length: 170}, (_, f) => structuredClone(sample(f / 169)));
  for (let f = 169; f >= 0; f--) assert.deepEqual(sample(f / 169), forward[f]);
  const other = createRollCall(17, 16);
  for (const f of [125, 0, 168, 52, 169, 14, 125]) {
    sample(f / 169).glow.fill(-1);
    other(f / 169);
    assert.deepEqual(sample(f / 169), forward[f]);
  }
});

test('singleton, small and full rosters have no skipped or repeated guests', () => {
  const solo = createRollCall(1, 0);
  assert.equal(solo(0.08).index, 0);
  assert.ok(Math.abs(solo(0.5).phase - 0.5) < 1e-12);
  assert.deepEqual(solo(0.9).glow, [1]);
  assert.equal(solo(0.92).index, -1);
  for (const count of [1, 2, 3, 4, 32]) {
    const sample = createRollCall(count, count - 1);
    const order = [];
    for (let f = 0; f < 170; f++) {
      const {index, glow} = sample(f / 169);
      assert.equal(glow.length, count);
      if (index !== order.at(-1)) order.push(index);
    }
    assert.deepEqual(order, [-1, ...Array.from({length: count}, (_, i) => i), -1]);
  }
});

test('web navigation includes the overview in both directions', () => {
  for (const count of [1, 2, 3, 17, 32]) {
    let index = -1;
    for (let i = 0; i < count; i++) {
      index = stepGuest(count, index, 1);
      assert.equal(index, i);
    }
    assert.equal(stepGuest(count, index, 1), -1);
    index = -1;
    for (let i = count - 1; i >= 0; i--) {
      index = stepGuest(count, index, -1);
      assert.equal(index, i);
    }
    assert.equal(stepGuest(count, index, -1), -1);
  }
});

test('guest APIs reject invalid inputs and clamp finite progress', () => {
  for (const count of [0, 33, 2.5, NaN, '17']) {
    assert.throws(() => createRollCall(count, 0), RangeError);
    assert.throws(() => stepGuest(count, -1, 1), RangeError);
  }
  assert.throws(() => createRollCall(17, -1), RangeError);
  for (const index of [-2, 17, 1.5, NaN, undefined]) {
    assert.throws(() => createRollCall(17, index), RangeError);
    assert.throws(() => stepGuest(17, index, 1), RangeError);
  }
  for (const direction of [0, 2, -2, '1', undefined]) {
    assert.throws(() => stepGuest(17, -1, direction), RangeError);
  }
  const sample = createRollCall(17, 0);
  assert.deepEqual(sample(-0.1), sample(0));
  assert.deepEqual(sample(1.5), sample(1));
  for (const t of [NaN, Infinity, -Infinity, '0.5', null]) {
    assert.throws(() => sample(t), TypeError);
  }
});
