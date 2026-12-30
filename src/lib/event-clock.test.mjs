import test from 'node:test';
import assert from 'node:assert/strict';
import { createEventClock, createEventNavigator, markAt, timeAt } from './event-clock.mjs';

const seconds = [0, 6, 41, 44, 104, 116.5, 143, 149, 201];
const centers = [90.25, 221.5, 356.25, 701, 805.25, 1100.75, 1300.125, 1385, 1820.5];
const last = seconds.length - 1;

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} differs from ${expected}`);
}

test('all nine centers are exact; both directions clamp at the ends', () => {
  seconds.forEach((elapsed, index) => {
    assert.deepEqual(timeAt(centers, seconds, centers[index]), { elapsed, index });
    assert.equal(markAt(centers, seconds, elapsed), centers[index]);
  });
  assert.deepEqual(timeAt(centers, seconds, -10), { elapsed: 0, index: 0 });
  assert.deepEqual(timeAt(centers, seconds, 9000), { elapsed: 201, index: last });
  assert.equal(markAt(centers, seconds, -1), centers[0]);
  assert.equal(markAt(centers, seconds, 202), centers[last]);
});

test('piecewise slopes, both round trips and no early highlight, even after reflow', () => {
  const reflow = [-30, 25, 371, 410, 970, 1000, 1090, 1150, 1710];
  for (const layout of [centers, reflow]) {
    for (let i = 0; i < last; i++) {
      const width = layout[i + 1] - layout[i];
      const duration = seconds[i + 1] - seconds[i];
      for (const fraction of [0.001, 0.5, 0.875, 0.999999]) {
        const mark = layout[i] + width * fraction;
        const at = timeAt(layout, seconds, mark);
        assert.equal(at.index, i);
        close(at.elapsed, seconds[i] + duration * fraction);
        close(markAt(layout, seconds, at.elapsed), mark);
      }
      close(markAt(layout, seconds, seconds[i] + 1) - layout[i], width / duration);
    }
    const mark = markAt(layout, seconds, 40.99);
    const at = timeAt(layout, seconds, mark);
    assert.equal(at.index, 1);
    close(at.elapsed, 40.99);
    assert.deepEqual(timeAt(layout, seconds, mark, 0), at);
  }
});

test('reverse scrolling immediately returns to the previous reached event', () => {
  for (let i = last; i > 0; i--) {
    assert.equal(timeAt(centers, seconds, centers[i]).index, i);
    const before = timeAt(centers, seconds, centers[i] - 0.001);
    assert.equal(before.index, i - 1);
    assert.ok(before.elapsed < seconds[i]);
  }
});

test('opt-in CSS pixel snapping includes both edges, without changing defaults', () => {
  centers.forEach((center, index) => {
    for (const delta of [-0.75, -0.25, 0, 0.25, 0.75]) {
      assert.deepEqual(timeAt(centers, seconds, center + delta, 0.75), {
        elapsed: seconds[index], index,
      });
    }
    if (index > 0) {
      assert.equal(timeAt(centers, seconds, center - 0.75).index, index - 1);
      const left = timeAt(centers, seconds, center - 0.750001, 0.75);
      assert.equal(left.index, index - 1);
      assert.ok(left.elapsed < seconds[index]);
    }
    if (index < last) {
      const right = timeAt(centers, seconds, center + 0.750001, 0.75);
      assert.equal(right.index, index);
      assert.ok(right.elapsed > seconds[index]);
    }
  });
});

test('overlapping tolerances choose the closest center, earlier on ties', () => {
  const read = mark => timeAt([10, 11, 12], [0, 6, 41], mark, 0.75);
  assert.deepEqual(read(10.5), { elapsed: 0, index: 0 });
  assert.deepEqual(read(10.625), { elapsed: 6, index: 1 });
  assert.deepEqual(read(11), { elapsed: 6, index: 1 });
  assert.deepEqual(read(11.375), { elapsed: 6, index: 1 });
});

test('explicit play, irregular frames, stale timestamps and exact deadlines', () => {
  const clock = createEventClock(seconds);
  const start = 1024.1;
  assert.deepEqual(clock.sample(900), { elapsed: 0, index: 0, playing: false });
  assert.deepEqual(clock.play(start), { elapsed: 0, index: 0, playing: true });
  for (let i = 1; i <= last; i++) {
    const due = start + seconds[i] * 1000;
    const before = clock.sample(due - 0.125);
    assert.equal(before.index, i - 1);
    close(before.elapsed, seconds[i] - 0.000125);
    assert.deepEqual(clock.sample(due - 0.25), before);
    const at = { elapsed: seconds[i], index: i, playing: i !== last };
    assert.deepEqual(clock.sample(due), at);
    assert.deepEqual(clock.sample(due), at);
  }
  assert.deepEqual(clock.sample(250000), { elapsed: 201, index: last, playing: false });
  assert.deepEqual(clock.play(250001), { elapsed: 0, index: 0, playing: true });
  assert.deepEqual(clock.sample(256001), { elapsed: 6, index: 1, playing: true });
});

test('seek while paused or playing, including reverse drag and exact next event', () => {
  const clock = createEventClock(seconds);
  const paused = { elapsed: 5.99, index: 0, playing: false };
  assert.deepEqual(clock.seek(5.99, 10), paused);
  assert.deepEqual(clock.sample(100), paused);
  clock.play(200.125);
  assert.deepEqual(clock.sample(210.125), { elapsed: 6, index: 1, playing: true });
  assert.deepEqual(clock.seek(40.99, 300.5), { elapsed: 40.99, index: 1, playing: true });
  assert.equal(clock.sample(310.499).index, 1);
  assert.deepEqual(clock.pause(310.5), { elapsed: 41, index: 2, playing: false });
  assert.deepEqual(clock.seek(43.875, 400), { elapsed: 43.875, index: 2, playing: false });
  clock.play(1000);
  assert.deepEqual(clock.sample(1125), { elapsed: 44, index: 3, playing: true });
  assert.deepEqual(clock.seek(5.75, 1200), { elapsed: 5.75, index: 0, playing: true });
  clock.play(1300); // already running: do not reset the anchor
  assert.deepEqual(clock.sample(1450), { elapsed: 6, index: 1, playing: true });
});

test('pausing between frames retains the exact remaining milliseconds on resume', () => {
  const clock = createEventClock(seconds);
  clock.play(100.25);
  const paused = clock.pause(41090.25);
  assert.equal(paused.playing, false);
  assert.equal(paused.index, 1);
  close(paused.elapsed, 40.99);
  assert.deepEqual(clock.pause(46000), paused);
  assert.deepEqual(clock.sample(49000), paused);
  clock.play(50000.25);
  assert.equal(clock.sample(50010.249).index, 1);
  assert.deepEqual(clock.sample(50010.25), { elapsed: 41, index: 2, playing: true });
});

test('manual scroll pauses, seeks clamp, seeking to the end stops until replay', () => {
  const clock = createEventClock(seconds);
  clock.play(0);
  clock.pause(1000);
  const at = timeAt(centers, seconds, centers[2] - 0.5, 0.75);
  assert.deepEqual(clock.seek(at.elapsed, 1000), { elapsed: 41, index: 2, playing: false });
  assert.deepEqual(clock.seek(-2, 1050), { elapsed: 0, index: 0, playing: false });
  clock.play(1100);
  assert.deepEqual(clock.seek(300, 1200), { elapsed: 201, index: last, playing: false });
  assert.deepEqual(clock.play(1300), { elapsed: 0, index: 0, playing: true });
  assert.deepEqual(clock.sample(42300), { elapsed: 41, index: 2, playing: true });
});

test('navigation steps from events, selects gap endpoints and never wraps', () => {
  const navigate = createEventNavigator(seconds);
  seconds.forEach((t, i) => {
    assert.equal(navigate(t, -1), seconds[Math.max(0, i - 1)]);
    assert.equal(navigate(t, 1), seconds[Math.min(last, i + 1)]);
    if (i < last) {
      const between = t + (seconds[i + 1] - t) * 0.9;
      assert.equal(navigate(between, -1), t);
      assert.equal(navigate(between, 1), seconds[i + 1]);
      assert.equal(navigate(navigate(t, 1), -1), t);
    }
  });
  assert.equal(navigate(-10, -1), 0);
  assert.equal(navigate(999, 1), 201);
});

test('navigation uses a strict half-millisecond window even at three hours', () => {
  for (const t of [6, 3 * 60 * 60]) {
    const navigate = createEventNavigator([0, t, t + 60]);
    for (const offset of [-0.000499, 0.000499]) {
      assert.equal(navigate(t + offset, -1), 0);
      assert.equal(navigate(t + offset, 1), t + 60);
    }
    for (const offset of [0.0005, 0.000501, 0.001]) {
      assert.equal(navigate(t - offset, 1), t);
      assert.equal(navigate(t + offset, -1), t);
    }
  }
});

test('dense messages remain individually reachable in both directions', () => {
  const gap = 1 / 4096; // less than 0.25 ms, with an exactly representable midpoint
  const dense = [0, gap, 1, 1 + gap, 1 + 2 * gap, 10800, 10800.0001, 10800.0002];
  const navigate = createEventNavigator(dense);
  let t = dense[0];
  for (const expected of dense.slice(1)) {
    t = navigate(t, 1);
    assert.equal(t, expected);
  }
  for (const expected of dense.slice(0, -1).reverse()) {
    t = navigate(t, -1);
    assert.equal(t, expected);
  }
  assert.equal(navigate(1 + gap * 0.25, 1), 1 + gap);
  assert.equal(navigate(1 + gap * 0.75, -1), 1);
  assert.equal(navigate(1 + gap * 0.5, 1), 1 + gap); // tie: earlier event
});

test('navigation snapshots times and rejects invalid elapsed values or directions', () => {
  const source = seconds.slice();
  const navigate = createEventNavigator(source);
  source.length = 0;
  assert.equal(navigate(6, 1), 41);
  for (const bad of [NaN, Infinity, -Infinity, undefined, null, '6']) {
    assert.throws(() => navigate(bad, 1), TypeError);
  }
  for (const bad of [0, -2, 2, 0.5, '1', true, null, NaN, undefined]) {
    assert.throws(() => navigate(6, bad));
  }
});

test('sample and seek at one timestamp keep playback live across direction changes', () => {
  const clock = createEventClock(seconds);
  const navigate = createEventNavigator(seconds);
  function jump(now, direction) {
    return clock.seek(navigate(clock.sample(now).elapsed, direction), now);
  }
  clock.play(100.25);
  assert.deepEqual(jump(50100.25, 1), { elapsed: 104, index: 4, playing: true });
  assert.deepEqual(jump(50100.5, -1), { elapsed: 44, index: 3, playing: true });
  assert.deepEqual(jump(50100.5, 1), { elapsed: 104, index: 4, playing: true });
  assert.deepEqual(clock.sample(62600.5), { elapsed: 116.5, index: 5, playing: true });
  assert.deepEqual(jump(95100.5, 1), { elapsed: 201, index: last, playing: false });
});

test('invalid axes, coordinates, elapsed values and tolerances are rejected', () => {
  for (const bad of [null, [], [0], [1, 2], [0, 0], [0, 3, 2], [0, NaN], [0, Infinity]]) {
    assert.throws(() => createEventClock(bad));
    assert.throws(() => createEventNavigator(bad));
  }
  for (const bad of [null, [1], [1, 2, 3], [1, 1], [3, 1], [0, NaN], [0, '1']]) {
    assert.throws(() => timeAt(bad, [0, 6], 1));
    assert.throws(() => markAt(bad, [0, 6], 1));
  }
  for (const bad of [NaN, Infinity, -Infinity, null, '0.75']) {
    assert.throws(() => timeAt(centers, seconds, bad), TypeError);
    assert.throws(() => markAt(centers, seconds, bad), TypeError);
    assert.throws(() => timeAt(centers, seconds, 100, bad), TypeError);
  }
  assert.throws(() => timeAt(centers, seconds, 100, -0.1), RangeError);
});

test('invalid calls and mutations of inputs or snapshots do not alter a run', () => {
  const source = seconds.slice();
  const clock = createEventClock(source);
  source[1] = 99;
  const first = clock.play(0);
  first.index = 5;
  assert.equal(clock.sample(0).index, 0);
  assert.throws(() => clock.seek(NaN, 20000), TypeError);
  assert.throws(() => clock.seek(1, Infinity), TypeError);
  assert.throws(() => clock.pause(undefined), TypeError);
  assert.throws(() => clock.play(-1), RangeError);
  assert.throws(() => clock.sample(NaN), TypeError);
  assert.deepEqual(clock.sample(6000), { elapsed: 6, index: 1, playing: true });
});
