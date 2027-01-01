import test from 'node:test';
import assert from 'node:assert/strict';
import { createGestureBurst, settleShot, settlePosition } from './shot-settle.mjs';

const desktop = Object.freeze({
  stops: Object.freeze([1000, 1600, 2500, 3100]),
  origin: 1600, y: 1700, elapsed: 80, viewport: 1000,
});
const phone = {
  stops: [320.25, 800.5, 1480.75, 1920.75],
  origin: 1481, y: 1400.5, elapsed: 140, viewport: 800,
};
const read = changes => settleShot({ ...desktop, ...changes });

test('desktop: finish in the gesture direction, not toward the nearest stop', () => {
  assert.deepEqual(settleShot(desktop), { from: 1700, to: 2500, duration: 1020 });
  assert.deepEqual(read({ y: 1500 }), { from: 1500, to: 1000, duration: 825 });
  assert.deepEqual(read({ origin: 1900, y: 2000 }), { from: 2000, to: 2500, duration: 825 });
  assert.deepEqual(read({ origin: 2100, y: 2000 }), { from: 2000, to: 1600, duration: 760 });
});

test('phone: tolerate a rounded start on either side, preserve fractional endpoints', () => {
  assert.deepEqual(settleShot(phone), { from: 1400.5, to: 800.5, duration: 988 });
  assert.deepEqual(settleShot({ ...phone, origin: 800, y: 880.75 }),
    { from: 880.75, to: 1480.75, duration: 988 });
  assert.equal(settleShot({ ...phone, origin: 1482 }), null);
});

test('edges can start a gesture; neither sample may be outside the shot', () => {
  assert.equal(read({ origin: 1000, y: 1100 }).to, 1600);
  assert.equal(read({ origin: 3100, y: 3000 }).to, 2500);
  assert.equal(read({ origin: 999.75, y: 1100 }), null);
  assert.equal(read({ origin: 3100.25, y: 3000 }), null);
  assert.equal(read({ origin: 1100, y: 980 }), null);
  assert.equal(read({ origin: 3000, y: 3120 }), null);
});

test('no re-launch on arrival, including within 8px of either end of a beat', () => {
  assert.equal(read({ origin: 1100, y: 1000 }), null);
  assert.equal(read({ origin: 3000, y: 3100 }), null);
  assert.equal(read({ origin: 1500, y: 1600 }), null);
  assert.equal(read({ origin: 2400, y: 2492 }), null);
  assert.equal(read({ origin: 2600, y: 2508 }), null);
  assert.deepEqual(read({ origin: 2400, y: 2491 }), { from: 2491, to: 2500, duration: 506 });
});

test('crossing a stop in either direction must not buy another beat', () => {
  assert.equal(read({ origin: 1580, y: 1640 }), null);
  assert.equal(read({ origin: 1640, y: 1580 }), null);
  assert.equal(read({ stops: [100, 140, 180, 240], origin: 100, y: 210 }), null);
  // Rounding tolerance must not skip a distinct stop next to the exact origin.
  assert.equal(read({ stops: [1000, 1600, 1600.5, 2500] }), null);
});

test('independent tiny bursts do not accumulate, even far from a stop', () => {
  for (let origin = 1900; origin < 2000; origin += 4) {
    assert.equal(read({ origin, y: origin + 4 }), null);
    assert.equal(read({ origin, y: origin - 4 }), null);
  }
  assert.equal(read({ origin: 2000, y: 2000 }), null);
  assert.equal(read({ origin: 1988.25, y: 2000 }), null);
  assert.deepEqual(read({ origin: 1988, y: 2000 }), { from: 2000, to: 2500, duration: 825 });
});

test('one wheel notch is allowed; larger flings and slow jumps are not', () => {
  assert.deepEqual(read({ y: 1720, elapsed: 0 }), { from: 1720, to: 2500, duration: 1007 });
  assert.equal(read({ y: 1721, elapsed: 0 }), null);
  assert.equal(read({ y: 1750, elapsed: 100 }).to, 2500); // exactly 1.5px/ms
  assert.equal(read({ y: 1751, elapsed: 100 }), null);
  assert.equal(read({ origin: 2000, y: 1800, elapsed: 60 }), null);
  assert.deepEqual(read({ y: 2100, elapsed: 600 }), { from: 2100, to: 2500, duration: 760 });
  assert.equal(read({ y: 2100.25, elapsed: 600 }), null);
  assert.equal(settleShot({ ...phone, y: 1080, elapsed: 600 }), null);
});

test('time depends on remaining screens, capped at 1150ms', () => {
  assert.equal(read({ origin: 1650, elapsed: 200 }).duration, 1020);
  assert.equal(read({ viewport: 1600 }).duration, 825);
  assert.deepEqual(read({ stops: [1600, 3200] }), { from: 1700, to: 3200, duration: 1150 });
});

test('reject invalid measurements and malformed stops, even past the target', () => {
  for (const input of [undefined, null, {}, 0]) assert.equal(settleShot(input), null);
  for (const stops of [null, '1000,2500', [], [1600], [1000, 2500, 2500],
    [1000, 2500, 2400], [1000, 2500, Infinity], [1000, NaN, 2500],
    [1000, , 2500], [1000, '1600', 2500]]) {
    assert.equal(read({ stops }), null);
  }
  for (const key of ['origin', 'y', 'elapsed', 'viewport']) {
    for (const bad of [undefined, null, NaN, Infinity, -Infinity, String(desktop[key])]) {
      assert.equal(read({ [key]: bad }), null, `${key}: ${bad}`);
    }
  }
  assert.equal(read({ elapsed: -1 }), null);
  assert.equal(read({ viewport: 0 }), null);
  assert.equal(read({ viewport: -800 }), null);
});

test('clamp time and ease monotonically with a stationary start and finish', () => {
  for (const [move, expected] of [
    [settleShot(desktop), [1700, 1825, 2100, 2375, 2500]],
    [settleShot(phone), [1400.5, 1306.75, 1100.5, 894.25, 800.5]],
  ]) {
    const { from, to, duration } = move;
    const at = ms => settlePosition(move, ms);
    assert.equal(at(-5), from);
    assert.equal(at(duration + 5), to);
    assert.deepEqual([0, 1, 2, 3, 4].map(i => at(duration * i / 4)), expected);
    assert.ok(Math.abs(at(1) - from) < 0.003);
    assert.ok(Math.abs(to - at(duration - 1)) < 0.003);
    const sign = Math.sign(to - from);
    for (let ms = 1; ms <= duration; ms++) {
      assert.ok(sign * (at(ms) - at(ms - 1)) > 0);
    }
  }
});

test('invalid trajectory arguments do not produce scroll positions', () => {
  const move = settleShot(phone);
  assert.equal(settlePosition(null, 100), null);
  assert.equal(settlePosition({ ...move, duration: 0 }, 100), null);
  assert.equal(settlePosition({ ...move, from: NaN }, 100), null);
  assert.equal(settlePosition(move, NaN), null);
});

test('Chrome passive capture: first notch already applied at dispatch, then same-tick scroll', () => {
  const { push, take } = createGestureBurst();
  assert.equal(push({ type: 'wheel', now: 1971, previousY: 0, y: 90, deltaY: 90 }), true);
  assert.equal(push({ type: 'scroll', now: 1971, y: 90 }), false);
  assert.equal(take(2100), null);
  const sample = take(2101);
  assert.deepEqual(sample, { origin: 0, y: 90, elapsed: 0 });
  assert.deepEqual(settleShot({ ...sample, stops: [0, 690], viewport: 1000 }),
    { from: 90, to: 690, duration: 890 });
  assert.equal(take(2102), null);
});

test('wheel before scroll: wait for measured pixels, not delta units', () => {
  for (const previousY of [0, undefined, null, NaN, Infinity]) {
    const { push, take } = createGestureBurst();
    assert.equal(push({ type: 'wheel', now: 0, previousY, y: 0, deltaY: 3 }), true);
    assert.equal(push({ type: 'scroll', now: 16, y: 90 }), true);
    assert.equal(take(130), null);
    assert.deepEqual(take(146), { origin: 0, y: 90, elapsed: 16 });
  }
});

test('stale prior position after a scripted jump cannot manufacture a notch', () => {
  const { push, take, reset } = createGestureBurst();
  push({ type: 'wheel', now: 0, previousY: 0, y: 90, deltaY: 1 });
  reset();
  assert.equal(push({ type: 'scroll', now: 20, y: 160 }), false);
  push({ type: 'wheel', now: 40, previousY: 90, y: 160, deltaY: 1 });
  assert.equal(push({ type: 'scroll', now: 40, y: 160 }), false);
  assert.equal(take(170), null);
});

test('distant or opposing previousY is ignored without losing a subsequent native step', () => {
  for (const previousY of [0, 1660]) {
    const { push, take } = createGestureBurst();
    push({ type: 'wheel', now: 0, previousY, y: 1600, deltaY: 1 });
    push({ type: 'scroll', now: 10, y: 1640 });
    assert.deepEqual(take(140), { origin: 1600, y: 1640, elapsed: 10 });
  }
});

test('already applied gentle reversal uses the turn as origin, not the wheel magnitude', () => {
  const { push, take } = createGestureBurst();
  push({ type: 'wheel', now: 0, previousY: 1600, y: 1690, deltaY: 1 });
  push({ type: 'scroll', now: 0, y: 1690 });
  push({ type: 'wheel', now: 60, previousY: 1690, y: 1660, deltaY: -0.5 });
  assert.equal(push({ type: 'scroll', now: 60, y: 1660 }), false);
  const sample = take(190);
  assert.deepEqual(sample, { origin: 1690, y: 1660, elapsed: 0 });
  assert.deepEqual(read(sample), { from: 1660, to: 1600, duration: 539 });
});

test('two applied notches retain the original baseline and real speed, excluding dwell', () => {
  for (const interval of [80, 120]) {
    const { push, take } = createGestureBurst();
    push({ type: 'wheel', now: 0, previousY: 0, y: 90, deltaY: 3 });
    push({ type: 'scroll', now: 0, y: 90 });
    assert.equal(push({ type: 'wheel', now: interval, previousY: 90, y: 180, deltaY: 3 }), true);
    assert.equal(push({ type: 'scroll', now: interval, y: 180 }), false);
    assert.equal(take(130), null);
    const sample = take(interval + 130);
    assert.deepEqual(sample, { origin: 0, y: 180, elapsed: interval });
    const move = settleShot({ ...sample, stops: [0, 680], viewport: 1000 });
    assert.deepEqual(move, interval === 80 ? null : { from: 180, to: 680, duration: 825 });
  }
});

test('wheel: debounce once from the last changed pixel, never from animation feedback', () => {
  const { push, take } = createGestureBurst();
  assert.equal(push({ type: 'scroll', now: 0, y: 1600 }), false);
  assert.equal(push({ type: 'wheel', now: 10, y: 1600, deltaY: 60 }), true);
  assert.equal(push({ type: 'scroll', now: 30, y: 1660 }), true);
  assert.equal(push({ type: 'wheel', now: 50, y: 1660, deltaY: 40 }), true);
  assert.equal(push({ type: 'scroll', now: 90, y: 1700 }), true);
  assert.equal(push({ type: 'scroll', now: 180, y: 1700 }), false);
  assert.equal(take(219), null);
  const sample = take(220);
  assert.deepEqual(sample, { origin: 1600, y: 1700, elapsed: 80 });
  assert.equal(take(220), null);

  const move = settleShot({ ...sample, stops: desktop.stops, viewport: desktop.viewport });
  assert.deepEqual(move, { from: 1700, to: 2500, duration: 1020 });
  for (let ms = 0; ms <= move.duration; ms += 20) {
    const y = Math.round(settlePosition(move, ms));
    assert.equal(push({ type: 'scroll', now: 220 + ms, y }), false);
  }
  assert.equal(take(220 + move.duration + 130), null);
});

test('a reverse wheel tick starts at the turn; a stale callback cannot take it early', () => {
  const { push, take } = createGestureBurst();
  push({ type: 'wheel', now: 0, y: 1600, deltaY: 100 });
  push({ type: 'scroll', now: 20, y: 1700 });
  push({ type: 'wheel', now: 65, y: 1700, deltaY: -40 });
  push({ type: 'scroll', now: 90, y: 1660 });
  assert.equal(take(150), null);
  const sample = take(220);
  assert.deepEqual(sample, { origin: 1700, y: 1660, elapsed: 25 });
  assert.deepEqual(read(sample), { from: 1660, to: 1600, duration: 539 });
});

test('a one-pixel wobble is tolerable; passive reversal never authorizes a new leg', () => {
  const { push, take } = createGestureBurst();
  push({ type: 'wheel', now: 0, y: 1600, deltaY: 100 });
  push({ type: 'scroll', now: 20, y: 1700 });
  assert.equal(push({ type: 'scroll', now: 40, y: 1699 }), true);
  assert.equal(push({ type: 'scroll', now: 60, y: 1698 }), false);
  assert.equal(push({ type: 'scroll', now: 80, y: 1650 }), false);
  assert.equal(take(210), null);
});

test('phone: keep 400ms of momentum after release, but not the trailing 130ms', () => {
  const { push, take } = createGestureBurst();
  const stops = phone.stops.map(Math.round);
  assert.equal(push({ type: 'touchstart', now: 0, y: 1481, clientY: 300 }), false);
  assert.equal(push({ type: 'touchmove', now: 20, y: 1481, clientY: 360 }), false);
  assert.equal(push({ type: 'scroll', now: 40, y: 1421 }), false);
  assert.equal(push({ type: 'touchend', now: 60, y: 1421 }), true);
  for (const [now, y] of [[160, 1381], [260, 1341], [360, 1301], [460, 1281]]) {
    assert.equal(push({ type: 'scroll', now, y }), true);
    assert.equal(take(now + 30), null);
  }
  assert.equal(take(589), null);
  const sample = take(590);
  assert.deepEqual(sample, { origin: 1481, y: 1281, elapsed: 460 });
  assert.deepEqual(settleShot({ ...sample, stops, viewport: phone.viewport }),
    { from: 1281, to: 801, duration: 890 });
});

test('no settling under a finger; a touch reversal restarts distance and time', () => {
  const { push, take } = createGestureBurst();
  push({ type: 'touchstart', now: 0, y: 1600, clientY: 500 });
  push({ type: 'touchmove', now: 20, y: 1600, clientY: 420 });
  push({ type: 'scroll', now: 40, y: 1680 });
  assert.equal(take(180), null);
  push({ type: 'touchmove', now: 220, y: 1680, clientY: 460 });
  push({ type: 'scroll', now: 240, y: 1640 });
  push({ type: 'touchend', now: 300, y: 1640 });
  assert.equal(take(370), null);
  assert.deepEqual(take(430), { origin: 1680, y: 1640, elapsed: 20 });
});

test('pointer and touch cancellation discard the stroke and its orphaned end', () => {
  for (const type of ['pointercancel', 'touchcancel']) {
    const { push, take } = createGestureBurst();
    push({ type: 'touchstart', now: 0, y: 1600, clientY: 500 });
    push({ type: 'touchmove', now: 20, y: 1600, clientY: 440 });
    push({ type: 'scroll', now: 40, y: 1660 });
    assert.equal(push({ type, now: 50, y: 1660 }), false);
    assert.equal(push({ type: 'touchmove', now: 60, y: 1660, clientY: 420 }), false);
    assert.equal(push({ type: 'touchend', now: 70, y: 1680 }), false);
    assert.equal(push({ type: 'scroll', now: 90, y: 1700 }), false);
    assert.equal(take(220), null);
  }
});

test('tap, resize, navigation and explicit reset before a scripted write disarm a wheel', () => {
  for (const type of ['touchstart', 'resize', 'jump', 'reset']) {
    const { push, take, reset } = createGestureBurst();
    push({ type: 'wheel', now: 0, y: 1600, deltaY: 60 });
    push({ type: 'scroll', now: 20, y: 1660 });
    if (type === 'reset') reset();
    else push({ type, now: 40, y: 1660, clientY: 400 });
    assert.equal(push({ type: 'scroll', now: 60, y: 1740 }), false);
    if (type === 'touchstart') assert.equal(push({ type: 'touchend', now: 80, y: 1740 }), false);
    assert.equal(take(210), null);
  }
});

test('a continuous passive coast expires 500ms after release, not after the last scroll', () => {
  const { push, take } = createGestureBurst();
  push({ type: 'touchstart', now: 0, y: 1600, clientY: 500 });
  push({ type: 'touchmove', now: 20, y: 1600, clientY: 460 });
  push({ type: 'touchend', now: 40, y: 1640 });
  for (let i = 1; i <= 5; i++) {
    assert.equal(push({ type: 'scroll', now: 40 + i * 100, y: 1640 + i * 10 }), true);
  }
  assert.equal(push({ type: 'scroll', now: 541, y: 1691 }), false);
  assert.equal(push({ type: 'scroll', now: 560, y: 1700 }), false);
  assert.equal(take(690), null);
});

test('a missed debounce, sustained wheel stream or late timer cannot revive old input', () => {
  const { push, take } = createGestureBurst();
  push({ type: 'wheel', now: 0, y: 1600, deltaY: 20 });
  assert.equal(push({ type: 'scroll', now: 130, y: 1620 }), false);
  assert.equal(take(260), null);
  for (let i = 0; i <= 11; i++) {
    push({ type: 'wheel', now: 300 + i * 100, y: 1620 + i * 10, deltaY: 10 });
  }
  assert.equal(take(1530), null);
  push({ type: 'wheel', now: 1600, y: 1730, deltaY: 40 });
  push({ type: 'scroll', now: 1620, y: 1770 });
  assert.equal(take(3000), null);
});
