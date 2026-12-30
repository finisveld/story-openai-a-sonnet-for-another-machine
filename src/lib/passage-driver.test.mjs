import test from 'node:test';
import assert from 'node:assert/strict';
import { createPassageDriver } from './passage-driver.mjs';

const still = progress => ({ progress, running: false });
const playing = progress => ({ progress, running: true });
const scrub = { director: true };
const resize = { reflow: true };

test('small scrolls cross the entry threshold; irregular RAF ticks finish without input', () => {
  const sample = createPassageDriver(720.5);
  for (const [i, p] of [0, 0.012, 0.034, 0.031, 0.059].entries()) {
    assert.deepEqual(sample(p, 41.75 * i), still(0));
  }
  const start = 211.25;
  assert.deepEqual(sample(0.06, start), playing(0));
  let previous = 0;
  for (const dt of [8.3, 25.2, 73, 360.25, 706.2]) {
    const frame = sample(0.06, start + dt);
    assert.equal(frame.running, true);
    assert.ok(frame.progress > previous && frame.progress < 1);
    previous = frame.progress;
  }
  assert.deepEqual(sample(0.06, start + 724.8), still(1));
  assert.deepEqual(sample(0.05, start + 900), still(1));
  assert.deepEqual(sample(0.02, start + 960), playing(1));
  assert.deepEqual(sample(0.02, start + 1700), still(0));
});

for (const from of [0, 1]) {
  test(`a fast drag from ${from} cancels playback and rebases the next read`, () => {
    const sample = createPassageDriver(800);
    const at = distance => from === 0 ? distance : 1 - distance;
    sample(from, 0);
    sample(at(0.12), 16.75);
    assert.deepEqual(sample(at(0.12), 416.75), playing(0.5));
    assert.deepEqual(sample(at(0.79), 433.25), still(1 - from));
    assert.deepEqual(sample(at(0.78), 450), still(1 - from));
    assert.deepEqual(sample(at(0.78), 1500), still(1 - from));
    assert.deepEqual(sample(at(0.74), 1516), playing(1 - from));
    assert.deepEqual(sample(at(0.74), 2316), still(from));
  });
}

test('only a single manual step strictly over 0.6 skips; travel is not cumulative', () => {
  const sample = createPassageDriver(800);
  sample(0.2, 0);
  assert.deepEqual(sample(0.8, 17), playing(0));
  const next = sample(0.88, 33);
  assert.equal(next.running, true);
  assert.ok(next.progress > 0 && next.progress < 1);
  assert.deepEqual(sample(0.279999, 50), still(0));
  // A queued RAF must not bring back the interrupted forward leg.
  assert.deepEqual(sample(0.28, 67), still(0));
  assert.deepEqual(sample(0.880001, 84), still(1));
});

test('resize beats even a large drag and preserves the read clock and completed scene', () => {
  const sample = createPassageDriver(800);
  sample(0, 0);
  sample(0.32, 10.25);
  sample(0.85, 110.25);
  assert.deepEqual(sample(0.18, 410.25, resize), playing(0.5));
  assert.ok(sample(0.17, 426.75).progress > 0.5);
  assert.deepEqual(sample(0.17, 810.25), still(1));
  assert.deepEqual(sample(0.12, 925, resize), still(1));
  assert.deepEqual(sample(0.11, 950), still(1));
  assert.deepEqual(sample(0.08, 1000), playing(1));
  assert.deepEqual(sample(0, 1016, resize), still(0));
});

test('navigation beats resize, cancels a director release and lasts just one frame', () => {
  const sample = createPassageDriver(800);
  sample(0.12, 0, scrub);
  sample(0.3, 16, scrub);
  assert.deepEqual(sample(0.32, 32, { jump: true, reflow: true }), still(0));
  assert.deepEqual(sample(0.87, 48, resize), still(0));
  assert.deepEqual(sample(0.87, 64), still(0));
  assert.deepEqual(sample(0.91, 80), playing(0));
  assert.deepEqual(sample(0.91, 210, { jump: true }), still(1));
  assert.deepEqual(sample(0.91, 1200), still(1));
});

test('director is exact across large seeks, holds and hash changes; read can take over', () => {
  const sample = createPassageDriver(800);
  assert.deepEqual(sample(0.09, 0, scrub), still(0.09));
  assert.deepEqual(sample(0.95, 16.67, { director: true, jump: true }), still(0.95));
  assert.deepEqual(sample(0.84375, 33.33, scrub), still(0.84375));
  assert.deepEqual(sample(0.84375, 1400, scrub), still(0.84375));
  assert.deepEqual(sample(0.84375, 1416), playing(0.84375));
  const reversing = sample(0.85, 1516);
  assert.ok(reversing.progress < 0.84375 && reversing.progress > 0.5);
  assert.deepEqual(sample(0.89, 1516), reversing);
  assert.ok(sample(0.89, 1550).progress > reversing.progress);
  assert.deepEqual(sample(0.89, 2000), still(1));
});

test('director resize is exact but does not make a forward scrub run backward', () => {
  const sample = createPassageDriver(800);
  sample(0.1, 0, scrub);
  sample(0.92, 16, scrub);
  assert.deepEqual(sample(0.19, 32, { director: true, reflow: true }), still(0.19));
  assert.deepEqual(sample(0.19, 48), playing(0.19));
  assert.deepEqual(sample(0.19, 848), still(1));
});

test('coalesced resizes on director entry and exit never imply scroll direction', () => {
  const sample = createPassageDriver(800);
  sample(0, 0);
  sample(0.42, 16);
  assert.deepEqual(sample(0.15, 32, { director: true, reflow: true }), still(0.15));
  assert.deepEqual(sample(0.86, 48, resize), playing(0.15));
  assert.deepEqual(sample(0.86, 848), still(1));
});

test('reduced always renders the complete frame; restore resets at the current page', () => {
  const sample = createPassageDriver(800);
  sample(0, 0);
  sample(0.2, 10);
  assert.deepEqual(sample(0.2, 410), playing(0.5));
  assert.deepEqual(sample(0, 420, { reduced: true }), still(1));
  assert.deepEqual(sample(0.85, 450, { reduced: true, director: true }), still(1));
  assert.deepEqual(sample(0.1, 800, { reduced: true, jump: true, reflow: true }), still(1));
  assert.deepEqual(sample(0.18, 820, resize), still(0));
  assert.deepEqual(sample(0.18, 1800), still(0));
  assert.deepEqual(sample(0.22, 1816), playing(0));
});

test('restoring directly into director forgets the old direction and synthetic end', () => {
  const sample = createPassageDriver(800);
  sample(0.9, 0, scrub);
  sample(0.8, 10, scrub);
  sample(0.1, 20, { reduced: true });
  assert.deepEqual(sample(0.71, 30, scrub), still(0.71));
  assert.deepEqual(sample(0.71, 40), playing(0.71));
  assert.deepEqual(sample(0.71, 840), still(1));
});

test('drivers isolate history and inherit midpoint, clamping and duration rules', () => {
  const a = createPassageDriver(400);
  const b = createPassageDriver(0);
  assert.deepEqual(a(0.5, 0), still(1));
  assert.deepEqual(a(0.43, 10), playing(1));
  assert.deepEqual(b(0.5, 0, scrub), still(0.5));
  assert.deepEqual(b(0.2, 10), still(0));
  assert.deepEqual(a(0.43, 210), playing(0.5));
  assert.deepEqual(a(-0.2, 215), still(0));
  assert.deepEqual(b(1.2, 220, scrub), still(1));
  assert.throws(() => createPassageDriver(-1), RangeError);
});
