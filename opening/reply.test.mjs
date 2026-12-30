import assert from 'node:assert/strict';
import test from 'node:test';
import { replyPose, replyTurn } from './reply.mjs';

const phases = [
  ['approach', 0, 183],
  ['turn', 183, 236],
  ['settle', 236, 479],
];

test('exact exposures and clamped shutter samples at 60 fps', () => {
  for (const f of [-Number.MAX_VALUE, -0.25, 0]) {
    assert.deepEqual(replyPose(f), { turn: 0, approach: 0, settle: 0 });
  }
  assert.deepEqual(replyPose(183), { turn: 0, approach: 1, settle: 0 });
  assert.deepEqual(replyPose(209.5), { turn: 0.5, approach: 1, settle: 0 });
  assert.deepEqual(replyPose(236), { turn: 1, approach: 1, settle: 0 });
  for (const f of [479, 479.25, 480, Number.MAX_VALUE]) {
    assert.deepEqual(replyPose(f), { turn: 1, approach: 1, settle: 1 });
  }
});

test('each channel advances only in its own interval, without overshoot or speed spikes', () => {
  const step = 0.25;
  for (const [key, start, end] of phases) {
    let prev = 0;
    for (let f = 0; f <= 479; f += step) {
      const value = replyPose(f)[key];
      const label = `${key} at ${f}`;
      if (f <= start) assert.equal(value, 0, label);
      else if (f >= end) assert.equal(value, 1, label);
      else assert.ok(prev < value && value < 1, label);
      assert.ok((value - prev) / step <= 1.5 / (end - start) + 1e-12, label);
      prev = value;
    }
  }
});

test('velocity and acceleration match on both sides of every ramp join', () => {
  for (const [key, start, end] of phases) {
    const span = end - start;
    for (let i = 0; i <= 3; i++) {
      const f = start + i * span / 3;
      const speed = i === 0 || i === 3 ? 0 : 1.5 / span;
      for (const h of [-0.01, 0.01]) {
        const [a, b, c, d] = [0, 1, 2, 3].map(n => replyPose(f + n * h)[key]);
        const velocity = (-3 * a + 4 * b - c) / (2 * h);
        const acceleration = (2 * a - 5 * b + 4 * c - d) / (h * h);
        assert.ok(Math.abs(velocity - speed) < 1e-7, `${key} velocity at ${f}`);
        assert.ok(Math.abs(acceleration) < 1e-7, `${key} acceleration at ${f}`);
      }
    }
  }
});

test('scroll-only turn matches fractional frame samples in reverse and cruises through centre', () => {
  assert.equal(replyTurn(-0.1), 0);
  assert.equal(replyTurn(1.1), 1);
  for (let i = 100; i >= 0; i--) {
    const u = i / 100;
    const turn = replyTurn(u);
    assert.ok(Math.abs(turn - replyPose(183 + 53 * u).turn) < 1e-12);
    assert.ok(Math.abs(turn + replyTurn(1 - u) - 1) < 1e-12);
    if (u >= 1 / 3 && u <= 2 / 3) assert.ok(Math.abs(turn - 0.5 - 1.5 * (u - 0.5)) < 1e-12);
  }
});

test('fractional seeks across pages are independent of playback order', () => {
  const frames = [235.875, 0.5, 478.25, 183.125, 312.625, 97.25];
  const samples = frames.map(replyPose);
  for (let i = frames.length - 1; i >= 0; i--) {
    assert.deepEqual(replyPose(frames[i]), samples[i]);
  }
});
