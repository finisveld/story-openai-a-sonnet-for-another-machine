import assert from 'node:assert/strict';
import test from 'node:test';
import { createReturn } from './sonnet-return.mjs';

const settled = { opacity: 1, x: 0, y: 0, turn: 0 };
const moving = ({ opacity }) => opacity > 0 && opacity < 1;

test('count defaults to fourteen, truncates fractions and stays within 0..28', () => {
  assert.equal(createReturn()(0).lines.length, 14);
  assert.equal(createReturn(3.9)(0).lines.length, 3);
  assert.equal(createReturn(1000)(0).lines.length, 28);
  for (const count of [0, -1, NaN]) {
    assert.deepEqual(createReturn(count)(1), { lines: [], active: -1, margin: 0 });
  }

  const single = createReturn(1)(0.5);
  assert.equal(single.active, 0);
  assert.ok(Math.abs(single.margin - 0.5) < 1e-12);
});

test('opening and closing holds extend beyond the progress range', () => {
  const sample = createReturn(14);
  const opening = sample(0);
  assert.equal(opening.active, -1);
  assert.equal(opening.margin, 0);
  assert.ok(opening.lines.every(line => line.opacity === 0));
  assert.ok(opening.lines.some(line => line.x < 0));
  assert.ok(opening.lines.some(line => line.x > 0));
  for (const p of [NaN, -Infinity, -1, 0.03, 0.06]) {
    assert.deepEqual(sample(p), opening);
  }

  for (const p of [0.94, 0.97, 1, 2, Infinity]) {
    assert.deepEqual(sample(p), { lines: Array(14).fill(settled), active: -1, margin: 1 });
  }
});

test('fourteen lines: staggered body, quiet beat, then the handwritten note', () => {
  const sample = createReturn(14);
  const body = sample(0.4);
  assert.equal(body.active, 6);
  assert.ok(Math.abs(body.lines[6].opacity - 0.5) < 1e-12);
  assert.ok(moving(body.lines[5]) && moving(body.lines[7]));
  assert.equal(body.margin, 0);

  const pause = sample(0.76);
  assert.deepEqual(pause.lines.slice(0, 13), Array(13).fill(settled));
  assert.deepEqual(pause.lines[13], sample(0).lines[13]);
  assert.equal(pause.active, -1);
  assert.equal(pause.margin, 0);

  const note = sample(0.86);
  assert.equal(note.active, 13);
  assert.ok(Math.abs(note.margin - 0.5) < 1e-12);
  assert.equal(note.lines[13].opacity, note.margin);
});

test('every line fades and settles in reading order within the motion limits', () => {
  const limits = { x: 60, y: 25, turn: 3 };
  for (const count of [1, 2, 14, 28]) {
    const sample = createReturn(count);
    let previous = sample(0).lines;
    let lastActive = -1;
    for (let frame = 0; frame <= 400; frame++) {
      const { lines, active, margin } = sample(frame / 400);
      assert.equal(lines.length, count);
      assert.equal(margin, lines[count - 1].opacity);
      assert.equal(active === -1, !lines.some(moving));
      if (active !== -1) {
        assert.ok(moving(lines[active]));
        assert.ok(active === lastActive || active === lastActive + 1);
        lastActive = active;
      }

      lines.forEach((line, i) => {
        assert.ok(line.opacity >= previous[i].opacity && line.opacity <= 1);
        if (i > 0) assert.ok(line.opacity <= lines[i - 1].opacity);
        if (margin > 0 && i < count - 1) assert.equal(line.opacity, 1);
        if (line.opacity === 1) assert.deepEqual(line, settled);
        for (const key of Object.keys(limits)) {
          assert.ok(Math.abs(line[key]) <= limits[key]);
          assert.ok(Math.abs(line[key]) <= Math.abs(previous[i][key]));
        }
      });
      previous = lines;
    }
    assert.equal(lastActive, count - 1);
  }
});

test('reverse playback and arbitrary seeks reproduce independent frames', () => {
  const sample = createReturn(14);
  const times = [0, 0.13, 0.41, 0.72, 0.8, 0.91, 1];
  const forward = times.map(sample);
  for (let i = times.length - 1; i >= 0; i--) {
    assert.deepEqual(sample(times[i]), forward[i]);
  }
  sample(0.41).lines[6].x = 999;
  assert.deepEqual(sample(0.41), forward[2]);
  assert.deepEqual(createReturn(14)(0.41), forward[2]);
});

function assertFittedFrame(frame, original, scale) {
  if (scale === 1) return assert.deepEqual(frame, original);
  assert.equal(frame.active, original.active);
  assert.equal(frame.margin, original.margin);
  assert.equal(frame.lines.length, original.lines.length);
  frame.lines.forEach((line, i) => {
    const base = original.lines[i];
    assert.equal(line.opacity, base.opacity);
    assert.equal(line.y, base.y);
    if (base.opacity === 1) assert.deepEqual(line, settled);
    for (const key of ['x', 'turn']) {
      // Scaling the initial value can round differently than scaling a sampled frame.
      assert.ok(Math.abs(line[key] - base[key] * scale) < 1e-12, `line ${i}: ${key}`);
    }
  });
}

for (const width of [0, 288, 350, 680, 1024]) {
  test(`${width}px: fit 14 lines without retiming the body, pause or note on reverse`, () => {
    const original = createReturn(14);
    const sample = createReturn(14, { width });
    const empty = createReturn(0, { width });
    const scale = Math.min(width / 680, 1);
    // Include both edges of the pause and the faint note at 0.79.
    const forward = Array.from({ length: 101 }, (_, i) => sample(i / 100));
    for (let i = forward.length - 1; i >= 0; i--) {
      const p = i / 100;
      assert.deepEqual(sample(p), forward[i]);
      assertFittedFrame(forward[i], original(p), scale);
      assert.deepEqual(empty(p), { lines: [], active: -1, margin: 0 });
    }
  });
}

test('omitting width or passing a non-finite measurement preserves the original note', () => {
  const note = { opacity: 0, x: 26, y: 18, turn: -2.6 };
  for (const options of [undefined, {}, { width: NaN }, { width: Infinity }]) {
    assert.deepEqual(createReturn(14, options)(0.78).lines[13], note);
  }
});
