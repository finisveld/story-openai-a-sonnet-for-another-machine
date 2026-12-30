import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrace, measureSpiral, nearestLetter } from './petal-focus.mjs';

const page = [{ x: 4, y: 20 }, { x: 68, y: -12 }, { x: -60, y: 52 }, { x: 57, y: 20 }];
const at = (index, playing = false) => ({ index, ...page[index], playing, emphasis: 1 });
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} should be near ${expected}`);

test('nearestLetter selects the closest center, retaining reading order on ties and overlaps', () => {
  const points = Object.freeze([Object.freeze({ x: 0.5, y: -2 }), Object.freeze([1, -2]), [1, -2]]);
  assert.equal(nearestLetter(points, 0.75, -2, 0.25), 0);
  assert.equal(nearestLetter(points, 0.75 + Number.EPSILON, -2, 1), 1);
  assert.equal(nearestLetter(points, 1, -2, 0), 1);
  assert.equal(nearestLetter(points, 1, -2, 10), 1);
});

test('nearestLetter uses an inclusive disk and a zero radius requires an exact match', () => {
  assert.equal(nearestLetter([[3, 4]], 0, 0, 5), 0);
  assert.equal(nearestLetter([[3, 4]], 0, 0, 4.999999), -1);
  assert.equal(nearestLetter([[4, 4]], 0, 0, 5), -1);
  assert.equal(nearestLetter([{ x: 0, y: 0 }], 0, 0, 0), 0);
  assert.equal(nearestLetter([[1e-200, 0]], 0, 0, 0), -1);
  assert.equal(nearestLetter([[1e200, 0]], 0, 0, 1e199), -1);
});

test('nearestLetter rejects invalid queries and skips bad centers without shifting indices', () => {
  for (const points of [null, {}, [], Array(3), [null, [NaN, 0], { x: 0 }]]) {
    assert.equal(nearestLetter(points, 0, 0, 1), -1);
  }
  const points = [null, ['0', 0], { x: Infinity, y: 0 }, [0, 0]];
  assert.equal(nearestLetter(points, 0, 0, 1), 3);
  assert.equal(nearestLetter(points, 0, 0, -1), -1);
  for (const bad of [NaN, Infinity, -Infinity, null, '0', undefined]) {
    assert.equal(nearestLetter(points, bad, 0, 1), -1);
    assert.equal(nearestLetter(points, 0, bad, 1), -1);
    assert.equal(nearestLetter(points, 0, 0, bad), -1);
  }
});

test('measureSpiral sorts outside in around the supplied center in a wide SVG', () => {
  const points = [{ x: 1000, y: 25 }, [1000, 10], [600, 20], { x: 1600, y: 20 }];
  assert.deepEqual(measureSpiral(points, 1000, 20), {
    steps: [
      { index: 3, radius: 600, angle: 0, turn: null },
      { index: 2, radius: 400, angle: 180, turn: 180 },
      { index: 1, radius: 10, angle: 270, turn: 90 },
      { index: 0, radius: 5, angle: 90, turn: 180 },
    ],
    mean: 150, min: 90, max: 180,
  });
});

test('measureSpiral counts a pair on the same ray as one zero turn', () => {
  const points = [[1203.25, -6.5], { x: 1206.25, y: -2.5 }];
  const { steps, mean, min, max } = measureSpiral(points, 1200.25, -10.5);
  assert.deepEqual(steps.map(s => s.radius), [10, 5]);
  near(steps[0].angle, 53.13010235415598);
  assert.deepEqual([steps[1].turn, mean, min, max], [0, 0, 0, 0]);
});

test('measureSpiral wraps 350 to 10 and back clockwise, with linear statistics', () => {
  const x = Math.cos(Math.PI / 18);
  const y = Math.sin(Math.PI / 18);
  const points = [[3 * x, -3 * y], [2 * x, 2 * y], [x, -y]];
  const { steps, mean, min, max } = measureSpiral(points, 0, 0);
  near(steps[0].angle, 350);
  near(steps[1].angle, 10);
  near(steps[2].angle, 350);
  near(steps[1].turn, 20);
  near(steps[2].turn, 340);
  near(mean, 180);
  near(min, 20);
  near(max, 340);
});

test('measureSpiral keeps ties and duplicates in original order without mutating or sharing data', () => {
  const points = Object.freeze([[0, -5], { x: 1, y: 0 }, [0, 5], [0, 5], [-5, 0], [6, 0]].map(Object.freeze));
  const first = measureSpiral(points, 0, 0);
  assert.deepEqual(first.steps.map(s => s.index), [5, 0, 2, 3, 4, 1]);
  assert.deepEqual(first.steps.map(s => s.turn), [null, 270, 180, 0, 90, 180]);
  assert.equal(first.mean, 144);
  assert.equal(first.min, 0);
  const second = measureSpiral(points, 0, 0);
  assert.deepEqual(second, first);
  first.steps[0].radius = 0;
  assert.equal(second.steps[0].radius, 6);
});

test('measureSpiral keeps near-horizontal angles and turns in [0,360) without negative zero', () => {
  const { steps } = measureSpiral([[5, -0], [4, -1e-18], [3, 1e-18], [2, 0], [1, -1e-10]], 0, 0);
  for (const { angle, turn } of steps) {
    for (const value of [angle, turn]) {
      if (value !== null) assert.ok(value >= 0 && value < 360 && !Object.is(value, -0));
    }
  }
  assert.equal(steps[0].angle, 0);
  assert.ok(steps[2].angle > 0 && steps[2].angle < 1e-15);
  assert.ok(steps[4].turn > 359.9999);
});

test('measureSpiral has no turn statistics for empty and single-point inputs', () => {
  const empty = { steps: [], mean: null, min: null, max: null };
  assert.deepEqual(measureSpiral([], 0, 0), empty);
  assert.deepEqual(measureSpiral([[-2.5, 1.25]], -2.5, 5.25), {
    ...empty, steps: [{ index: 0, radius: 4, angle: 270, turn: null }],
  });
});

test('measureSpiral rejects invalid centers, malformed points, holes and undefined bearings', () => {
  for (const bad of [undefined, null, '0', NaN, Infinity, -Infinity]) {
    assert.throws(() => measureSpiral([], bad, 0), TypeError);
    assert.throws(() => measureSpiral([], 0, bad), TypeError);
    assert.throws(() => measureSpiral([[1, bad]], 0, 0), TypeError);
    assert.throws(() => measureSpiral([{ x: bad, y: 1 }], 0, 0), TypeError);
  }
  for (const points of [null, {}, [null], Array(1), [[1]], [{ x: 2 }]]) {
    assert.throws(() => measureSpiral(points, 0, 0), TypeError);
  }
  assert.throws(() => measureSpiral([[0, 0], { x: 3, y: 4 }], 3, 4), {
    name: 'RangeError', message: /points\[1\].*center/,
  });
});

test('measureSpiral preserves representable radii and reports offset or radius overflow', () => {
  const { steps } = measureSpiral([[0, 1e-200], [1e200, 0]], 0, 0);
  assert.deepEqual(steps.map(s => s.radius), [1e200, 1e-200]);
  const huge = Number.MAX_VALUE;
  const overflow = { name: 'RangeError', message: /overflow/ };
  assert.throws(() => measureSpiral([[huge, 0]], -huge, 0), overflow);
  assert.throws(() => measureSpiral([[huge, huge]], 0, 0), overflow);
});

test('initially parked at the end; arrival stops, and only play restarts', () => {
  const trace = createTrace(page, 1000);
  assert.deepEqual(trace.sample(0), at(3));
  assert.deepEqual(trace.play(100), at(0, true));
  assert.deepEqual(trace.sample(1100), at(1, true));
  assert.equal(trace.sample(2099).index, 1);
  assert.deepEqual(trace.sample(2100), at(2, true));
  assert.deepEqual(trace.sample(3100), at(3));
  assert.deepEqual(trace.sample(1e7), at(3));
  assert.deepEqual(trace.play(1e7), at(0, true));
  assert.deepEqual(trace.pause(2e7), at(3));
});

test('60% dwell, eased segment with symmetric fading, switch only on arrival', () => {
  const trace = createTrace(page, 1000);
  trace.play(0);
  assert.deepEqual(trace.sample(600), at(0, true));
  const early = trace.sample(700);
  const middle = trace.sample(800);
  const late = trace.sample(900);
  // At 1/4 of travel time smoothstep covers 5/32 of the segment, not 1/4.
  near(early.x, 14);
  near(early.y, 15);
  near(middle.x, 36);
  near(middle.y, 4);
  near(late.x, 58);
  near(late.y, -7);
  assert.ok(early.emphasis > 0 && early.emphasis < 1);
  near(middle.emphasis, 0);
  near(late.emphasis, early.emphasis);
  assert.equal(trace.sample(999.99).index, 0);
  assert.deepEqual(trace.sample(1000), at(1, true));
  assert.deepEqual(trace.sample(1600), at(1, true));
});

test('pause samples its timestamp, resume keeps the phase, repeated play does not reset', () => {
  const trace = createTrace(page, 1000);
  trace.play(10);
  const frozen = trace.pause(710);
  assert.equal(frozen.playing, false);
  near(frozen.x, 14);
  assert.deepEqual(trace.sample(5000), frozen);
  assert.deepEqual(trace.pause(5100), frozen);
  assert.deepEqual(trace.play(6000), { ...frozen, playing: true });
  const moving = trace.play(6100);
  near(moving.x, 36);
  assert.deepEqual(trace.sample(6090), moving); // stale frame
  assert.deepEqual(trace.sample(6300), at(1, true));
});

test('previous, next and slider seeks stop immediately and discard partial travel', () => {
  const trace = createTrace(page, 100);
  trace.play(0);
  const moving = trace.sample(280);
  assert.deepEqual(trace.seek(moving.index - 1, 281), at(1));
  assert.deepEqual(trace.sample(500), at(1));
  assert.deepEqual(trace.play(501), at(1, true));
  assert.deepEqual(trace.sample(561), at(1, true));
  assert.deepEqual(trace.seek(2, 580), at(2));
  assert.deepEqual(trace.seek(1.9, 590), at(1));
  assert.deepEqual(trace.seek(-7, 600), at(0));
  assert.deepEqual(trace.seek(99, 610), at(3));
});

test('step uses the event time just before, at and after an unsampled boundary', () => {
  for (const [now, target] of [[149.999, 1], [150, 2], [150.001, 2]]) {
    const trace = createTrace(page, 100);
    trace.play(50);
    assert.equal(trace.sample(145).index, 0);
    assert.deepEqual(trace.step(1, now), at(target));
    assert.deepEqual(trace.sample(1000), at(target));
  }
});

test('backward step accounts for resume offsets, skipped frames and automatic completion', () => {
  const trace = createTrace(page, 100);
  trace.play(0);
  trace.pause(180);
  trace.play(500);
  assert.deepEqual(trace.step(-1, 520), at(1)); // 180 + 20 = arrival at index 2
  trace.play(600);
  assert.deepEqual(trace.step(-1, 900), at(2)); // playback reached the end unseen
  assert.deepEqual(trace.play(901), at(2, true));
  assert.deepEqual(trace.sample(961), at(2, true));
});

test('step clamps without wrapping, truncates the offset and snaps out of a glide', () => {
  const trace = createTrace(page, 100);
  assert.deepEqual(trace.step(1, 0), at(3));
  assert.deepEqual(trace.step(-1, 1), at(2));
  assert.deepEqual(trace.step(-1.5, 2), at(1));
  assert.deepEqual(trace.step(-9, 3), at(0));
  assert.deepEqual(trace.step(-1, 4), at(0));
  trace.play(5);
  assert.deepEqual(trace.step(0, 185), at(1));
  assert.deepEqual(trace.step(9, 186), at(3));
  assert.deepEqual(createTrace([page[0]], 100).step(1, 0), at(0));
});

test('invalid step arguments cannot advance or stop the running trace', () => {
  const trace = createTrace(page, 100);
  trace.play(0);
  for (const bad of [NaN, Infinity, -Infinity, undefined, '1']) {
    assert.throws(() => trace.step(bad, 500), TypeError);
    assert.throws(() => trace.step(1, bad), TypeError);
  }
  assert.deepEqual(trace.sample(100), at(1, true));
});

test('fractional millisecond steps switch at the absolute timestamp, not a frame later', () => {
  const step = 1000 / 60;
  const trace = createTrace(page, step);
  trace.play(1000);
  assert.equal(trace.sample(1000 + step - 0.001).index, 0);
  assert.deepEqual(trace.sample(1000 + step), at(1, true));
  assert.deepEqual(trace.sample(1000 + 3 * step), at(3));
});

test('different frame rates and omitted frames give the same absolute-time result', () => {
  const start = 123.25;
  const read = (fps) => {
    const trace = createTrace(page, 137.5);
    trace.play(start);
    for (let i = 1; i * 1000 / fps < 385; i++) trace.sample(start + i * 1000 / fps);
    return trace.sample(start + 385); // 2.8 steps
  };
  const sparse = read(1);
  assert.equal(sparse.index, 2);
  near(sparse.x, -1.5);
  for (const fps of [24, 60, 144]) assert.deepEqual(read(fps), sparse);

  const many = createTrace(Array.from({ length: 5000 }, (_, i) => [i, 0]), 250);
  many.play(start);
  const jumped = many.sample(start + 4096 * 250 + 200);
  assert.equal(jumped.index, 4096);
  near(jumped.x, 4096.5);
  assert.equal(many.sample(Number.MAX_SAFE_INTEGER).playing, false);
});

test('a long jump stays inside its segment and hides the halo across unrelated text', () => {
  const trace = createTrace([[-4, 0], [0, 0], [1e6, -2e6], [1e6 + 4, -2e6]], 1000);
  trace.seek(1, 0);
  trace.play(0);
  let previous = 0;
  for (let ms = 0; ms < 1000; ms += 10) {
    const { index, x, y, emphasis } = trace.sample(ms);
    assert.equal(index, 1);
    assert.ok(previous <= x && x <= 1e6);
    near(y, -2 * x);
    assert.ok(emphasis >= 0 && emphasis <= 1);
    if (ms >= 650 && ms <= 950) assert.equal(emphasis, 0);
    previous = x;
  }
  assert.deepEqual(trace.sample(1000), { index: 2, x: 1e6, y: -2e6, playing: true, emphasis: 1 });
});

test('singletons never play; coincident letters still have distinct reading steps', () => {
  const one = createTrace([page[0]], 100);
  assert.deepEqual(one.play(0), at(0));
  assert.deepEqual(one.seek(42, 10), at(0));
  assert.deepEqual(one.pause(20), at(0));
  const two = createTrace([page[0], page[0]], 100);
  two.play(0);
  assert.deepEqual(two.sample(80), at(0, true));
  assert.deepEqual(two.sample(100), { ...at(0), index: 1 });
});

test('neither the input nor returned frames can mutate the stored route', () => {
  const input = [{ ...page[0] }, [68, -12]];
  const trace = createTrace(input, 100);
  input[0].x = 100;
  input[1][1] = 100;
  input.reverse();
  const first = trace.play(0);
  first.y = -999;
  assert.deepEqual(trace.sample(0), at(0, true));
  assert.deepEqual(trace.sample(100), at(1));
});

test('reject malformed inputs and leave playback intact after rejected commands', () => {
  assert.throws(() => createTrace([], 10), RangeError);
  for (const points of [null, {}, Array(2), [null], [{ x: 1 }], [[NaN, 1]], [[2, Infinity]]]) {
    assert.throws(() => createTrace(points, 10), TypeError);
  }
  for (const duration of [0, -1]) assert.throws(() => createTrace(page, duration), RangeError);
  for (const bad of [undefined, '10', NaN, Infinity, -Infinity]) {
    assert.throws(() => createTrace(page, bad), TypeError);
    const trace = createTrace(page, 100);
    trace.play(100);
    for (const method of [trace.pause, trace.play, trace.sample]) {
      assert.throws(() => method(bad), TypeError);
    }
    assert.throws(() => trace.seek(2, bad), TypeError);
    assert.throws(() => trace.seek(bad, 1000), TypeError);
    assert.deepEqual(trace.sample(200), at(1, true));
  }
});
