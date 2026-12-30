import assert from 'node:assert/strict';
import { test } from 'node:test';
import { budgetFrames, checkFrames, mapSamples } from './seek-proof.mjs';

function framesFor(picks, reason) {
  return picks.filter(pick => pick.reason.split('+').includes(reason)).map(pick => pick.frame);
}

test('picks absolute boundaries, middle, longest hold and longest moving gap', () => {
  const sections = [{ id: 'shot', start: 10, end: 30 }];
  const holds = [{ start: 1200, end: 1800 }, { start: 2000, end: 2300 }];
  assert.deepEqual(checkFrames(sections, holds, 10), [
    { id: 'shot', frame: 10, reason: 'start' },
    { id: 'shot', frame: 15, reason: 'hold' },
    { id: 'shot', frame: 20, reason: 'middle' },
    { id: 'shot', frame: 26, reason: 'motion' },
    { id: 'shot', frame: 29, reason: 'end' },
  ]);
});

test('empty inputs and short sections produce no out-of-range or duplicate frames', () => {
  assert.deepEqual(checkFrames([], [], 24), []);
  assert.deepEqual(checkFrames([], [{ start: -1, end: 100 }], 24), []);
  assert.deepEqual(checkFrames([{ id: 0, start: 4, end: 4 }], [], 24), []);
  const sections = [
    { id: 3, start: 7, end: 10 },
    { id: 2, start: 5, end: 7 },
    { id: 1, start: 4, end: 5 },
  ];
  assert.deepEqual(checkFrames(sections, [], 24), [
    { id: 1, frame: 4, reason: 'start+middle+end+motion' },
    { id: 2, frame: 5, reason: 'start' },
    { id: 2, frame: 6, reason: 'middle+end+motion' },
    { id: 3, frame: 7, reason: 'start' },
    { id: 3, frame: 8, reason: 'middle+motion' },
    { id: 3, frame: 9, reason: 'end' },
  ]);
});

test('a hold spanning two cuts competes locally, independent of other sections', () => {
  const freeze = ranges => Object.freeze(ranges.map(range => Object.freeze(range)));
  const sections = freeze([
    { id: 'c', start: 18, end: 30 },
    { id: 'a', start: 0, end: 10 },
    { id: 'b', start: 10, end: 18 },
  ]);
  const holds = freeze([
    { start: 200, end: 700 },
    { start: 800, end: 2200 },
    { start: 2400, end: 2700 },
  ]);
  const picks = checkFrames(sections, holds, 10);
  assert.deepEqual(framesFor(picks, 'hold'), [4, 14, 20]);
  assert.deepEqual(framesFor(picks, 'motion'), [1, 28]);
  assert.deepEqual(checkFrames(sections, holds, 10), picks);
  assert.deepEqual(checkFrames([...sections].reverse(), holds, 10), picks);
  for (const section of sections) {
    const local = picks.filter(pick => pick.id === section.id);
    const clipped = holds.map(({ start, end }) => ({
      start: Math.max(start, section.start * 100),
      end: Math.min(end, section.end * 100),
    })).filter(range => range.start < range.end);
    assert.deepEqual(checkFrames([section], holds, 10), local);
    assert.deepEqual(checkFrames([section], clipped, 10), local);
  }
});

test('a moving gap between clipped holds follows a shift of the absolute timeline', () => {
  for (const start of [0, 2 ** 32]) {
    const sections = [{ id: 'shift', start, end: start + 20 }];
    const holds = [
      { start: (start - 1) * 100, end: (start + 5) * 100 },
      { start: (start + 12) * 100, end: (start + 22) * 100 },
    ];
    const picks = checkFrames(sections, holds, 10);
    assert.deepEqual(framesFor(picks, 'motion'), [start + 8]);
    assert.deepEqual(framesFor(picks, 'hold'), [start + 16]);
  }
});

test('touching holds stay separate; equal lengths favor the earliest run', () => {
  const sections = [{ id: 'ties', start: 0, end: 12 }];
  const holds = [{ start: 300, end: 600 }, { start: 600, end: 900 }];
  const picks = checkFrames(sections, holds, 10);
  assert.deepEqual(framesFor(picks, 'hold'), [4]);
  assert.deepEqual(framesFor(picks, 'motion'), [1]);
});

test('rank by sampled frames, ignoring empty, sub-frame and outside holds', () => {
  const sections = [{ id: 'local', start: 0, end: 10 }];
  const noise = [
    { start: -200, end: 0 },
    { start: 101, end: 199 },
    { start: 500, end: 500 },
    { start: 1000, end: 1200 },
  ];
  assert.deepEqual(checkFrames(sections, noise, 10), checkFrames(sections, [], 10));
  // Only 101 ms but two samples (1, 2), versus 198 ms with just sample 4.
  const holds = [{ start: 99.5, end: 200.5 }, { start: 301, end: 499 }];
  assert.deepEqual(framesFor(checkFrames(sections, holds, 10), 'hold'), [2]);
});

test('half-open cuts match direct timestamp comparisons, including floating-point ties', () => {
  const sections = Array.from({ length: 12 }, (_, i) => ({ id: i, start: i, end: i + 1 }));
  for (const fps of [30, 30000 / 1001]) {
    const time = frame => (frame * 1000) / fps;
    const holds = [
      { start: time(1), end: time(2) },
      { start: time(3) + 1e-10, end: time(5) + 1e-10 },
      { start: time(6) - 1e-10, end: time(8) - 1e-10 },
      { start: time(9), end: time(11) },
    ];
    const expected = sections.map(({ id, start: frame }) => {
      const ms = time(frame);
      const held = holds.some(({ start, end }) => start <= ms && ms < end);
      return { id, frame, reason: `start+middle+end+${held ? 'hold' : 'motion'}` };
    });
    assert.deepEqual(checkFrames(sections, holds, fps), expected);
  }
});

test('three hours at 60 fps and a much larger sparse timeline both need only five picks', () => {
  for (const scale of [1, 1_000_000]) {
    const minute = 60 * 60 * scale;
    const end = 180 * minute;
    const holds = [{ start: 30 * 60000 * scale, end: 90 * 60000 * scale }];
    const picks = checkFrames([{ id: 'film', start: 0, end }], holds, 60);
    assert.deepEqual(picks.map(pick => pick.frame), [0, 60 * minute, 90 * minute, 135 * minute, end - 1]);
  }
});

test('rejects invalid rates, unsafe bounds, ambiguous sections and malformed holds', () => {
  assert.throws(() => checkFrames(null, [], 30), TypeError);
  assert.throws(() => checkFrames([], null, 30), TypeError);
  for (const fps of [0, -1, NaN, Infinity]) {
    assert.throws(() => checkFrames([], [], fps), RangeError);
  }
  for (const [start, end] of [[-1, 1], [1.5, 4], [4, 2], [0, 2 ** 53]]) {
    assert.throws(() => checkFrames([{ id: 1, start, end }], [], 30), RangeError);
  }
  const overlap = [{ id: 1, start: 3, end: 6 }, { id: 2, start: 2, end: 4 }];
  assert.throws(() => checkFrames(overlap, [], 30), RangeError);
  for (const holds of [
    [{ start: 2, end: 1 }],
    [{ start: 1, end: Infinity }],
    [{ start: 0, end: 20 }, { start: 15, end: 30 }],
    [{ start: 15, end: 30 }, { start: 0, end: 10 }],
  ]) {
    assert.throws(() => checkFrames([], holds, 30), RangeError);
  }
});

test('budget: cover film edges, hold, motion and finally the remaining middle', () => {
  const samples = checkFrames([{ id: 'shot', start: 10, end: 30 }], [
    { start: 1200, end: 1800 }, { start: 2000, end: 2300 },
  ], 10);
  const frames = max => budgetFrames(samples, max).map(sample => sample.frame);
  assert.deepEqual(frames(1), [10]);
  assert.deepEqual(frames(2), [10, 29]);
  assert.deepEqual(frames(3), [10, 15, 29]);
  assert.deepEqual(frames(4), [10, 15, 26, 29]);
  assert.deepEqual(frames(5), [10, 15, 20, 26, 29]);
  assert.deepEqual(budgetFrames(samples, 100), samples);
});

test('budget: leave the only free motion section available even at the minimum', () => {
  const sections = Array.from({ length: 4 }, (_, id) => ({ id, start: 10 * id, end: 10 * id + 10 }));
  const samples = checkFrames(sections, [
    { start: 1100, end: 1400 }, { start: 2000, end: 3000 },
  ], 10);
  const picks = budgetFrames(samples, 4);
  assert.deepEqual(picks.map(pick => pick.frame), [0, 17, 25, 39]);
  assert.deepEqual(framesFor(picks, 'motion'), [17]);
  assert.deepEqual(framesFor(picks, 'hold'), [25]);
});

test('budget: share extra activity picks when both sections already have an edge', () => {
  const samples = checkFrames([
    { id: 'a', start: 0, end: 10 }, { id: 'b', start: 10, end: 20 },
  ], [{ start: 100, end: 400 }, { start: 1000, end: 2000 }], 10);
  assert.deepEqual(budgetFrames(samples, 3).map(pick => pick.frame), [0, 7, 19]);
  assert.deepEqual(budgetFrames(samples, 4).map(pick => pick.frame), [0, 7, 15, 19]);
});

test('budget: one- and two-frame sections retain combined reasons and separate slots', () => {
  const samples = checkFrames([
    { id: 'x', start: 0, end: 1 },
    { id: 'x', start: 1, end: 3 },
    { id: 'empty', start: 3, end: 3 },
    { id: 'last', start: 3, end: 4 },
  ], [{ start: 0, end: 100 }, { start: 300, end: 400 }], 10);
  assert.throws(() => budgetFrames(samples, 2), RangeError);
  assert.deepEqual(budgetFrames(samples, 3), [
    { id: 'x', frame: 0, reason: 'start+middle+end+hold' },
    { id: 'x', frame: 2, reason: 'middle+end+motion' },
    { id: 'last', frame: 3, reason: 'start+middle+end+hold' },
  ]);
  assert.deepEqual(budgetFrames(samples, 4), samples);
});

test('budget: spread extras across 100 sections of a three-hour film without mutation', () => {
  const sections = Array.from({ length: 100 }, (_, id) => ({
    id, start: id * 108 * 60, end: (id + 1) * 108 * 60,
  }));
  const holds = sections.map(({ id }) => ({
    start: (108 * id + 18) * 1000, end: (108 * id + 42) * 1000,
  }));
  const samples = Object.freeze(checkFrames(sections, holds, 60).map(sample => Object.freeze(sample)));
  assert.equal(samples.length, 500);
  assert.throws(() => budgetFrames(samples, 99), { name: 'RangeError', message: /99.*section count.*100/ });

  for (const max of [100, 120, 200, 202, 300, 400, 450, 500, 600]) {
    const picks = budgetFrames(samples, max);
    const selected = new Set(picks);
    assert.equal(picks.length, Math.min(max, samples.length));
    assert.deepEqual(picks, samples.filter(sample => selected.has(sample)));
    assert.deepEqual(budgetFrames(samples, max), picks);
    assert.deepEqual(budgetFrames([...samples].reverse(), max), picks);
    assert.equal(picks[0], samples[0]);
    assert.equal(picks.at(-1), samples.at(-1));
    assert.ok(framesFor(picks, 'hold').length > 0);
    assert.ok(framesFor(picks, 'motion').length > 0);

    const counts = Array(100).fill(0);
    for (const { id } of picks) counts[id]++;
    assert.ok(Math.min(...counts) >= 1);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);
    if (max === 120) {
      const extraIds = sections.filter(({ id }) => counts[id] === 2).map(({ id }) => id);
      assert.deepEqual(extraIds, Array.from({ length: 20 }, (_, i) => 5 * i + 2));
    }
    if (max >= 202) {
      assert.equal(framesFor(picks, 'start').length, 100);
      assert.equal(framesFor(picks, 'end').length, 100);
    }
    if (max >= 400) {
      assert.equal(framesFor(picks, 'hold').length, 100);
      assert.equal(framesFor(picks, 'motion').length, 100);
    }
  }
});

test('budget: accept an empty zero budget and reject invalid or insufficient limits', () => {
  assert.deepEqual(budgetFrames([], 0), []);
  assert.throws(() => budgetFrames(null, 1), TypeError);
  for (const max of [-1, 0.5, NaN, Infinity, 2 ** 53, '1']) {
    assert.throws(() => budgetFrames([], max), RangeError);
  }
  const samples = checkFrames([{ id: 0, start: 7, end: 8 }], [], 30);
  assert.throws(() => budgetFrames(samples, 0), RangeError);
});

test('map: the cut moves the sample at insertAt but not its predecessor', () => {
  const samples = Object.freeze([
    Object.freeze({ id: 'a', frame: 7, reason: 'end' }),
    Object.freeze({ id: 'b', frame: 8, reason: 'start' }),
    Object.freeze({ id: 'b', frame: 9, reason: 'middle+end+motion' }),
  ]);
  const { mapped, inserted } = mapSamples(samples, 8, 3);
  assert.deepEqual(mapped, [
    { id: 'a', frame: 7, sourceFrame: 7, reason: 'end' },
    { id: 'b', frame: 11, sourceFrame: 8, reason: 'start' },
    { id: 'b', frame: 12, sourceFrame: 9, reason: 'middle+end+motion' },
  ]);
  assert.deepEqual(inserted, [
    { frame: 8, sourceFrame: null, reason: 'insert-start' },
    { frame: 10, sourceFrame: null, reason: 'insert-end' },
  ]);
});

test('map: zero length keeps source coordinates; a one-frame insert is reviewed once', () => {
  const sample = { id: 0, frame: 0, reason: 'start' };
  assert.deepEqual(mapSamples([sample], 0, 0), {
    mapped: [{ ...sample, sourceFrame: 0 }], inserted: [],
  });
  assert.deepEqual(mapSamples([sample], 0, 1), {
    mapped: [{ ...sample, frame: 1, sourceFrame: 0 }],
    inserted: [{ frame: 0, sourceFrame: null, reason: 'insert-start+insert-end' }],
  });
  assert.deepEqual(mapSamples([], 0, 0), { mapped: [], inserted: [] });
});

test('map: appending at the exclusive end shifts nothing, even with no web samples', () => {
  const samples = checkFrames([{ id: 'last', start: 10, end: 15 }], [], 24);
  const { mapped, inserted } = mapSamples(samples, 15, 2);
  assert.deepEqual(mapped, samples.map(sample => ({ ...sample, sourceFrame: sample.frame })));
  assert.deepEqual(inserted.map(pick => pick.frame), [15, 16]);
  assert.deepEqual(mapSamples([], 15, 2), { mapped: [], inserted });
});

test('map: reject unsafe coordinates, insertion end overflow and shifted frame overflow', () => {
  assert.throws(() => mapSamples(null, 0, 0), TypeError);
  for (const bad of [-1, 0.5, NaN, Infinity, 2 ** 53, '1']) {
    assert.throws(() => mapSamples([], bad, 0), RangeError);
    assert.throws(() => mapSamples([], 0, bad), RangeError);
    assert.throws(() => mapSamples([{ frame: bad }], 0, 0), RangeError);
  }
  const max = Number.MAX_SAFE_INTEGER;
  assert.throws(() => mapSamples([], max, 1), /Insertion end/);
  assert.throws(() => mapSamples([{ frame: max - 1 }], 0, 2), /Mapped frame/);
  const { mapped, inserted } = mapSamples([{ frame: 0 }], 0, max);
  assert.equal(mapped[0].frame, max);
  assert.deepEqual(inserted.map(pick => pick.frame), [0, max - 1]);
});

test('check → budget → map: compare a 48-frame intro cut with the original web timeline', () => {
  // Synthetic 21-section film with 95 holds, ten seconds per section.
  const fps = 24;
  const sections = Array.from({ length: 21 }, (_, id) => ({
    id, start: id * 10 * fps, end: (id + 1) * 10 * fps,
  }));
  const holds = Array.from({ length: 95 }, (_, i) => ({
    start: i * 2000 + 500, end: i * 2000 + 1500,
  }));
  const samples = budgetFrames(checkFrames(sections, holds, fps), 27);
  const { mapped, inserted } = mapSamples(samples, 0, 48);
  assert.equal(mapped.length, 27);
  assert.equal(new Set(mapped.map(pick => pick.id)).size, 21);
  assert.deepEqual(new Set(mapped.flatMap(pick => pick.reason.split('+'))),
    new Set(['start', 'middle', 'end', 'hold', 'motion']));
  assert.deepEqual(inserted.map(pick => pick.frame), [0, 47]);
  assert.deepEqual(mapped, samples.map(sample => ({
    ...sample, frame: sample.frame + 48, sourceFrame: sample.frame,
  })));

  // Web time comes from sourceFrame, not film frame. Zero is a real web frame.
  const webTimes = [...inserted, ...mapped]
    .filter(pick => pick.sourceFrame !== null)
    .map(pick => (pick.sourceFrame * 1000) / fps);
  assert.equal(mapped[0].frame, 48);
  assert.equal(webTimes[0], 0);
  assert.deepEqual(webTimes, samples.map(pick => (pick.frame * 1000) / fps));
});
