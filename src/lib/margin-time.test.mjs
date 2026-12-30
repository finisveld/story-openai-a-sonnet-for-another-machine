import assert from 'node:assert/strict';
import test from 'node:test';
import { dialRows } from './margin-time.mjs';

function checkFrame(seconds, progress, mmss, offsets = [0, 0, 0, 0]) {
  const rows = dialRows(seconds, progress);
  const label = `seconds=${seconds}, progress=${progress}`;
  assert.deepEqual(rows.map(row => row.current), Array.from(mmss, Number), label);
  assert.deepEqual(rows.map(row => row.offset), offsets, label);
}

test('every valid duration lands exactly on its MMSS digits', () => {
  for (let seconds = 0; seconds <= 3599; seconds++) {
    const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
    const rest = String(seconds % 60).padStart(2, '0');
    checkFrame(seconds, 1, minutes + rest);
  }
});

test('finite progress clamps at both ends and zero never rolls', () => {
  checkFrame(0, 0.5, '0000');
  checkFrame(3599, 0, '0000');
  checkFrame(3599, -Number.MAX_VALUE, '0000');
  assert.deepEqual(dialRows(3599, Number.MAX_VALUE), [
    { current: 5, next: 0, offset: 0 },
    { current: 9, next: 0, offset: 0 },
    { current: 5, next: 0, offset: 0 },
    { current: 9, next: 0, offset: 0 },
  ]);
});

test('the seconds wheel follows the eased clock without a second easing', () => {
  checkFrame(8, 0.25, '0001', [0, 0, 0, 0.25]);
  checkFrame(8, 0.75, '0006', [0, 0, 0, 0.75]);
});

test('09 to 10 and 59 to 00 ease only in the final second', () => {
  checkFrame(17, 0.5, '0008', [0, 0, 0, 0.5]);
  checkFrame(117, 0.5, '0058', [0, 0, 0, 0.5]);
  // At 9.375 and 59.375 seconds, smoothstep(3/8) is 81/256.
  checkFrame(60, 0.25, '0009', [0, 0, 81 / 256, 3 / 8]);
  checkFrame(380, 0.25, '0059', [0, 81 / 256, 81 / 256, 3 / 8]);
  checkFrame(20, 0.5, '0010');
  checkFrame(120, 0.5, '0100');
});

test('09:59 to 10:00 carries all four wheels together', () => {
  checkFrame(1197, 0.5, '0958', [0, 0, 0, 0.5]);
  assert.deepEqual(dialRows(1199, 0.5), [
    { current: 0, next: 1, offset: 0.5 },
    { current: 9, next: 0, offset: 0.5 },
    { current: 5, next: 0, offset: 0.5 },
    { current: 9, next: 0, offset: 0.5 },
  ]);
  checkFrame(1200, 0.5, '1000');
});

test('roundoff at interior whole seconds leaves no residual phase', () => {
  checkFrame(1000, 0.1, '0028');
  checkFrame(1000, 0.7, '1304');
});

test('reverse scrubbing retraces the frames with symmetric carry phases', () => {
  const progress = [0, 0.25, 0.5, 0.75, 1];
  const frames = progress.map(p => dialRows(59, p));
  // The two quarter points lie on 09 to 10 and 49 to 50 respectively.
  for (const index of [2, 3]) {
    assert.equal(frames[1][index].offset + frames[3][index].offset, 1);
  }
  for (let i = progress.length - 1; i >= 0; i--) {
    assert.deepEqual(dialRows(59, progress[i]), frames[i]);
  }
});

test('rejects invalid durations and non-finite or non-numeric progress', () => {
  for (const seconds of [-1, 0.5, 3600, Infinity, NaN, '60']) {
    assert.throws(() => dialRows(seconds, 0), RangeError);
  }
  for (const progress of [-Infinity, Infinity, NaN, '0.5', null, undefined]) {
    assert.throws(() => dialRows(0, progress), TypeError);
  }
});

const linear = { linear: true };

test('only linear: true bypasses clock easing, not clamping or validation', () => {
  const original = dialRows(8, 0.25);
  assert.deepEqual(dialRows(8, 0.25, {}), original);
  assert.deepEqual(dialRows(8, 0.25, { linear: false }), original);
  assert.deepEqual(dialRows(8, 0.25, linear), dialRows(2, 1));
  assert.deepEqual(dialRows(36, -1, linear), dialRows(36, 0));
  assert.deepEqual(dialRows(36, 2, linear), dialRows(36, 1));
  assert.deepEqual(dialRows(0, 0.5, linear), dialRows(0, 0));
  assert.throws(() => dialRows(3600, 0, linear), RangeError);
  assert.throws(() => dialRows(36, NaN, linear), TypeError);
});

test('linear time still eases all three carries and snaps integer stops', () => {
  // At 09:59.25, the units wheel is at 1/4 but the carries are at 5/32.
  assert.deepEqual(dialRows(1024, 599.25 / 1024, linear), [
    { current: 0, next: 1, offset: 5 / 32 },
    { current: 9, next: 0, offset: 5 / 32 },
    { current: 5, next: 0, offset: 5 / 32 },
    { current: 9, next: 0, offset: 1 / 4 },
  ]);
  assert.deepEqual(dialRows(1024, 600 / 1024, linear), dialRows(600, 1));
  // The floating-point product 100 * 0.29 is just below 29.
  assert.deepEqual(dialRows(100, 0.29, linear), dialRows(29, 1));
});

// Model the host applying cubic smoothstep once before calling the dial.
function glide(z) {
  return z * z * (3 - 2 * z);
}

function scrollAt30fps(ms, options) {
  const intervals = 30 * ms / 1000;
  return Array.from({ length: intervals + 1 }, (_, i) =>
    dialRows(36, glide(i / intervals), options));
}

test('30 fps peak travel and integer jumps with one or two easing passes', () => {
  // For even interval counts the fastest step touches the midpoint.
  // centered(h) = smoothstep(0.5 + h) - 0.5.
  const centered = h => 1.5 * h - 2 * h ** 3;
  const peak = xs => Math.max(...xs.slice(1).map((x, i) => x - xs[i]));
  for (const ms of [2000, 3800, 4000, 6000]) {
    const step = centered(1000 / (30 * ms));
    for (const [options, expected] of [[undefined, centered(step)], [linear, step]]) {
      const times = scrollAt30fps(ms, options).map(([, , tens, units]) =>
        10 * tens.current + units.current + units.offset);
      const label = `${ms} ms, ${options ? 'single' : 'double'} easing`;
      assert.ok(Math.abs(peak(times) - 36 * expected) < 1e-12, label);
      assert.equal(peak(times.map(Math.floor)), !options && ms === 2000 ? 2 : 1, label);
    }
  }
});

test('3800 ms at 30 fps: count active tens-wheel frames for 09, 19 and 29', () => {
  function counts(options) {
    const frames = scrollAt30fps(3800, options);
    return [0, 1, 2].map(digit => frames.filter(([, , tens]) =>
      tens.current === digit && tens.offset > 0).length);
  }
  assert.deepEqual(counts(), [2, 1, 2]);
  assert.deepEqual(counts(linear), [2, 2, 3]);
});

test('pre-eased linear frames match the original clock in reverse through both stops', () => {
  const frames = scrollAt30fps(3800, linear);
  assert.equal(frames[113][3].current, 5);
  assert.deepEqual(frames[114], dialRows(36, 1));
  for (let i = 114; i >= 0; i--) {
    const z = i / 114;
    assert.deepEqual(dialRows(36, glide(z), linear), frames[i], `reverse frame ${i}`);
    assert.deepEqual(frames[i], dialRows(36, z), `single easing at frame ${i}`);
  }
});
