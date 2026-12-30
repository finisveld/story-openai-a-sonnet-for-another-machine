import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadingCut} from './cut-list.mjs';

// Absolute tolerances for sampled values. Integer arrivals and holds are exact.
const PX_EPS = 1e-6;
const MS_EPS = 1e-4;
const SPEED_EPS = 1e-6; // px/ms
const PROGRESS_EPS = 1e-8;

function near(actual, expected, tolerance, label) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${label}: got ${actual}, expected ${expected} ± ${tolerance}`);
}

// Estimate dy/dt from one side only, in physical time. This four-point
// difference is exact for cubics before rounding. A single secant would
// report positive speed even at the flat end of an ordinary smoothstep.
function speed(cut, ms, signedTravelMs) {
  const h = signedTravelMs / 64;
  const y = cut.at(ms).y;
  const delta = k => cut.at(ms + k * h).y - y;
  return (18 * delta(1) - 9 * delta(2) + 2 * delta(3)) / (6 * h);
}

function checkThrough(cut, ms, beforeMs, afterMs) {
  const incoming = speed(cut, ms, -beforeMs);
  const outgoing = speed(cut, ms, afterMs);
  assert.ok(incoming > SPEED_EPS && outgoing > SPEED_EPS,
    `unexpected stop at ${ms} ms: ${incoming} -> ${outgoing} px/ms`);
  near(outgoing, incoming, SPEED_EPS, `speed across ${ms} ms`);
}

// Each test owns its seed; seek order does not depend on other tests.
function randomInt(seed) {
  let state = seed;
  return limit => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * limit);
  };
}

function manuscript() {
  const draw = randomInt(0x5eedc0de);
  const stops = [];
  const arrivals = [0]; // Independent clock, never derived from timeAt().
  let y = 0;
  for (let i = 0; i < 128; i += 1) {
    // A one-pixel correction next to a four-screen pan, plus uneven paragraphs.
    const pixels = i % 8 === 0 ? 1 : i % 8 === 1 ? 4096 : 16 + draw(1200);
    const travelMs = 240 + draw(800) + pixels * (1 + draw(3));
    stops.push({y, holdMs: 0, travelMs, flow: true});
    y += pixels;
    arrivals.push(arrivals[i] + travelMs);
  }
  stops.push({y, holdMs: 0, travelMs: 0});
  return {stops, arrivals};
}

test('flow: every zero-hold join carries positive, continuous velocity without retiming', () => {
  const {stops, arrivals} = manuscript();
  const cut = createReadingCut(stops);
  const last = stops.length - 1;
  assert.equal(cut.durationMs, arrivals[last]);
  near(speed(cut, 0, stops[0].travelMs), 0, SPEED_EPS, 'launch');
  near(speed(cut, arrivals[last], -stops[last - 1].travelMs), 0, SPEED_EPS, 'landing');
  for (let i = 1; i < last; i += 1) {
    const ms = arrivals[i];
    assert.equal(cut.timeAt(stops[i].y), ms);
    assert.deepEqual(cut.at(ms), {y: stops[i].y, index: i, holding: false, progress: 0});
    checkThrough(cut, ms, stops[i - 1].travelMs, stops[i].travelMs);
  }
});

test('flow: inserting a hold brakes and restarts only at that stop', () => {
  const stops = [
    {y: 0, holdMs: 100, travelMs: 900, flow: true},
    {y: 480, holdMs: 0, travelMs: 2000, flow: true},
    {y: 1024, holdMs: 0, travelMs: 500, flow: true},
    {y: 1152, holdMs: 0, travelMs: 1500, flow: true},
    {y: 2200, holdMs: 300, travelMs: 0}
  ];
  const through = createReadingCut(stops);
  checkThrough(through, 3000, 2000, 500);
  const paused = createReadingCut(stops.map((s, i) => i === 2 ? {...s, holdMs: 750} : s));
  assert.equal(through.durationMs, 5300);
  assert.equal(paused.durationMs, 6050);
  assert.deepEqual(stops.map(s => paused.timeAt(s.y)), [0, 1000, 3000, 4250, 5750]);
  checkThrough(paused, 1000, 900, 2000);
  checkThrough(paused, 4250, 500, 1500);
  near(speed(paused, 3000, -2000), 0, SPEED_EPS, 'braking');
  near(speed(paused, 3750, 500), 0, SPEED_EPS, 'restart');
  for (const ms of [3000, 3375, 3749.99]) {
    assert.deepEqual(paused.at(ms), {y: 1024, index: 2, holding: true, progress: 0});
    assert.equal(paused.timeAt(paused.at(ms).y), 3000);
  }
  assert.deepEqual(paused.at(3750), {y: 1024, index: 2, holding: false, progress: 0});
  // Interior positions must include elapsed holds, not just travel times.
  for (const ms of [5500.25, 2999.75, 3750.5, 430.125]) {
    near(paused.timeAt(paused.at(ms).y), ms, MS_EPS, `seek around hold at ${ms} ms`);
  }
  assert.deepEqual(paused.at(-1), {y: 0, index: 0, holding: true, progress: 0});
  assert.deepEqual(paused.at(6051), {y: 2200, index: 4, holding: true, progress: 0});
});

test('flow: omitted, disabled and isolated moves keep the original smoothstep', () => {
  const stops = [
    {y: 12, holdMs: 0, travelMs: 800, flow: true},
    {y: 240, holdMs: 0, travelMs: 1200, flow: true},
    {y: 1024, holdMs: 0, travelMs: 400},
    {y: 1072, holdMs: 0, travelMs: 1600, flow: true},
    {y: 2048, holdMs: 0, travelMs: 900, flow: false},
    {y: 2300, holdMs: 0, travelMs: 600, flow: true},
    {y: 2410, holdMs: 0, travelMs: 1700, flow: true},
    {y: 3900, holdMs: 0, travelMs: 0}
  ];
  const cut = createReadingCut(stops);
  const plain = createReadingCut(stops.map(({y, holdMs, travelMs}) => ({y, holdMs, travelMs})));
  let start = 0;
  for (let i = 0; i < stops.length - 1; i += 1) {
    const {y, travelMs} = stops[i];
    if (i >= 2 && i <= 5) {
      near(speed(cut, start, -stops[i - 1].travelMs), 0, SPEED_EPS, `enter ${i}`);
      near(speed(cut, start, travelMs), 0, SPEED_EPS, `leave ${i}`);
    }
    for (const u of [0.125, 0.25, 0.5, 0.75, 0.875]) {
      const ms = start + u * travelMs;
      const progress = u * u * (3 - 2 * u);
      const expectedY = y + (stops[i + 1].y - y) * progress;
      for (const timeline of i >= 2 && i <= 4 ? [plain, cut] : [plain]) {
        const sample = timeline.at(ms);
        assert.equal(sample.index, i);
        assert.equal(sample.holding, false);
        near(sample.progress, progress, PROGRESS_EPS, `smoothstep ${ms} ms`);
        near(sample.y, expectedY, PX_EPS, `position ${ms} ms`);
        near(timeline.timeAt(expectedY), ms, MS_EPS, `reverse ${expectedY} px`);
      }
    }
    start += travelMs;
  }
  checkThrough(cut, 800, 800, 1200);
  checkThrough(cut, 5500, 600, 1700);
});

test('flow: uneven moves stay strictly inside their bounds and invert fractional times', () => {
  const {stops, arrivals} = manuscript();
  const cut = createReadingCut(stops);
  for (let i = 0; i < stops.length - 1; i += 1) {
    const {y, travelMs} = stops[i];
    const nextY = stops[i + 1].y;
    let previous = y;
    for (let k = 1; k < 32; k += 1) {
      const ms = arrivals[i] + travelMs * k / 32;
      const sample = cut.at(ms);
      assert.equal(sample.index, i);
      assert.equal(sample.holding, false);
      assert.ok(previous < sample.y && sample.y < nextY, `reversal or overshoot at ${ms} ms`);
      near(sample.progress, (sample.y - y) / (nextY - y), PROGRESS_EPS, `progress ${ms} ms`);
      near(cut.timeAt(sample.y), ms, MS_EPS, `time round trip ${ms} ms`);
      previous = sample.y;
    }
  }
});

test('flow: resume at whole-pixel scroll positions in repeatable random order', () => {
  const {stops, arrivals} = manuscript();
  const cut = createReadingCut(stops);
  const draw = randomInt(0xc0ffee);
  for (let n = 0; n < 2048; n += 1) {
    const i = draw(stops.length - 1);
    const y = stops[i].y + draw(stops[i + 1].y - stops[i].y);
    const ms = cut.timeAt(y);
    assert.ok(arrivals[i] <= ms && ms < arrivals[i + 1], `wrong interval for ${y} px`);
    const sample = cut.at(ms);
    assert.equal(sample.index, i);
    near(sample.y, y, PX_EPS, `resume at ${y} px`);
  }
});
