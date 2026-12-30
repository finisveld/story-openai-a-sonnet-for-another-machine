import test from 'node:test';
import assert from 'node:assert/strict';
import {compileCut, createReadingCut, sampleShot} from './cut-list.mjs';

test('plays contiguous shots with exact first and last frames', () => {
  const cut = compileCut([
    {id: 'opening', frames: 3},
    {id: 'opening', frames: 2}
  ], 30);

  assert.equal(cut.frames, 5);
  assert.equal(cut.duration, 5 / 30);
  assert.deepEqual(cut.at(0), {
    id: 'opening', progress: 0, frame: 0, localFrame: 0, index: 0
  });
  assert.deepEqual(cut.at(2), {
    id: 'opening', progress: 1, frame: 2, localFrame: 2, index: 0
  });
  assert.deepEqual(cut.at(3), {
    id: 'opening', progress: 0, frame: 3, localFrame: 0, index: 1
  });
  assert.deepEqual(cut.at(4), {
    id: 'opening', progress: 1, frame: 4, localFrame: 1, index: 1
  });
});

test('supports partial, reverse, hold, smooth, and one-frame shots', () => {
  const cut = compileCut([
    {id: 'partial', frames: 3, from: 0.2, to: 0.8},
    {id: 'reverse', frames: 3, from: 0.75, to: 0.25},
    {id: 'hold', frames: 2, from: 0.4, to: 0.4},
    {id: 'smooth', frames: 5, from: 0, to: 1, ease: 'smooth'},
    {id: 'single', frames: 1, from: 0.2, to: 0.9}
  ], 25);

  assert.deepEqual([0, 1, 2].map((frame) => cut.at(frame).progress), [0.2, 0.5, 0.8]);
  assert.deepEqual([3, 4, 5].map((frame) => cut.at(frame).progress), [0.75, 0.5, 0.25]);
  assert.deepEqual([6, 7].map((frame) => cut.at(frame).progress), [0.4, 0.4]);
  assert.deepEqual([8, 9, 10, 11, 12].map((frame) => cut.at(frame).progress), [0, 0.15625, 0.5, 0.84375, 1]);
  assert.equal(cut.at(13).progress, 0.2);
});

test('maps seconds to frames without losing boundaries to floating point', () => {
  const cut = compileCut([
    {id: 'a', frames: 2},
    {id: 'b', frames: 3}
  ], 29.97);

  assert.equal(cut.atSeconds(0).frame, 0);
  assert.equal(cut.atSeconds(1 / 29.97).frame, 1);
  assert.equal(cut.atSeconds(2 / 29.97).frame, 2);
  assert.equal(cut.atSeconds(cut.duration).frame, 4);
  assert.equal(cut.atSeconds((4 + 0.99) / 29.97).frame, 4);
  assert.equal(cut.atSeconds((1 - 0.01) / 29.97).frame, 0);
});

test('handles a three-hour 60fps cut and irregular random seeks', () => {
  const framesPerShot = 3 * 60 * 60 * 60 / 12;
  const shots = Array.from({length: 12}, (_, index) => ({
    id: `shot-${index % 4}`,
    frames: framesPerShot,
    from: (index % 3) / 10,
    to: 1 - (index % 2) / 10
  }));
  const cut = compileCut(shots, 60);

  assert.equal(framesPerShot, 54000);
  assert.equal(cut.frames, 3 * 60 * 60 * 60);
  assert.equal(cut.duration, 3 * 60 * 60);
  for (const frame of [0, 53999, 54000, 123456, 323999, cut.frames - 1]) {
    const sample = cut.at(frame);
    assert.equal(sample.frame, frame);
    assert.equal(sample.index, Math.floor(frame / framesPerShot));
    assert.equal(sample.localFrame, frame % framesPerShot);
  }
});

test('rejects malformed input and out-of-range seeks', () => {
  assert.throws(() => compileCut('not an array', 30), TypeError);
  assert.throws(() => compileCut([], 0), RangeError);
  assert.throws(() => compileCut([{id: 'x', frames: 0}], 30), RangeError);
  assert.throws(() => compileCut([{id: 'x', frames: 1.5}], 30), RangeError);
  assert.throws(() => compileCut([{id: 'x', frames: 1, from: -0.1}], 30), RangeError);
  assert.throws(() => compileCut([{id: 'x', frames: 1, to: 1.1}], 30), RangeError);
  assert.throws(() => compileCut([{id: 'x', frames: 1, ease: 'cubic'}], 30), RangeError);
  assert.throws(() => compileCut([{id: 4, frames: 1}], 30), TypeError);

  const cut = compileCut([{id: 'x', frames: 2}], 24);
  assert.throws(() => cut.at(-1), RangeError);
  assert.throws(() => cut.at(2), RangeError);
  assert.throws(() => cut.at(0.5), TypeError);
  assert.throws(() => cut.atSeconds(-0.001), RangeError);
  assert.throws(() => cut.atSeconds(cut.duration + 0.001), RangeError);
  assert.throws(() => cut.atSeconds(Infinity), TypeError);
  assert.throws(() => compileCut([], 24).atSeconds(0), RangeError);
});

test('standalone samples include both discrete endpoints', () => {
  assert.equal(sampleShot({id: 'x', frames: 1}, 0).progress, 0);
  assert.equal(sampleShot({id: 'x', frames: 4}, 0).progress, 0);
  assert.equal(sampleShot({id: 'x', frames: 4}, 3).progress, 1);
});

test('ranges merge holds across duplicate-shot boundaries and keep motion natural', () => {
  const cut = compileCut([
    {id: 'hold', frames: 3, from: 0.2, to: 0.2},
    {id: 'hold', frames: 1, from: 0.2, to: 0.9},
    {id: 'hold', frames: 3, from: 0.2, to: 0.8},
    {id: 'other', frames: 2, from: 0.2, to: 0.2}
  ], 30);

  assert.deepEqual([...cut.ranges()], [
    {start: 0, frames: 5, id: 'hold', progress: 0.2},
    {start: 5, frames: 1, id: 'hold', progress: 0.5},
    {start: 6, frames: 1, id: 'hold', progress: 0.8},
    {start: 7, frames: 2, id: 'other', progress: 0.2}
  ]);
});

test('ranges are equivalent to at for reverse and cross-segment endpoints', () => {
  const cut = compileCut([
    {id: 'reverse', frames: 3, from: 0.8, to: 0.2},
    {id: 'reverse', frames: 2, from: 0.2, to: 0.2},
    {id: 'reverse', frames: 2, from: 0.2, to: 0.8},
    {id: 'single', frames: 1, from: 0.6, to: 0.1}
  ], 24);
  const ranges = [...cut.ranges()];
  let covered = 0;

  for (const range of ranges) {
    assert.equal(range.start, covered);
    for (let offset = 0; offset < range.frames; offset += 1) {
      const sample = cut.at(range.start + offset);
      assert.equal(sample.id, range.id);
      assert.equal(sample.progress, range.progress);
    }
    covered += range.frames;
  }
  assert.equal(covered, cut.frames);
  assert.deepEqual(ranges, [
    {start: 0, frames: 1, id: 'reverse', progress: 0.8},
    {start: 1, frames: 1, id: 'reverse', progress: 0.5},
    {start: 2, frames: 4, id: 'reverse', progress: 0.2},
    {start: 6, frames: 1, id: 'reverse', progress: 0.8},
    {start: 7, frames: 1, id: 'single', progress: 0.6}
  ]);
});

test('ranges are lazy and independently re-entrant for long holds', () => {
  const cut = compileCut([
    {id: 'millions', frames: 5_000_000, from: 0.375, to: 0.375},
    {id: 'tail', frames: 2, from: 0, to: 1}
  ], 60);
  const first = cut.ranges();

  assert.equal(typeof first.next, 'function');
  assert.equal(first[Symbol.iterator](), first);
  assert.deepEqual(first.next(), {
    done: false,
    value: {start: 0, frames: 5_000_000, id: 'millions', progress: 0.375}
  });

  const second = cut.ranges();
  assert.deepEqual([...second], [
    {start: 0, frames: 5_000_000, id: 'millions', progress: 0.375},
    {start: 5_000_000, frames: 1, id: 'tail', progress: 0},
    {start: 5_000_001, frames: 1, id: 'tail', progress: 1}
  ]);
  assert.deepEqual(first.next(), {
    done: false,
    value: {start: 5_000_000, frames: 1, id: 'tail', progress: 0}
  });
  assert.deepEqual(first.next(), {
    done: false,
    value: {start: 5_000_001, frames: 1, id: 'tail', progress: 1}
  });
  assert.deepEqual(first.next(), {done: true, value: undefined});
});

function assertNear(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not near ${expected}`);
}

test('reading: holds, eased movement, immediate departures and a clamped final hold', () => {
  const cut = createReadingCut([
    {y: 40, holdMs: 100, travelMs: 400},
    {y: 360, holdMs: 0, travelMs: 200},
    {y: 680, holdMs: 50, travelMs: 800},
    {y: 840, holdMs: 75, travelMs: 0}
  ]);
  assert.equal(cut.durationMs, 1625);
  for (const ms of [-500, 0, 99.999]) {
    assert.deepEqual(cut.at(ms), {y: 40, index: 0, holding: true, progress: 0});
  }
  assert.deepEqual(cut.at(100), {y: 40, index: 0, holding: false, progress: 0});
  assert.deepEqual(cut.at(200), {y: 90, index: 0, holding: false, progress: 0.15625});
  assert.deepEqual(cut.at(400), {y: 310, index: 0, holding: false, progress: 0.84375});
  assert.deepEqual(cut.at(500), {y: 360, index: 1, holding: false, progress: 0});
  assert.deepEqual(cut.at(600), {y: 520, index: 1, holding: false, progress: 0.5});
  assert.deepEqual(cut.at(700), {y: 680, index: 2, holding: true, progress: 0});
  assert.deepEqual(cut.at(749.999), cut.at(700));
  assert.deepEqual(cut.at(750), {y: 680, index: 2, holding: false, progress: 0});
  for (const ms of [1550, 1600, cut.durationMs, 1e9]) {
    assert.deepEqual(cut.at(ms), {y: 840, index: 3, holding: true, progress: 0});
  }

  // Exactly on a stop, resuming playback replays the whole hold.
  assert.deepEqual([-10, 40, 360, 680, 840, 900].map(cut.timeAt), [0, 0, 500, 700, 1550, 1550]);
  assert.equal(cut.timeAt(cut.at(750).y), 700);
  assertNear(cut.timeAt(90), 200);
  assertNear(cut.timeAt(310), 400);
});

test('reading: resume from arbitrary scroll offsets and invert fractional playback times', () => {
  const stops = [
    {y: -12.5, holdMs: 0, travelMs: 887.75},
    {y: 520.25, holdMs: 120.5, travelMs: 3141.25},
    {y: 1930, holdMs: 500.25, travelMs: 723.5},
    {y: 2000.875, holdMs: 0, travelMs: 0}
  ];
  const cut = createReadingCut(stops);
  let arrival = 0;
  for (let i = 0; i < stops.length - 1; i += 1) {
    const {y, holdMs, travelMs} = stops[i];
    const span = stops[i + 1].y - y;
    assert.equal(cut.timeAt(y), arrival);
    assert.equal(cut.at(arrival).holding, holdMs > 0);
    for (const u of [0.9999, 0.125, 0.73, 1 / 3, 0.0001, 0.5]) {
      const ms = arrival + holdMs + u * travelMs;
      const sample = cut.at(ms);
      assert.equal(sample.index, i);
      assert.equal(sample.holding, false);
      const progress = 3 * u ** 2 - 2 * u ** 3;
      assertNear(sample.progress, progress);
      assertNear(sample.y, y + span * progress);
      assertNear(cut.timeAt(sample.y), ms, 1e-6);

      const scrollY = y + u * span;
      assertNear(cut.at(cut.timeAt(scrollY)).y, scrollY);
    }
    arrival += holdMs + travelMs;
  }
  assert.equal(cut.durationMs, arrival);
  assert.deepEqual(cut.at(-1), {y: -12.5, index: 0, holding: false, progress: 0});
  assert.deepEqual(cut.at(arrival), {y: 2000.875, index: 3, holding: true, progress: 0});
});

test('reading: stop objects, the input array and returned samples are not live state', () => {
  const stops = [
    {y: 10, holdMs: 20, travelMs: 400},
    {y: 90, holdMs: 30, travelMs: 0}
  ];
  const cut = createReadingCut(stops);
  stops[0].travelMs = 0;
  stops[0].holdMs = 500;
  stops[1].y = -1;
  stops.length = 0;
  cut.at(220).y = 999;
  assert.equal(cut.durationMs, 450);
  assert.deepEqual(cut.at(220), {y: 50, index: 0, holding: false, progress: 0.5});
  assertNear(cut.timeAt(50), 220);
  assert.equal(cut.timeAt(90), 420);
});

test('reading: independent jumps through a 100001-stop manuscript beyond 32-bit time', () => {
  const last = 100_000;
  const stops = Array.from({length: last + 1}, (_, i) => ({
    y: i * 128 + (i % 2) * 16,
    holdMs: i % 2 === 0 ? 5000 : 0,
    travelMs: i === last ? 0 : 60_000
  }));
  const cut = createReadingCut(stops);
  assert.equal(cut.durationMs, 6_250_005_000);
  assert.equal(cut.timeAt(stops[last].y), 6_250_000_000);
  assert.equal(cut.at(cut.durationMs).index, last);

  // Deterministic, non-sequential visits with a closed-form timing oracle.
  for (let n = 0; n < 2048; n += 1) {
    const i = (last - 1 + n * 7919) % last;
    const arrival = i * 60_000 + Math.ceil(i / 2) * 5000;
    const ms = arrival + stops[i].holdMs + 15_000;
    const y = stops[i].y + (stops[i + 1].y - stops[i].y) * 0.15625;
    assert.equal(cut.timeAt(stops[i].y), arrival);
    assert.deepEqual(cut.at(ms), {y, index: i, holding: false, progress: 0.15625});
    assertNear(cut.timeAt(y), ms, 1e-6);
  }
});

test('reading: retain tiny offsets near flat slopes and handle large finite coordinates', () => {
  const duration = 1e12;
  for (const [from, ms] of [[0, 1], [-1, duration - 1]]) {
    const cut = createReadingCut([
      {y: from, holdMs: 0, travelMs: duration},
      {y: from + 1, holdMs: 0, travelMs: 0}
    ]);
    assertNear(cut.timeAt(cut.at(ms).y), ms);
  }
  const wide = createReadingCut([
    {y: -Number.MAX_VALUE, holdMs: 0, travelMs: 100},
    {y: Number.MAX_VALUE, holdMs: 0, travelMs: 0}
  ]);
  assert.equal(wide.at(50).y, 0);
  assertNear(wide.timeAt(0), 50);
});

test('reading flow: shares physical velocity, not progress slope, across unequal legs', () => {
  const cut = createReadingCut([
    {y: 0, holdMs: 25, travelMs: 200, flow: true},
    {y: 200, holdMs: 0, travelMs: 400, flow: true},
    {y: 1000, holdMs: 0, travelMs: 100, flow: true},
    {y: 1050, holdMs: 75, travelMs: 0}
  ]);
  assert.equal(cut.durationMs, 800);
  assert.deepEqual([-1, 0, 200, 1000, 1050, 1100].map(cut.timeAt), [0, 0, 225, 625, 725, 725]);
  assert.deepEqual(cut.at(-1), {y: 0, index: 0, holding: true, progress: 0});
  assert.deepEqual(cut.at(25), {y: 0, index: 0, holding: false, progress: 0});
  assert.deepEqual(cut.at(225), {y: 200, index: 1, holding: false, progress: 0});
  assert.deepEqual(cut.at(625), {y: 1000, index: 2, holding: false, progress: 0});
  assert.deepEqual(cut.at(725), {y: 1050, index: 3, holding: true, progress: 0});
  assert.deepEqual(cut.at(900), cut.at(725));

  // Secants 1, 2, 1/2 give weighted harmonic velocities 9/7 and 5/7.
  // At half time the Hermite progress is 1/2 + (startSlope-endSlope)/8.
  for (const [ms, progress] of [[125, 19 / 56], [425, 15 / 28], [675, 19 / 28]]) {
    assertNear(cut.at(ms).progress, progress);
  }
  const dt = 0.001;
  for (const [ms, speed] of [[25, 0], [225, 9 / 7], [625, 5 / 7], [725, 0]]) {
    const {y} = cut.at(ms);
    assertNear((y - cut.at(ms - dt).y) / dt, speed, 2e-5);
    assertNear((cut.at(ms + dt).y - y) / dt, speed, 2e-5);
  }
  // At 145 and 665 the nearer endpoint differs in distance and time.
  for (const ms of [665, 145, 425, 224.875, 625.125]) {
    assertNear(cut.timeAt(cut.at(ms).y), ms);
  }
});

test('reading flow: holds, missing flags and non-true flags break only adjacent joins', () => {
  const stops = Array.from({length: 10}, (_, i) => ({
    y: 100 * i, holdMs: i === 5 ? 50 : 0, travelMs: i === 9 ? 0 : 100, flow: true
  }));
  delete stops[2].flow;
  stops[7].flow = 1;
  const plain = createReadingCut(stops.map(stop => ({...stop, flow: false})));
  const cut = createReadingCut(stops);
  for (const stop of stops) stop.flow = false;
  stops.length = 0;

  assert.equal(cut.durationMs, 950);
  assert.deepEqual(cut.at(500), {y: 500, index: 5, holding: true, progress: 0});
  assert.deepEqual(cut.at(549.99), cut.at(500));
  assert.deepEqual(cut.at(550), {y: 500, index: 5, holding: false, progress: 0});
  assert.equal(cut.timeAt(500), 500);
  const quarters = [0.109375, 0.296875, 0.15625, 0.109375, 0.296875,
    0.109375, 0.296875, 0.15625, 0.15625];
  for (const [i, progress] of quarters.entries()) {
    const ms = 100 * i + (i >= 5 ? 50 : 0) + 25;
    const y = 100 * (i + progress);
    assert.deepEqual(cut.at(ms), {y, index: i, holding: false, progress});
    assertNear(cut.timeAt(y), ms);
    if (i === 2 || i === 7 || i === 8) {
      assert.deepEqual(cut.at(ms + 48.25), plain.at(ms + 48.25));
      assert.equal(cut.timeAt(y), plain.timeAt(y));
    }
  }
});

test('reading flow: stays strictly inside each leg across extreme distance and time ratios', () => {
  const positions = [-1e12, -1, 0, 1e-9, 1, 1e12];
  const times = [0.5, 32, 4096, 64, 2, 0];
  const cut = createReadingCut(positions.map((y, i) => ({
    y, holdMs: 0, travelMs: times[i], flow: true
  })));
  // The tiny middle leg has both normalized slopes close to three.
  assert.ok(cut.at(32.5 + 1024).progress > 0.4);
  let arrival = 0;
  for (let i = 0; i < positions.length - 1; i += 1) {
    let previous = cut.at(arrival);
    assert.equal(previous.y, positions[i]);
    for (let j = 1; j < 256; j += 1) {
      const ms = arrival + times[i] * j / 256;
      const sample = cut.at(ms);
      assert.ok(previous.y < sample.y && sample.y < positions[i + 1]);
      assert.ok(previous.progress < sample.progress && sample.progress < 1);
      assertNear(cut.timeAt(sample.y), ms, 1e-7);
      previous = sample;
    }
    arrival += times[i];
  }
});

test('reading flow: independent resume and random seeks over a long continuous run', () => {
  const last = 4096;
  const legMs = 2 ** 32;
  const position = i => 3 * i + i % 2;
  const cut = createReadingCut(Array.from({length: last + 1}, (_, i) => ({
    y: position(i), holdMs: 0, travelMs: i === last ? 0 : legMs, flow: true
  })));
  assert.equal(cut.durationMs, last * legMs);
  for (let n = 0; n < 1024; n += 1) {
    const i = 1 + (last - 3 + n * 7919) % (last - 2);
    const u = (1 + n * 53 % 127) / 128;
    const span = position(i + 1) - position(i);
    // Interior joins all travel 8/3 units per legMs (alternating spans 4, 2).
    const y = position(i) + span * u * u * (3 - 2 * u) + (8 / 3) * u * (1 - u) * (1 - 2 * u);
    const ms = (i + u) * legMs;
    const scroll = position(i) + span * u;
    assertNear(cut.at(cut.timeAt(scroll)).y, scroll);
    assert.equal(cut.timeAt(position(i)), i * legMs);
    const sample = cut.at(ms);
    assert.equal(sample.index, i);
    assertNear(sample.y, y);
    assertNear(cut.timeAt(sample.y), ms, 0.01);
  }
});

test('reading flow: retains tiny offsets near both flat ends and a through point', () => {
  const legMs = 1e12;
  for (const [from, ms] of [[0, 1], [-1, legMs - 1], [-1, legMs + 1], [-2, 2 * legMs - 1]]) {
    const cut = createReadingCut([0, 1, 2].map(i => ({
      y: from + i, holdMs: 0, travelMs: i === 2 ? 0 : legMs, flow: true
    })));
    assertNear(cut.timeAt(cut.at(ms).y), ms);
  }
});

test('reading flow: scales large weights and falls back safely for unrepresentable speeds', () => {
  for (const [distance, legMs] of [[8e307, 1], [1, 8e307]]) {
    const cut = createReadingCut([0, 1, 2].map(i => ({
      y: distance * i, holdMs: 0, travelMs: i === 2 ? 0 : legMs, flow: true
    })));
    assertNear(cut.at(legMs / 2).progress, 0.375);
    assertNear(cut.timeAt(1.625 * distance) / legMs, 1.5);
  }

  const max = Number.MAX_VALUE;
  for (const [positions, legMs] of [
    [[-max, max / 2, max], 100], // span overflows
    [[0, 1e308, 1.5e308], 0.25], // speed overflows
    [[-1e-300, 0, 2], 1e30], // speed underflows
    [[-1e-300, 0, 1e300], 1] // only the ratio underflows
  ]) {
    const stops = positions.map((y, i) => ({y, holdMs: 0, travelMs: i === 2 ? 0 : legMs}));
    const plain = createReadingCut(stops);
    const cut = createReadingCut(stops.map(stop => ({...stop, flow: true})));
    for (const u of [0.25, 0.75, 1.25, 1.75]) {
      const sample = cut.at(u * legMs);
      assert.deepEqual(sample, plain.at(u * legMs));
      assert.ok(Number.isFinite(sample.y));
      assertNear(cut.timeAt(sample.y) / legMs, u);
    }
  }

  // The first secant overflows, but the next two legs still flow together.
  const local = createReadingCut([-1e308, 0, 1, 2].map((y, i) => ({
    y, holdMs: 0, travelMs: i === 3 ? 0 : 0.25, flow: true
  })));
  assert.equal(local.at(0.125).progress, 0.5);
  assert.equal(local.at(0.375).progress, 0.375);
  assert.equal(local.at(0.625).progress, 0.625);
});

// 74 stops: 73 actions of 65 s plus a final 55 s still at the 80-minute scale.
// Each cycle pairs two flowing paragraphs, a one-pixel move and a slow ease-out.
function mixedReadingRoute(minutes = 80) {
  const second = 1000 * minutes / 80;
  const cycle = [
    {distance: 160.25, hold: 20, flow: true},
    {distance: 95.75, hold: 0, flow: true},
    {distance: 1, hold: 25, flow: false},
    {distance: 64, hold: 5, flow: false}
  ];
  const stops = [];
  let y = 0;
  for (let i = 0; i < 73; i += 1) {
    const {distance, hold, flow} = cycle[i % cycle.length];
    stops.push({y, holdMs: hold * second, travelMs: (65 - hold) * second, flow});
    y += distance;
  }
  stops.push({y, holdMs: 55 * second, travelMs: 0});
  return {stops, route: createReadingCut(stops)};
}

test('reading resume: separate inverse error from rounded handoff drift over 15–90 minutes', t => {
  for (const minutes of [15, 30, 45, 60, 75, 80, 90]) {
    const {route, stops} = mixedReadingRoute(minutes);
    assert.equal(route.durationMs, minutes * 60_000);
    let arrival = 0;
    let maxInverseError = 0;
    let maxReplay = 0;
    let maxSkip = 0;
    for (const {y, holdMs, travelMs} of stops) {
      const departure = arrival + holdMs;
      assert.equal(route.timeAt(y), arrival);
      const probes = [arrival, departure];
      if (holdMs) probes.push(arrival + 1, arrival + holdMs / 2, departure - 1);
      if (travelMs) {
        probes.push(departure + 1, departure + travelMs / 3, departure + travelMs / 2,
          departure + travelMs - 1);
      }
      for (const ms of probes) {
        const actual = route.at(ms).y;
        const inverse = route.timeAt(actual);
        // Even an exact coordinate maps the whole hold and departure to arrival.
        const expected = ms <= departure ? arrival : ms;
        maxInverseError = Math.max(maxInverseError, Math.abs(inverse - expected));
        assertNear(route.at(inverse).y, actual);

        const pixel = Math.round(actual);
        const drift = route.timeAt(pixel) - ms;
        maxReplay = Math.max(maxReplay, -drift);
        maxSkip = Math.max(maxSkip, drift);
        assert.equal(route.resumeAt(pixel, ms), ms);
        assert.equal(route.resumeAt(actual, ms, 0), ms);
      }
      arrival = departure + travelMs;
    }
    t.diagnostic(`${minutes} min: max raw inverse error ${maxInverseError} ms; ` +
      `rounded timeAt drift on probes [-${maxReplay}, +${maxSkip}] ms`);
    assert.ok(maxInverseError < 0.001);
  }
});

test('reading resume: repeated one-second handoffs do not skip a tail or restart a still', () => {
  const {route} = mixedReadingRoute();
  const pixelAt = ms => Math.round(route.at(ms).y);
  // 64 px in 60 s: 3 s before arrival just 0.464 px remain. The same
  // pixel persists through the 20 s hold and into the next flow action.
  assertNear(321 - route.at(257_000).y, 0.464);
  for (const [ms, drift] of [[257_000, 3000], [260_000, 0], [279_999, -19_999],
    [280_000, -20_000], [281_000, -21_000]]) {
    const pixel = pixelAt(ms);
    assert.equal(pixel, 321);
    assert.equal(route.timeAt(pixel) - ms, drift);
    assert.equal(route.resumeAt(pixel, ms), ms);
  }

  let legacy = 256_000;
  let resumed = legacy;
  for (let i = 1; i <= 31; i += 1) {
    const pause = resumed + 1000;
    legacy = route.timeAt(pixelAt(legacy + 1000));
    resumed = route.resumeAt(pixelAt(pause), pause);
    assert.equal(legacy, 260_000);
    assert.equal(resumed, 256_000 + i * 1000);
  }
  assert.equal(resumed - legacy, 27_000);
});

test('reading resume: both half-pixel ties retain time on a single-pixel action', () => {
  const {route} = mixedReadingRoute();
  // y=256 holds from 130 to 155 s, then travels one pixel in 40 s.
  assert.equal(route.timeAt(Math.round(route.at(174_000).y)) - 174_000, -44_000);
  assert.equal(route.at(175_000).y, 256.5);
  assert.equal(route.timeAt(Math.round(256.5)) - 175_000, 20_000);
  for (const y of [256, 257]) {
    assert.equal(route.resumeAt(y, 175_000), 175_000);
    assert.equal(route.resumeAt(y, 175_000, 0.499), route.timeAt(y));
  }
  assert.equal(route.resumeAt(256, 174_000), 174_000);
  assert.equal(route.resumeAt(257, 174_000), 195_000);
  assert.equal(route.resumeAt(257, 174_000, 1), 174_000);
});

test('reading resume: manual seeks across actions use first arrival and do not change later calls', () => {
  const {route} = mixedReadingRoute();
  const {resumeAt, timeAt, at, durationMs} = route;
  const flowY = at(90_000.5).y;
  const smoothY = at(228_123.25).y;
  const paused = 140_000.75;
  assert.equal(resumeAt(256, paused, 0), paused);
  assert.equal(resumeAt(smoothY, paused), timeAt(smoothY));
  assert.equal(resumeAt(flowY, 228_123.25), timeAt(flowY));
  assert.equal(resumeAt(256, 90_000.5), 130_000);
  assert.equal(resumeAt(256, paused, 0), paused);
  assert.equal(timeAt(256), 130_000);

  const last = at(durationMs).y;
  assert.equal(resumeAt(0, -100), 0);
  assert.equal(resumeAt(last, durationMs + 100), durationMs);
  assert.equal(resumeAt(last + 1, durationMs), timeAt(last));
  assert.equal(resumeAt(Math.round(last), durationMs, 0.2), timeAt(Math.round(last)));
});

test('reading resume: validate coordinates, previous time and tolerance even on a hold', () => {
  const {route} = mixedReadingRoute();
  for (const invalid of [NaN, Infinity, -Infinity, '0.5', null, false, {}]) {
    assert.throws(() => route.resumeAt(invalid, 1000), TypeError);
    assert.throws(() => route.resumeAt(0, invalid), TypeError);
    assert.throws(() => route.resumeAt(0, 1000, invalid), TypeError);
  }
  assert.throws(() => route.resumeAt(0, 1000, -0.01), RangeError);
  assert.equal(route.resumeAt(0.5, 1000, undefined), 1000);
});

test('reading: reject invalid stops, unrepresentable intervals and invalid seeks', () => {
  const first = {y: 10, holdMs: 0, travelMs: 100};
  const last = {y: 20, holdMs: 0, travelMs: 0};
  assert.throws(() => createReadingCut(null), TypeError);
  for (const invalid of [
    [], [first],
    [first, {...last, y: 10}],
    [first, {...last, y: 9}],
    [first, {...last, travelMs: 1}],
    [{...first, holdMs: -1}, last],
    [{...first, travelMs: 0}, last],
    [{...first, travelMs: -1}, last],
    [{...first, holdMs: 1e308, travelMs: 1e308}, last],
    [{...first, holdMs: 1e20, travelMs: 1}, last],
    [{...first, travelMs: 1e20}, {...last, holdMs: 1}]
  ]) {
    assert.throws(() => createReadingCut(invalid), RangeError);
  }
  for (const invalid of [
    null, [], undefined, {}, {...first, y: NaN},
    {...first, holdMs: '100'}, {...first, travelMs: Infinity}
  ]) {
    assert.throws(() => createReadingCut([invalid, last]), TypeError);
  }
  const cut = createReadingCut([first, last]);
  for (const value of [NaN, Infinity, -Infinity, '12', undefined, null]) {
    assert.throws(() => cut.at(value), TypeError);
    assert.throws(() => cut.timeAt(value), TypeError);
  }
});

