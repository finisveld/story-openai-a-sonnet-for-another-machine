import test from 'node:test';
import assert from 'node:assert/strict';
import { arrangeMarks, createRelay, nearestArrival } from './ink-relay.mjs';

test('marks and cursor share a time scale with a nonzero start', () => {
  const { marks, sample } = createRelay([10, 11, 14], [2, 0, 1]);
  assert.deepEqual(marks, [
    { x: 16, y: 95, lane: 2 },
    { x: 173, y: 19, lane: 0 },
    { x: 644, y: 57, lane: 1 },
  ]);
  assert.equal(sample(9).x, 16);
  assert.equal(sample(11).x, marks[1].x);
  assert.equal(sample(12).x, 330);
  assert.equal(sample(20).x, 644);
});

test('a fractional arrival darkens as its two-second pulse fades, even past the last mark', () => {
  const { sample } = createRelay([0.25], [1]);
  const at = seconds => sample(seconds).states[0];
  const future = at(0.249);
  assert.deepEqual(future, { opacity: 0.18, pulse: 0, active: false });
  let previous = at(0.25);
  assert.equal(previous.pulse, 1);
  assert.ok(previous.opacity > future.opacity);
  for (const seconds of [0.75, 1.25, 1.75, 2.249]) {
    const state = at(seconds);
    assert.ok(state.pulse > 0 && state.pulse < previous.pulse);
    assert.ok(state.opacity > previous.opacity && state.opacity < 1);
    assert.equal(state.active, true);
    previous = state;
  }
  assert.deepEqual(at(2.25), { opacity: 1, pulse: 0, active: true });
  assert.deepEqual(at(100), at(2.25));
});

test('each lane keeps only its latest arrival active, with input order breaking ties', () => {
  const { sample } = createRelay([0, 1, 1, 1, 1.25, 3], [0, 0, 1, 0, 2, 1]);
  const active = seconds => sample(seconds).states.map(state => state.active);
  assert.deepEqual(active(-1), [false, false, false, false, false, false]);
  assert.deepEqual(active(0), [true, false, false, false, false, false]);
  assert.deepEqual(active(1), [false, false, true, true, false, false]);
  const frame = sample(1.25);
  assert.ok(frame.states[0].pulse > 0);
  assert.deepEqual(active(1.25), [false, false, true, true, true, false]);
  assert.deepEqual(active(10), [false, false, false, true, true, true]);
  assert.deepEqual(sample(1.25), frame);
});

test('a simultaneous arrival on two lanes preserves earlier ink across frame seeks', () => {
  const { marks, sample } = createRelay([0, 60, 61, 61, 213], [2, 0, 0, 1, 2]);
  const frame = 1 / 30;
  const before = sample(61 - frame);
  const hit = sample(61);
  const after = sample(61 + frame);

  // The three cursor positions are less than one SVG unit apart.
  assert.ok(before.x < hit.x && hit.x < after.x);
  assert.equal(hit.x, marks[2].x);
  assert.equal(hit.x, marks[3].x);
  assert.deepEqual(before.states.map(s => s.active), [true, true, false, false, false]);
  for (const { states } of [hit, after]) {
    assert.deepEqual(states.map(s => s.active), [true, false, true, true, false]);
  }
  assert.deepEqual(hit.states.slice(2, 4).map(s => s.pulse), [1, 1]);

  // Losing active status must not erase the old mark when its halo expires.
  assert.ok(hit.states[1].opacity >= before.states[1].opacity);
  const old = sample(63).states[1];
  assert.equal(old.active, false);
  assert.equal(old.pulse, 0);
  assert.ok(old.opacity >= hit.states[1].opacity);
  assert.deepEqual(sample(61 - frame), before);
});

test('empty and zero-duration timelines stay at the left edge', () => {
  const empty = createRelay([], []);
  assert.deepEqual(empty.marks, []);
  assert.deepEqual(empty.sample(3), { x: 16, states: [] });
  const { marks, sample } = createRelay([5, 5], [0, 2]);
  assert.deepEqual(marks.map(mark => mark.x), [16, 16]);
  for (const seconds of [4, 5, 6]) assert.equal(sample(seconds).x, 16);
  assert.deepEqual(sample(5).states.map(state => state.pulse), [1, 1]);
});

test('normalization works for very small and very large finite spans', () => {
  for (const end of [2 * Number.MIN_VALUE, Number.MAX_VALUE]) {
    const { marks, sample } = createRelay([0, end / 2, end], [0, 1, 2]);
    assert.equal(marks[1].x, 330);
    assert.equal(sample(end / 2).x, 330);
  }
});

test('editing inputs, marks or an earlier frame cannot affect later samples', () => {
  const times = [1, 2];
  const lanes = [0, 1];
  const { marks, sample } = createRelay(times, lanes);
  const expected = sample(2);
  times[1] = 9;
  lanes[1] = 0;
  marks[1].lane = 0;
  sample(2).states[0].active = false;
  assert.deepEqual(sample(2), expected);
});

test('rejects malformed timelines, including holes, and nonfinite sample times', () => {
  assert.throws(() => createRelay(null, []), TypeError);
  assert.throws(() => createRelay([], '0'), TypeError);
  assert.throws(() => createRelay([0], []), RangeError);
  assert.throws(() => createRelay([2, 1], [0, 1]), RangeError);
  assert.throws(() => createRelay(new Array(1), [0]), RangeError);
  assert.throws(() => createRelay([0], new Array(1)), RangeError);
  for (const time of [-1, NaN, Infinity, '1']) {
    assert.throws(() => createRelay([time], [0]), RangeError);
  }
  for (const lane of [-1, 0.5, 3, NaN, '0']) {
    assert.throws(() => createRelay([0], [lane]), RangeError);
  }
  const { sample } = createRelay([1], [0]);
  for (const seconds of [NaN, Infinity, -Infinity, '1', undefined]) {
    assert.throws(() => sample(seconds), TypeError);
  }
});

// Check the rendered geometry independently of how rows are selected. Enlarge
// both dots in every pair, a stronger condition than one active dot per lane.
function checkedLayout(marks) {
  const placed = arrangeMarks(marks);
  assert.equal(placed.length, marks.length);
  for (const [i, { x, y, lane, r }] of placed.entries()) {
    assert.equal(x, marks[i].x);
    assert.equal(lane, marks[i].lane);
    assert.ok(r > 0 && r <= 6);
    const active = 1.5 * r;
    assert.ok(y - active >= 38 * lane && y + active <= 38 * (lane + 1));
    for (let j = 0; j < i; j++) {
      const other = placed[j];
      const distance = Math.hypot(x - other.x, y - other.y);
      assert.ok(distance + 1e-10 >= active + 1.5 * other.r, `marks ${j} and ${i} overlap`);
    }
  }
  return placed;
}

test('empty and sparse layouts keep the original centers, even at shared times across lanes', () => {
  assert.deepEqual(arrangeMarks([]), []);
  const { marks } = createRelay([0, 0, 0, 213, 213, 213], [0, 1, 2, 2, 1, 0]);
  assert.deepEqual(checkedLayout(marks), marks.map(mark => ({ ...mark, r: 6 })));
});

test('same-lane ties split in input order without changing relay marks or activation', () => {
  const { marks, sample } = createRelay([0, 60, 60, 60, 213], [2, 0, 1, 0, 2]);
  for (const mark of marks) Object.freeze(mark);
  Object.freeze(marks);
  const placed = checkedLayout(marks);
  assert.ok(placed[1].y < 19 && placed[3].y > 19);
  assert.deepEqual(placed[2], { ...marks[2], r: 6 });
  assert.ok(placed.every(mark => mark.r === 6));
  assert.deepEqual(sample(60).states.map(s => s.active), [true, false, true, true, false]);
  assert.deepEqual(arrangeMarks(marks), placed);
});

test('three one-second neighbors on a 213-second timeline share only their own lane', () => {
  const { marks } = createRelay([0, 60, 61, 62, 213], [1, 1, 1, 1, 1]);
  const placed = checkedLayout(marks);
  assert.ok(placed[1].y < placed[2].y && placed[2].y < placed[3].y);
  assert.ok(placed.slice(1, 4).every(mark => mark.r < 6));
  for (const i of [0, 4]) assert.deepEqual(placed[i], { ...marks[i], r: 6 });
});

test('long chains reuse full-size rows and an exact 18-unit gap starts a new cluster', () => {
  const marks = [46, 16, 64, 36, 26].map(x => ({ x, y: 95, lane: 2 }));
  const placed = checkedLayout(marks);
  assert.ok(placed.every(mark => mark.r === 6));
  assert.deepEqual(placed[2], { ...marks[2], r: 6 });
});

test('a crowded row limits the radius without forcing an unnecessary third row', () => {
  const marks = [16, 24, 32].map(x => ({ x, y: 19, lane: 0 }));
  const placed = checkedLayout(marks);
  assert.equal(placed[0].y, placed[2].y);
  assert.ok(placed.every(mark => mark.r > 4 && mark.r < 6));
});

test('extreme simultaneous bursts retain every dot, even below one SVG unit', () => {
  const lanes = Array.from({ length: 192 }, (_, i) => i % 3);
  const { marks } = createRelay(lanes.map(() => 5), lanes);
  const placed = checkedLayout(marks);
  assert.ok(placed.every(mark => mark.r < 1));
});

test('layout rejects malformed coordinates and lanes', () => {
  assert.throws(() => arrangeMarks(null), TypeError);
  assert.throws(() => arrangeMarks([{ x: NaN, lane: 0 }]), RangeError);
  for (const lane of [-1, 1.5, 3]) {
    assert.throws(() => arrangeMarks([{ x: 16, lane }]), RangeError);
  }
});

test('a narrow canvas maps all nine arranged centers back to their message indices', () => {
  const { marks } = createRelay([0, 0, 1, 60, 60, 60, 61, 213, 213], [0, 1, 2, 1, 1, 0, 2, 0, 2]);
  const points = Object.freeze(arrangeMarks(marks).map(Object.freeze));
  for (const [i, point] of points.entries()) {
    assert.equal(nearestArrival(points, point.x / 2, point.y, 330, 114), i);
  }
});

test('hit distance uses both CSS scales and the displaced centers, not just time or lane', () => {
  const points = arrangeMarks([{ x: 300, lane: 1 }, { x: 312, lane: 1 }]);
  // At half width the centers are (150, 47.5) and (156, 66.5). The first is
  // nearer despite the second matching the tap time. At full width this flips.
  assert.equal(nearestArrival(points, 156, 55, 330, 114), 0);
  assert.equal(nearestArrival(points, 312, 55, 660, 114), 1);
  assert.equal(nearestArrival(points, 156, 27.5, 330, 57), 1);
});

test('fixed lane boundaries favor the upper lane and never fall through to a closer neighbor', () => {
  const points = arrangeMarks([{ x: 100, lane: 1 }, { x: 114, lane: 0 }, { x: 100, lane: 2 }]);
  const hit = (y, radius) => nearestArrival(points, 50, y, 330, 57, radius);
  assert.equal(hit(18.99), 1);
  assert.equal(hit(19), 1);
  assert.equal(hit(19.01), 0);
  assert.equal(hit(38), 0);
  assert.equal(hit(38.01), 2);
  assert.equal(hit(19, 10), -1);
  assert.equal(nearestArrival([points[0]], 50, 18, 330, 57), -1);
});

test('equal distances after fractional scaling keep the smaller original index, not the left dot', () => {
  const points = arrangeMarks([{ x: 110, lane: 2 }, { x: 125, lane: 1 }, { x: 95, lane: 1 }]);
  assert.equal(nearestArrival(points, 60, 57, 360, 114), 1);
  assert.equal(nearestArrival(points, 59.99, 57, 360, 114), 2);
});

test('the hit radius is an inclusive CSS circle, including a zero-radius center hit', () => {
  const points = arrangeMarks([{ x: 330, lane: 1 }]);
  const hit = (x, y, radius) => nearestArrival(points, x, y, 330, 114, radius);
  assert.equal(hit(189, 57), 0);
  assert.equal(hit(189.01, 57), -1);
  assert.equal(hit(168, 61, 5), 0);
  assert.equal(hit(169, 61, 5), -1);
  assert.equal(hit(165, 57, 0), 0);
  assert.equal(hit(165.01, 57, 0), -1);
});

test('canvas edges count but taps and centers outside the canvas do not', () => {
  const points = arrangeMarks(createRelay([0, 213], [0, 2]).marks);
  const hit = (x, y) => nearestArrival(points, x, y, 330, 114);
  assert.equal(hit(0, 0), 0);
  assert.equal(hit(330, 114), 1);
  assert.equal(hit(-0.01, 19), -1);
  assert.equal(hit(330.01, 95), -1);
  assert.equal(hit(8, -0.01), -1);
  assert.equal(hit(322, 114.01), -1);
  const outside = arrangeMarks([{ x: -1, lane: 0 }, { x: 661, lane: 2 }]);
  assert.equal(nearestArrival(outside, 0, 19, 330, 114), -1);
  assert.equal(nearestArrival(outside, 330, 95, 330, 114), -1);
});

test('empty data, collapsed canvases and invalid hit parameters return no index', () => {
  assert.equal(nearestArrival([], 16, 19, 660, 114), -1);
  const points = arrangeMarks([{ x: 16, lane: 0 }]);
  assert.equal(nearestArrival(points, 0, 19, 0, 114), -1);
  assert.equal(nearestArrival(points, 16, 0, 660, 0), -1);
  assert.equal(nearestArrival(points, NaN, 19, 660, 114), -1);
  assert.equal(nearestArrival(points, 16, 19, 660, Infinity), -1);
  assert.equal(nearestArrival(points, 16, 19, 660, 114, -1), -1);
});
