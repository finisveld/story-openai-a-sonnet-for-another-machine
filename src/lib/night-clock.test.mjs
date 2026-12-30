import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNightClock } from './night-clock.mjs';

test('a single dispatch keeps all three unwrapped angles at every progress', () => {
  const sample = createNightClock(['01:02:03']);
  const expected = {
    hour: 31.025, minute: 372.3, second: 22338,
    index: 0, label: '01:02:03', day: 0,
  };
  for (const t of [0, 0.5, 0.9, 1]) assert.deepEqual(sample(t), expected);
});

test('progress clamps to the endpoints and the last dispatch stays put', () => {
  const sample = createNightClock(['00:00:00', '00:00:02', '02:00:00']);
  assert.deepEqual(sample(-1), sample(0));
  assert.deepEqual(sample(0), {
    hour: 0, minute: 0, second: 0, index: 0, label: '00:00:00', day: 0,
  });
  assert.equal(sample(1 / 3).index, 1);
  assert.equal(sample(1 / 3).label, '00:00:02');
  assert.deepEqual(sample(0.5), sample(1 / 3));
  for (const t of [2 / 3, 0.95, 1, 2]) {
    assert.deepEqual(sample(t), {
      hour: 60, minute: 720, second: 43200, index: 2, label: '02:00:00', day: 0,
    });
  }
});

test('the first half holds, then smoothstep moves the label but not the index', () => {
  const sample = createNightClock(['00:00:00', '00:00:32']);
  assert.deepEqual(sample(0.125), sample(0));
  assert.deepEqual(sample(0.25), sample(0));
  for (const [t, elapsed] of [[5 / 16, 5], [6 / 16, 16], [7 / 16, 27]]) {
    const frame = sample(t);
    assert.equal(frame.second, elapsed * 6);
    assert.equal(frame.label, `00:00:${String(elapsed).padStart(2, '0')}`);
    assert.equal(frame.index, 0);
  }
  assert.equal(sample(0.5).index, 1);
  assert.equal(sample(0.5).label, '00:00:32');
});

test('midnight changes the day and label together without resetting the hands', () => {
  const sample = createNightClock(['23:59:59', '00:00:01']);
  const before = sample(5 / 16);
  assert.equal(before.label, '23:59:59');
  assert.equal(before.day, 0);
  assert.equal(before.second, 86399.3125 * 6);
  assert.deepEqual(sample(3 / 8), {
    hour: 720, minute: 8640, second: 518400, index: 0, label: '00:00:00', day: 1,
  });
  const after = sample(7 / 16);
  assert.equal(after.label, '00:00:00');
  assert.equal(after.day, 1);
  assert.equal(after.second, 86400.6875 * 6);
  assert.equal(sample(1).label, '00:00:01');
  assert.equal(sample(1).day, 1);
});

test('equal times still have separate intervals, including fractional boundaries', () => {
  const sample = createNightClock(Array(22).fill('12:00:00'));
  for (let i = 0; i < 22; i++) {
    const frame = sample(i / 22);
    assert.equal(frame.index, i);
    assert.equal(frame.day, 0);
    assert.equal(frame.label, '12:00:00');
  }
});

test('forward angles never decrease and reverse playback retraces every frame', () => {
  const sample = createNightClock(['11:59:58', '12:00:02', '23:59:53', '00:00:07']);
  const frames = Array.from({ length: 129 }, (_, i) => sample(i / 128));
  for (let i = 1; i < frames.length; i++) {
    for (const hand of ['hour', 'minute', 'second']) {
      assert.ok(frames[i][hand] >= frames[i - 1][hand]);
    }
  }
  for (let i = frames.length - 1; i >= 0; i--) {
    assert.deepEqual(sample(i / 128), frames[i]);
  }
});

test('rejects invalid input and a second midnight crossing', () => {
  assert.throws(() => createNightClock(null), TypeError);
  assert.throws(() => createNightClock([]), RangeError);
  for (const time of ['1:02:03', '24:00:00', '01:60:00', '00:00:60', 123]) {
    assert.throws(() => createNightClock([time]), TypeError);
  }
  assert.throws(() => createNightClock(['23:00:00', '01:00:00', '00:30:00']), RangeError);
  const sample = createNightClock(['00:00:00']);
  assert.throws(() => sample(NaN), TypeError);
});

test('atSight keeps the 88% pacing but switches active only halfway through the sweep', () => {
  const sample = createNightClock(['00:00:00', '00:00:32', '00:00:40']);
  const centers = [100, 200, 600];
  for (const [offset, active] of [
    [0, 0], [44, 0], [50, 0], [65.9375, 0], [66, 1], [77, 1], [88, 1], [99, 1],
  ]) {
    const t = Math.min(1, (offset / 100) / 0.88) / 3;
    assert.deepEqual(sample.atSight(centers, 100 + offset), { ...sample(t), active });
  }
  const middle = sample.atSight(centers, 166);
  assert.equal(middle.index, 0);
  assert.equal(middle.label, '00:00:16');
  assert.equal(sample.atSight(centers, 188).index, 1);
  assert.equal(sample.atSight(centers, 463).active, 1);
  assert.deepEqual(sample.atSight(centers, 464), { ...sample(1.75 / 3), active: 2 });
  assert.equal('active' in sample(0.25), false);
});

test('atSight preserves exact sweep landmarks at fractional sight coordinates', () => {
  const sample = createNightClock(['00:00:00', '00:00:32']);
  const centers = [100, 110];
  assert.deepEqual(sample.atSight(centers, 104.4), { ...sample(0), active: 0 });
  assert.deepEqual(sample.atSight(centers, 106.6), { ...sample(3 / 8), active: 1 });
  assert.deepEqual(sample.atSight(centers, 108.8), { ...sample(1 / 2), active: 1 });
});

test('atSight uses fractional elapsed time, not the displayed second or day', () => {
  const sample = createNightClock(['23:59:59', '00:00:00', '00:00:00']);
  const centers = [0, 100, 200];
  const before = sample.atSight(centers, 65);
  const middle = sample.atSight(centers, 66);
  assert.equal(before.active, 0);
  assert.equal(middle.active, 1);
  assert.equal(middle.label, '23:59:59');
  assert.equal(middle.day, 0);
  assert.equal(middle.second, 86399.5 * 6);
  const midnight = sample.atSight(centers, 88);
  assert.equal(midnight.day, 1);
  assert.equal(midnight.second, 86400 * 6);

  // The next dispatch repeats midnight, but still gets its own transition.
  assert.deepEqual(sample.atSight(centers, 165), { ...midnight, active: 1 });
  assert.deepEqual(sample.atSight(centers, 166), { ...midnight, active: 2 });
});

test('atSight clamps both ends and resolves coincident centers in row order', () => {
  const sample = createNightClock(['01:00:00', '02:00:00', '03:00:00', '04:00:00']);
  const centers = Object.freeze([-10, -10, 90, 90]);
  for (const [y, active] of [[-11, 0], [-10, 1], [78, 2], [89, 2], [90, 3], [91, 3]]) {
    assert.deepEqual(sample.atSight(centers, y), { ...sample(active / 4), active });
  }
  const single = createNightClock(['09:00:00']);
  for (const y of [-100, 5, 100]) {
    assert.deepEqual(single.atSight([5], y), { ...single(0), active: 0 });
  }
});

test('atSight preserves long forward gaps and retraces uneven rows in reverse', () => {
  const sample = createNightClock(['00:00:00', '23:59:58', '00:00:02']);
  const centers = [-1e9, 1e9, 1e9 + 100];
  const sights = [-2e9, 0, 320000000, 1e9, 1e9 + 60, 1e9 + 66, 1e9 + 77, 2e9];
  const frames = sights.map(y => sample.atSight(centers, y));
  assert.equal(frames[1].active, 0);
  assert.equal(frames[2].label, '11:59:59');
  assert.equal(frames[2].active, 1);
  assert.equal(frames[4].day, 0);
  assert.equal(frames[5].day, 1);
  assert.equal(frames[5].active, 2);
  assert.equal(frames[5].second, 86400 * 6);
  for (let i = sights.length - 1; i >= 0; i--) {
    assert.deepEqual(sample.atSight(centers, sights[i]), frames[i]);
  }
  assert.deepEqual(sample.atSight([-1e308, 1e308, 1.5e308], 0), frames[1]);
});

test('atSight rejects invalid measurements without reordering the timeline', () => {
  const sample = createNightClock(['01:00:00', '02:00:00']);
  assert.throws(() => sample.atSight(null, 0), TypeError);
  assert.throws(() => sample.atSight([0], 0), RangeError);
  assert.throws(() => sample.atSight([10, 0], 5), RangeError);
  assert.throws(() => sample.atSight([0, Infinity], 5), TypeError);
  assert.throws(() => sample.atSight([0, 10], NaN), TypeError);
});

test('sightAt restores the full row gap across reflow, both holds and midnight', () => {
  const sample = createNightClock(['19:00:00', '23:59:58', '00:00:02', '01:00:00']);
  const before = [10, 110, 510, 590];
  const after = Object.freeze([-50, 150, 450, 1280]);
  // The last three positions have identical clock frames but distinct coordinates.
  for (const [oldY, newY, clockPhase, active] of [
    [110, 150, 0, 1], [198, 216, 0.25, 1], [286, 282, 0.5, 1],
    [330, 315, 0.625, 1], [374, 348, 0.75, 2], [418, 381, 0.875, 2],
    [462, 414, 1, 2], [490, 435, 1, 2], [510, 450, 1, 2],
  ]) {
    const phase = (oldY - before[1]) / (before[2] - before[1]);
    const y = sample.sightAt(after, 1, phase);
    assert.equal(y, newY);
    const frame = sample.atSight(after, y);
    assert.deepEqual(frame, sample.atSight(before, oldY));
    assert.deepEqual(frame, { ...sample((1 + clockPhase) / 4), active });
    assert.equal(frame.day, clockPhase >= 0.75 ? 1 : 0);
  }
});

test('sightAt keeps repeated times distinct but coincident centers resolve to the last row', () => {
  const sample = createNightClock(['23:59:59', '23:59:59', '00:00:00', '00:00:01']);
  const centers = [0, 100, 100, 200];
  for (const [phase, active] of [[0.65, 0], [0.66, 1]]) {
    const y = sample.sightAt(centers, 0, phase);
    assert.deepEqual(sample.atSight(centers, y), { ...sample(0), active });
  }
  for (const [index, phase] of [[0, 1], [1, 0], [1, 0.66], [1, 1], [2, 0]]) {
    const y = sample.sightAt(centers, index, phase);
    assert.equal(y, 100);
    assert.deepEqual(sample.atSight(centers, y), { ...sample(0.5), active: 2 });
  }
});

test('sightAt clamps finite phases and pins a single or final row to its center', () => {
  const single = createNightClock(['12:34:56']);
  const sample = createNightClock(['12:34:56', '12:35:00']);
  const centers = [-10, 45.5];
  for (const phase of [-1, 0, 0.6, 1, 2]) {
    const y = single.sightAt([45.5], 0, phase);
    assert.equal(y, 45.5);
    assert.deepEqual(single.atSight([45.5], y), { ...single(0), active: 0 });
    assert.equal(sample.sightAt(centers, 1, phase), 45.5);
  }
  assert.equal(sample.sightAt(centers, 0, -0.1), -10);
  assert.equal(sample.sightAt(centers, 0, 1.1), 45.5);
});

test('sightAt round-trips sweep landmarks across tiny and overflowing gaps', () => {
  const sample = createNightClock(['23:59:58', '00:00:02']);
  const max = Number.MAX_VALUE;
  assert.equal(sample.sightAt([-max, max], 0, 0.5), 0);
  assert.equal(sample.sightAt([-max, 1], 0, 1), 1);
  for (const centers of [[-max, max], [-max, max / 2], [0, 1e-300]]) {
    let previous = -Infinity;
    for (const [phase, t, active] of [
      [0, 0, 0], [0.44, 0.25, 0], [0.66, 0.375, 1], [0.88, 0.5, 1], [1, 0.5, 1],
    ]) {
      const y = sample.sightAt(centers, 0, phase);
      assert.ok(Number.isFinite(y) && y > previous);
      assert.deepEqual(sample.atSight(centers, y), { ...sample(t), active });
      previous = y;
    }
  }
});

test('sightAt leaves pixel rounding to the host, which can move a midnight boundary', () => {
  const sample = createNightClock(['23:59:58', '00:00:02']);
  const centers = [0.25, 100.25];
  const y = sample.sightAt(centers, 0, 0.66);
  assert.equal(y, 66.25);
  assert.deepEqual(sample.atSight(centers, y), { ...sample(0.375), active: 1 });
  const pixel = Math.round(y);
  const phase = (pixel - centers[0]) / (centers[1] - centers[0]);
  assert.ok(Math.abs(phase - 0.66) <= 0.5 / 100);
  assert.equal(sample.sightAt(centers, 0, phase), pixel);
  const rounded = sample.atSight(centers, pixel);
  assert.equal(rounded.day, 0);
  assert.equal(rounded.active, 0);
  const resized = [20, 420];
  assert.deepEqual(sample.atSight(resized, sample.sightAt(resized, 0, phase)), rounded);
});

test('sightAt validates all centers, the row index and the phase even on the last row', () => {
  const { sightAt } = createNightClock(['01:00:00', '02:00:00']);
  const centers = [0, 10];
  assert.throws(() => sightAt(null, 0, 0), TypeError);
  assert.throws(() => sightAt([0], 0, 0), RangeError);
  assert.throws(() => sightAt([1, 0], 1, 0), RangeError);
  assert.throws(() => sightAt([NaN, 10], 1, 0), TypeError);
  for (const index of [-1, 2]) assert.throws(() => sightAt(centers, index, 0), RangeError);
  for (const index of [0.5, '0', NaN]) assert.throws(() => sightAt(centers, index, 0), TypeError);
  for (const phase of [undefined, '0.5', NaN, Infinity, -Infinity]) {
    assert.throws(() => sightAt(centers, 1, phase), TypeError);
  }
});
