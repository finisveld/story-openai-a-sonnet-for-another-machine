import assert from 'node:assert/strict';
import test from 'node:test';
import { DURATION, FPS, OFFSET, pose } from './camera.mjs';

const STEP = 0.25;

test('exact first and last exposures, including clamped shutter samples', () => {
  assert.deepEqual([FPS, DURATION, OFFSET], [60, 12, 1640]);
  const first = { x: 0, y: 0, zoom: 1, roll: -1, lift: 0, shade: 0 };
  const last = { x: 1660, y: -30, zoom: 1.075, roll: 0, lift: 1, shade: 1 };
  for (const f of [-Number.MAX_VALUE, -0.25, 0]) assert.deepEqual(pose(f), first);
  for (const f of [719, 719.25, Number.MAX_VALUE]) assert.deepEqual(pose(f), last);
});

test('all channels are C2 at the clamps, joins and mirrored midpoints', () => {
  for (const f of [0, 270, 320, 359.5, 370, 664, 691.5, 719]) {
    for (const key of Object.keys(pose(f))) {
      const at = dt => pose(f + dt)[key];
      // Second-order one-sided differences, both evaluated at f.
      const velocity = h => (-3 * at(0) + 4 * at(h) - at(2 * h)) / (2 * h);
      const acceleration = h =>
        (2 * at(0) - 5 * at(h) + 4 * at(2 * h) - at(3 * h)) / (h * h);
      const label = `${key} at frame ${f}`;
      assert.ok(Math.abs(at(-1e-8) - at(1e-8)) < 1e-6, `value: ${label}`);
      assert.ok(Math.abs(velocity(-0.01) - velocity(0.01)) < 1e-5, `velocity: ${label}`);
      assert.ok(Math.abs(acceleration(-0.01) - acceleration(0.01)) < 1e-5, `acceleration: ${label}`);
    }
  }
});

function checkHoldCorners({ halfWidth, top, bottom, margin }) {
  for (const [start, end, column] of [[0, 270, 0], [370, 719, OFFSET]]) {
    for (let f = start; f <= end; f += STEP) {
      const { x, y, zoom, roll } = pose(f);
      const angle = roll * Math.PI / 180;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      for (const dx of [column - halfWidth - x, column + halfWidth - x]) {
        for (const dy of [top - y, bottom - y]) {
          const sx = zoom * (c * dx - s * dy);
          const sy = zoom * (s * dx + c * dy);
          assert.ok(Math.abs(sx) <= 960 - margin && Math.abs(sy) <= 540 - margin,
            `corner at (${sx}, ${sy}) relative to screen centre at frame ${f}`);
        }
      }
    }
  }
}

test('main text clears all four edges by 48 pixels on both holds', () => {
  checkHoldCorners({ halfWidth: 710, top: -355, bottom: 355, margin: 48 });
});

test('folio strip clears all four edges by 20 pixels on both holds', () => {
  checkHoldCorners({ halfWidth: 780, top: -504, bottom: -474, margin: 20 });
});

test('one directed sweep with slow drift on both holds and a bounded peak', () => {
  let prev = pose(0);
  let peak = 0;
  for (let f = STEP; f <= 719; f += STEP) {
    const p = pose(f);
    const speed = Math.hypot(p.x - prev.x, p.y - prev.y) / STEP;
    peak = Math.max(peak, speed);
    assert.ok(p.x >= prev.x && p.y <= prev.y, `reversal at ${f}`);
    if (f <= 270 || f > 370) assert.ok(speed < 1, `fast drift at ${f}`);
    else assert.ok(p.x <= OFFSET, `handoff overshoot at ${f}`);
    prev = p;
  }
  assert.ok(peak < 40, `peak speed ${peak}`);
  assert.ok(pose(370).x - pose(270).x > 0.95 * OFFSET);
  assert.ok(pose(0).zoom < pose(270).zoom);
  assert.ok(pose(320).zoom < Math.min(pose(270).zoom, pose(370).zoom));
  assert.ok(pose(370).zoom < pose(719).zoom);
});

test('light travels throughout; curl is confined to frames 664–719', () => {
  let prev = pose(0);
  for (let f = STEP; f <= 719; f += STEP) {
    const p = pose(f);
    assert.ok(p.shade > prev.shade && p.shade - prev.shade < 0.004 * STEP, `shade at ${f}`);
    if (f <= 664) assert.equal(p.lift, 0);
    else assert.ok(p.lift > prev.lift && p.lift <= 1, `lift at ${f}`);
    prev = p;
  }
});

test('fractional seeks are unquantized and independent of playback order', () => {
  const frames = [318.125, 718.875, 0.5, 270.25, 691.5, 369.625, 522.25];
  const samples = frames.map(f => pose(f));
  for (let i = frames.length - 1; i >= 0; --i) {
    const f = frames[i];
    const p = pose(f);
    const before = pose(Math.floor(f));
    const after = pose(Math.ceil(f));
    assert.deepEqual(p, samples[i]);
    assert.ok(before.x < p.x && p.x < after.x);
    assert.ok(before.y > p.y && p.y > after.y);
  }
});
