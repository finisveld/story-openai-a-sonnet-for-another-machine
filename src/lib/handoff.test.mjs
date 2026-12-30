import test from 'node:test';
import assert from 'node:assert/strict';
import { crossing, createHandoff, createChapterPassage } from './handoff.mjs';

const still = progress => ({ progress, running: false });

test('rounded browser landings skip the whole span in both directions', () => {
  const { sample } = createHandoff(800);
  const at = y => crossing(100.766, 388.234, y, 0.75);
  sample(at(0), 0);
  assert.deepEqual(sample(at(388), 16), still(1));
  assert.deepEqual(sample(at(101), 32), still(0));

  // Without an explicit tolerance, both landings are still in the interior.
  for (const y of [101, 388]) {
    const raw = (y - 100.766) / (388.234 - 100.766);
    assert.equal(crossing(100.766, 388.234, y), raw);
    assert.equal(crossing(100.766, 388.234, y, 0), raw);
  }
});

test('pixel tolerance includes the exact limits without rescaling the interior', () => {
  const at = y => crossing(100.25, 1100.75, y, 0.75);
  assert.equal(at(101), 0);
  assert.equal(at(1100), 1);
  for (const y of [101.001, 300, 1099.999]) {
    assert.equal(at(y), (y - 100.25) / 1000.5);
  }
});

test('overlapping tolerance bands choose the nearer anchor even in descending order', () => {
  assert.equal(crossing(21, 20, 20.625, 0.75), 0);
  assert.equal(crossing(21, 20, 20.375, 0.75), 1);
  assert.equal(crossing(21, 20, 20.5, 0.75), 1);
});

for (const from of [0, 1]) {
  test(`slow entry from ${from}, hands off, then retreat after completion`, () => {
    const handoff = createHandoff(701.5);
    const scroll = (pixelsIn, time) => {
      const y = from === 0 ? 1000 + pixelsIn : 1500 - pixelsIn;
      return handoff.sample(crossing(1000, 1500, y), time);
    };

    // Several small scroll events, including a bounce, in a 500px span.
    for (const [i, px] of [-12, 0, 3, 8, 6, 11, 16, 21, 26, 29].entries()) {
      assert.deepEqual(scroll(px, i * 123.4), still(from));
    }
    const start = 2000.25;
    assert.deepEqual(scroll(30, start), { progress: from, running: true });

    // Only the frame clock advances. No more scroll events are needed.
    let previous = from;
    for (const ms of [8.125, 31.7, 350.75, 667.9, 701.49]) {
      const { progress, running } = scroll(30, start + ms);
      assert.equal(running, true);
      assert.ok(progress > 0 && progress < 1);
      assert.ok(from === 0 ? progress > previous : progress < previous);
      if (ms === 350.75) assert.equal(progress, 0.5);
      previous = progress;
    }
    assert.deepEqual(scroll(30, start + 701.5), still(1 - from));
    assert.deepEqual(scroll(25, start + 1500), still(1 - from));
    assert.deepEqual(scroll(14, start + 1700), { progress: 1 - from, running: true });
    assert.deepEqual(scroll(14, start + 2500), still(from));
  });
}

test('jitter does not add up, but a slow reversal retraces the elapsed animation', () => {
  const { sample } = createHandoff(800);
  sample(0, 0);
  sample(0.1, 20);
  const quarter = sample(0.42, 220);
  let previous = quarter.progress;
  for (const [i, pos] of [0.408, 0.42, 0.405, 0.42, 0.41, 0.401, 0.395].entries()) {
    const { progress, running } = sample(pos, 240 + i * 20);
    assert.equal(running, true);
    assert.ok(progress > previous);
    previous = progress;
  }

  // The last event moved just 0.006, but the retreat from 0.42 is 0.031.
  assert.deepEqual(sample(0.389, 420), { progress: 0.5, running: true });
  assert.deepEqual(sample(0.4, 620), quarter);
  assert.deepEqual(sample(0.4, 820), still(0));
});

test('turning twice away from the midpoint preserves the playhead in both directions', () => {
  const { sample } = createHandoff(800);
  sample(1, 0);
  sample(0.8, 10);
  const outbound = sample(0.55, 210);
  assert.deepEqual(sample(0.61, 210), outbound);
  const returning = sample(0.61, 310);
  assert.ok(returning.progress > outbound.progress && returning.progress < 1);
  assert.deepEqual(sample(0.54, 310), returning);
  assert.deepEqual(sample(0.54, 410), outbound);
  assert.deepEqual(sample(0.54, 1010), still(0));
});

test('turns in a single frame consume no time and leave no phantom run', () => {
  const { sample } = createHandoff(400);
  sample(0, 0);
  assert.deepEqual(sample(0.2, 5.125), { progress: 0, running: true });
  assert.deepEqual(sample(0.1, 5.125), still(0));
  assert.deepEqual(sample(0.1, 501), still(0));
});

test('initial placement and snap select the nearest scene and reset motion and history', () => {
  const { sample } = createHandoff(400);
  assert.deepEqual(sample(0.29, 0), still(0));
  assert.deepEqual(sample(0.3, 40), still(0));
  sample(0.9, 100);
  assert.equal(sample(0.9, 300).progress, 0.5);
  assert.deepEqual(sample(0.59, 300, true), still(1));
  assert.deepEqual(sample(0.58, 900), still(1));
  assert.deepEqual(sample(0.49, 920, true), still(0));
  assert.deepEqual(sample(0.5, 940, true), still(1));
  assert.deepEqual(sample(0.5, 1500), still(1));
  assert.deepEqual(sample(0.4, 1600), { progress: 1, running: true });
});

test('reflow keeps the completed scene at 0.18; an explicit jump still snaps back', () => {
  const { sample, reflow } = createHandoff(800);
  sample(0, 0);
  sample(0.18, 10);
  assert.deepEqual(sample(0.18, 810), still(1));
  assert.deepEqual(reflow(0.18, 850), still(1));
  assert.deepEqual(reflow(0.11, 900), still(1));
  assert.deepEqual(sample(0.1, 920), still(1));
  assert.deepEqual(sample(0.18, 950, true), still(0));
  assert.deepEqual(sample(0.18, 1950), still(0));
});

test('reflow rebases travel while forward playback and a partial rewind keep their clock', () => {
  const { sample, reflow } = createHandoff(800);
  sample(0, 0);
  sample(0.56, 10.25);
  const quarter = sample(0.56, 210.25);
  assert.deepEqual(reflow(0.35, 210.25), quarter);
  assert.deepEqual(sample(0.31, 410.25), { progress: 0.5, running: true });
  assert.deepEqual(reflow(0.82, 610.25), quarter);
  assert.deepEqual(sample(0.84, 810.25), still(0));
  // 0.02 from the new baseline was jitter, 0.035 now starts forward again.
  assert.deepEqual(sample(0.855, 820.25), { progress: 0, running: true });
});

test('first reflow places directly and either rounded edge cancels playback', () => {
  const { sample, reflow } = createHandoff(800);
  assert.deepEqual(reflow(0.82, 0), still(1));
  assert.equal(sample(0.7, 10).running, true);
  assert.deepEqual(reflow(crossing(100.766, 388.234, 101, 0.75), 90), still(0));
  assert.equal(sample(0.2, 100).running, true);
  assert.deepEqual(reflow(crossing(100.766, 388.234, 388, 0.75), 200), still(1));
  assert.deepEqual(sample(0.99, 1000), still(1));
});

test('fast skips and hitting either edge during playback settle immediately', () => {
  const handoff = createHandoff(500);
  const scroll = (y, t) => handoff.sample(crossing(100, 200, y), t);
  assert.deepEqual(scroll(90, 0), still(0));
  assert.deepEqual(scroll(260, 1), still(1));
  assert.deepEqual(scroll(10, 2), still(0));
  assert.equal(scroll(120, 3).running, true);
  assert.deepEqual(scroll(200, 40), still(1));
  assert.equal(scroll(170, 50).running, true);
  assert.deepEqual(scroll(100, 100), still(0));
  assert.deepEqual(scroll(101, 1000), still(0));
});

test('instances have independent directions, clocks and snap state', () => {
  const a = createHandoff(375.5);
  const b = createHandoff(751);
  a.sample(0, 0);
  b.sample(1, 0);
  a.sample(0.2, 10.25);
  b.sample(0.8, 10.25);
  assert.deepEqual(a.sample(0.2, 198), { progress: 0.5, running: true });
  assert.deepEqual(a.sample(0.1, 210, true), still(0));
  assert.deepEqual(b.sample(0.8, 385.75), { progress: 0.5, running: true });
  assert.deepEqual(b.sample(0.8, 800), still(0));
  assert.deepEqual(a.sample(0.1, 800), still(0));
});

test('zero duration always snaps; invalid durations fail at construction', () => {
  const { sample } = createHandoff(0);
  assert.deepEqual(sample(0, 0), still(0));
  assert.deepEqual(sample(0.75, 10), still(1));
  for (const duration of [-1, NaN, Infinity]) {
    assert.throws(() => createHandoff(duration), RangeError);
  }
});

test('passage read self-plays, turns continuously and settles on fast crossings', () => {
  const pass = createChapterPassage(800);
  assert.deepEqual(pass(0, 0, 'read'), still(0));
  assert.deepEqual(pass(0.059, 5, 'read'), still(0));
  assert.deepEqual(pass(0.06, 10, 'read'), { progress: 0, running: true });
  assert.deepEqual(pass(0.06, 810, 'read'), still(1));
  assert.deepEqual(pass(1, 820, 'read'), still(1));
  pass(0.8, 830, 'read');
  const halfway = pass(0.8, 1230, 'read');
  assert.deepEqual(halfway, { progress: 0.5, running: true });
  assert.deepEqual(pass(0.84, 1230, 'read'), halfway);
  assert.ok(pass(0.84, 1330, 'read').progress > 0.5);
  assert.deepEqual(pass(0, 1340, 'read'), still(0));
  assert.deepEqual(pass(1, 1350, 'read'), still(1));
  assert.deepEqual(pass(0, 1360, 'read'), still(0));
});

test('first midpoint selects the next scene except in director, which holds half', () => {
  for (const mode of ['read', 'jump', 'reduced']) {
    assert.deepEqual(createChapterPassage(800)(0.5, 0, mode), still(1));
  }
  const pass = createChapterPassage(800);
  assert.deepEqual(pass(0.5, 0, 'director'), still(0.5));
  assert.deepEqual(pass(0.5, 900), { progress: 0.5, running: true });
  assert.deepEqual(pass(0.5, 1300), still(1));
});

for (const to of [0, 1]) {
  test(`director returns to read toward ${to}, not the nearer endpoint`, () => {
    const pass = createChapterPassage(800);
    // Reverse once, then hold a rendered quarter- or three-quarter-phase frame.
    const p = to === 1 ? 0.15625 : 0.84375;
    for (const [i, pos] of [0.5, 1 - to, p, p].entries()) {
      assert.deepEqual(pass(pos, i * 13.25, 'director'), still(pos));
    }
    const release = 4000.25;
    assert.deepEqual(pass(p, release, 'read'), { progress: p, running: true });
    const half = pass(p, release + 200, 'read');
    assert.ok(Math.abs(half.progress - 0.5) < 1e-12);
    assert.equal(half.running, true);
    assert.equal(pass(p, release + 599, 'read').running, true);
    assert.deepEqual(pass(p, release + 601, 'read'), still(to));
  });
}

test('leaving director at either edge restores the read entry threshold', () => {
  const pass = createChapterPassage(800);
  assert.deepEqual(pass(0, 0, 'director'), still(0));
  assert.deepEqual(pass(1, 10, 'director'), still(1));
  assert.deepEqual(pass(0.99, 20, 'read'), still(1));
  assert.deepEqual(pass(0.93, 30, 'read'), { progress: 1, running: true });
  assert.deepEqual(pass(0, 40, 'director'), still(0));
  assert.deepEqual(pass(0.01, 50, 'read'), still(0));
  assert.deepEqual(pass(0.07, 60, 'read'), { progress: 0, running: true });
});

test('stationary director takeover retains the read target and allows smooth rollback', () => {
  const pass = createChapterPassage(800);
  pass(0, 0);
  pass(0.18, 10);
  assert.equal(pass(0.18, 410).progress, 0.5);
  assert.deepEqual(pass(0.18, 420, 'director'), still(0.18));
  const release = { progress: 0.18, running: true };
  assert.deepEqual(pass(0.18, 2000, 'read'), release);
  assert.deepEqual(pass(0.18, 2000, 'read'), release);
  const forward = pass(0.17, 2100);
  assert.ok(forward.progress > 0.18 && forward.progress < 0.5);
  assert.deepEqual(pass(0.14, 2100), forward);
  assert.ok(Math.abs(pass(0.14, 2200).progress - 0.18) < 1e-12);
  assert.deepEqual(pass(0.14, 3000), still(0));
});

for (const mode of ['jump', 'reduced']) {
  test(`${mode} cancels both read playback and pending director handback`, () => {
    const pass = createChapterPassage(800);
    pass(0, 0);
    pass(0.2, 10);
    assert.equal(pass(0.2, 210).running, true);
    assert.deepEqual(pass(0.49, 220, mode), still(0));
    assert.deepEqual(pass(0.49, 1300, 'read'), still(0));
    assert.deepEqual(pass(0.87, 1400, 'director'), still(0.87));
    assert.deepEqual(pass(0.5, 1410, mode), still(1));
    assert.deepEqual(pass(0.5, 1420, 'read'), still(1));
    assert.deepEqual(pass(0.46, 1430, 'read'), { progress: 1, running: true });
  });
}

test('passage reflow preserves the read clock, completed scene and new baseline', () => {
  const pass = createChapterPassage(800);
  assert.deepEqual(pass.reflow(0.12, 0), still(0));
  pass(0.4, 10);
  assert.deepEqual(pass.reflow(0.18, 410), { progress: 0.5, running: true });
  assert.deepEqual(pass(0.17, 810), still(1));
  assert.deepEqual(pass.reflow(0.12, 850), still(1));
  assert.equal(pass(0.08, 900).running, true);
  assert.deepEqual(pass.reflow(0, 920), still(0));
});

test('director reflow changes the rendered position but is not a reversal', () => {
  const pass = createChapterPassage(800);
  pass(0.1, 0, 'director');
  pass(0.4, 10, 'director');
  assert.deepEqual(pass.reflow(0.21, 20), still(0.21));
  assert.deepEqual(pass(0.21, 30, 'read'), { progress: 0.21, running: true });
  assert.deepEqual(pass.reflow(0.15, 900), still(1));
});

test('passages isolate modes and retain duration validation and zero-time reads', () => {
  const a = createChapterPassage(400);
  const b = createChapterPassage(0);
  a(0, 0);
  a(0.1, 10);
  assert.deepEqual(b(0.7, 0, 'director'), still(0.7));
  assert.deepEqual(b(0.7, 20, 'read'), still(1));
  assert.deepEqual(a(0.1, 210), { progress: 0.5, running: true });
  assert.throws(() => createChapterPassage(-1), RangeError);
});
