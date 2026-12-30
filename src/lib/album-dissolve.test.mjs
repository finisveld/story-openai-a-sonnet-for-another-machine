import assert from 'node:assert/strict';
import { test } from 'node:test';
import { albumStops, albumSwipe, createAlbum } from './album-dissolve.mjs';

function still(count, selected) {
  return Array.from({ length: count }, (_, i) => ({
    opacity: i === selected ? 1 : 0,
    scale: 1,
    x: 0,
    y: 0,
    active: i === selected,
  }));
}

test('empty and single-photo albums need no transition', () => {
  const empty = createAlbum(0);
  const single = createAlbum(1);
  for (const p of [0, 0.3, 0.5, 1]) {
    assert.deepEqual(empty(p), []);
    assert.deepEqual(single(p), still(1, 0));
  }
  assert.throws(() => createAlbum(-1), RangeError);
  assert.throws(() => createAlbum(1.5), RangeError);
});

test('out-of-range progress clamps and NaN falls back to the first shot', () => {
  const sample = createAlbum(4);
  for (const p of [-Infinity, -0.1, NaN]) assert.deepEqual(sample(p), still(4, 0));
  for (const p of [1.1, Infinity]) assert.deepEqual(sample(p), still(4, 3));
});

test('every exact stop selects only its own photograph at rest', () => {
  for (const count of [2, 4, 50]) {
    const sample = createAlbum(count);
    for (let i = 0; i < count; i++) {
      assert.deepEqual(sample(i / (count - 1)), still(count, i));
      assert.deepEqual(sample(1 - i / (count - 1)), still(count, count - 1 - i));
    }
  }
});

test('the middle pair contributes equally at half progress', () => {
  const sample = createAlbum(4);
  const layers = sample(0.5);
  assert.deepEqual(layers.map(layer => layer.opacity), [0, 1, 0.5, 0]);
  assert.deepEqual(layers.map(layer => layer.active), [false, false, true, false]);
  assert.ok(layers[1].scale > 1);
  for (const key of ['scale', 'x', 'y']) {
    assert.equal(layers[1][key], layers[2][key]);
  }
});

test('DOM compositing never exposes the background or skips a neighboring shot', () => {
  const sample = createAlbum(4);
  let previous = 0;
  for (let step = 0; step <= 3000; step++) {
    const p = step / 3000;
    let coverage = 0;
    let shade = 0;
    // Composite solid test colors numbered by their DOM index, back to front.
    sample(p).forEach(({ opacity, active }, i) => {
      assert.ok(opacity >= 0 && opacity <= 1);
      assert.equal(active, i === Math.round(3 * p));
      if (Math.abs(i - 3 * p) >= 1) assert.equal(opacity, 0);
      coverage = opacity + (1 - opacity) * coverage;
      shade = i * opacity + (1 - opacity) * shade;
    });
    assert.ok(Math.abs(coverage - 1) < 1e-12, `background visible at ${p}`);
    assert.ok(shade >= previous - 1e-12 && shade - previous < 0.01, `jump at ${p}`);
    previous = shade;
  }
});

test('an opaque layer covers the stage and the dominant DOM contribution is active', () => {
  for (const count of [2, 3, 4, 5, 7]) {
    const sample = createAlbum(count);
    const steps = 64 * (count - 1);
    for (let step = 0; step <= steps; step++) {
      const layers = sample(step / steps);
      const where = `count=${count}, p=${step}/${steps}`;
      assert.ok(layers.some(layer => layer.opacity === 1), where);

      // Paint each photo white in turn, with all the others black.
      const shares = layers.map((_, white) => layers.reduce((pixel, { opacity }, i) =>
        pixel * (1 - opacity) + (i === white ? opacity : 0), 0));
      // The later DOM sibling wins a tie.
      const dominant = shares.lastIndexOf(Math.max(...shares));
      assert.deepEqual(layers.map(layer => layer.active), layers.map((_, i) => i === dominant), where);
    }
  }
});

test('the pan stays inside the zoom margin even if translation is scaled', () => {
  const sample = createAlbum(4);
  for (let step = 0; step <= 600; step++) {
    for (const { scale, x, y } of sample(step / 600)) {
      assert.ok(scale >= 1 && scale <= 1.06);
      const margin = 50 * (scale - 1);
      assert.ok(Math.abs(x) * scale <= margin);
      assert.ok(Math.abs(y) * scale <= margin);
    }
  }
});

test('seeking backwards and mutating old frames do not change later samples', () => {
  const sample = createAlbum(4);
  const progress = [0, 0.14, 0.47, 0.82, 1];
  const forward = progress.map(sample);
  sample(0.47)[1].opacity = 0;
  assert.equal(forward[2][1].opacity, 1);
  assert.deepEqual(progress.reverse().map(sample), forward.reverse());
});

test('reduced motion shows the nearest still, choosing the next one on ties', () => {
  const sample = createAlbum(4, { reducedMotion: true });
  assert.deepEqual(sample(0.1), still(4, 0));
  assert.deepEqual(sample(0.49), still(4, 1));
  assert.deepEqual(sample(0.5), still(4, 2));
  assert.deepEqual(sample(0.9), still(4, 3));
});

test('the long take hits the same framing in forward and reverse order', () => {
  const sample = createAlbum(4, { continuous: true });
  const shots = [
    // Progress, scale, horizontal percent, vertical percent.
    [0, 1, 0, 0],
    [1 / 3, 1.09375, -2.25, -3],
    [0.5, 1.125, -1.25, -4],
    [2 / 3, 1.09375, 1.5, -3],
    [1, 1, 0, 0],
  ];
  const forward = shots.map(([p]) => sample(p));
  for (let i = shots.length - 1; i >= 0; i--) {
    const [p, scale, x, y] = shots[i];
    const layers = sample(p);
    assert.deepEqual(layers, forward[i]);
    const camera = layers.find(layer => layer.active);
    assert.ok(Math.abs(camera.scale - scale) < 1e-12);
    assert.ok(Math.abs(camera.x - x) < 1e-12);
    assert.ok(Math.abs(camera.y - y) < 1e-12);
  }
});

test('camera velocity stays nonzero and continuous across both interior stops', () => {
  const sample = createAlbum(4, { continuous: true });
  const h = 1e-5;
  for (const p of [1 / 3, 2 / 3]) {
    const [before, at, after] = [p - h, p, p + h].map(q => sample(q).find(layer => layer.active));
    for (const key of ['scale', 'x', 'y']) {
      const left = (at[key] - before[key]) / h;
      const right = (after[key] - at[key]) / h;
      assert.ok(Math.abs(left) > 0.1, `${key} stalled at ${p}`);
      assert.ok(Math.abs(left - right) < 0.01, `${key} velocity jumped at ${p}`);
    }
  }
});

test('one bounded camera spans all layers and counts without changing the dissolve', () => {
  const sample = createAlbum(4, { continuous: true });
  const albums = [2, 3, 4, 7].map(count => ({
    original: createAlbum(count),
    moving: createAlbum(count, { continuous: true }),
  }));
  let previous = sample(0)[0];
  for (let step = 0; step <= 600; step++) {
    const p = step / 600;
    const camera = sample(p)[0];
    const { scale, x, y } = camera;
    assert.ok(scale >= 1 && scale <= 1.125);
    assert.ok(Math.max(Math.abs(x), Math.abs(y)) * scale <= 50 * (scale - 1));
    if (p <= 0.5) assert.ok(scale >= previous.scale && y <= previous.y);
    else assert.ok(scale <= previous.scale && y >= previous.y);
    previous = camera;
    for (const { original, moving } of albums) {
      const expected = original(p).map(layer => ({ ...layer, scale, x, y }));
      assert.deepEqual(moving(p), expected);
    }
  }
});

test('continuous clamps extreme progress and never moves still or single-photo albums', () => {
  const sample = createAlbum(4, { continuous: true });
  for (const p of [NaN, -Infinity, -Number.MAX_VALUE, 0]) {
    assert.deepEqual(sample(p), still(4, 0));
  }
  for (const p of [1, Number.MAX_VALUE, Infinity]) {
    assert.deepEqual(sample(p), still(4, 3));
  }
  const empty = createAlbum(0, { continuous: true });
  const single = createAlbum(1, { continuous: true });
  const reduced = createAlbum(4, { continuous: true, reducedMotion: true });
  const original = createAlbum(4, { reducedMotion: true });
  for (const p of [NaN, -Infinity, 0, 1 / 3, 0.49, 0.5, 2 / 3, 0.9, 1, Infinity]) {
    assert.deepEqual(empty(p), []);
    assert.deepEqual(single(p), still(1, 0));
    assert.deepEqual(reduced(p), original(p));
  }
});

test('albumStops handles empty, single, and stationary albums without inventing travel', () => {
  assert.deepEqual(albumStops(0, 10.5, 600.5), []);
  assert.deepEqual(albumStops(1, 10.5, 600.5), [11]);
  for (const travel of [-20, 0, 0.75]) {
    assert.deepEqual(albumStops(4, 10.25, travel), [10]);
  }
  assert.throws(() => albumStops(-1, 0, 10), RangeError);
  assert.throws(() => albumStops(1.5, 0, 10), RangeError);
  assert.throws(() => albumStops(4, NaN, 10), RangeError);
  assert.throws(() => albumStops(4, 0, Infinity), RangeError);
});

test('rounded scroll targets select and fully show each photo on fractional travel', () => {
  const start = 100.25;
  const travel = 600.5;
  for (const [count, expected] of [
    [3, [100, 401, 701]],
    [4, [100, 300, 501, 701]],
    [7, [100, 200, 300, 401, 501, 601, 701]],
  ]) {
    const stops = albumStops(count, start, travel);
    assert.deepEqual(stops, expected);
    const sample = createAlbum(count);
    stops.forEach((y, i) => {
      // Reconstruct the reader's progress from the integer scroll coordinate.
      const layers = sample((y - start) / travel);
      assert.deepEqual(layers.map(layer => layer.active), layers.map((_, j) => j === i));
      assert.equal(layers[i].opacity, 1);
      // Earlier layers may still be present, but none can show through.
      assert.ok(layers.slice(i + 1).every(layer => layer.opacity === 0));
    });
  }
});

test('short runs merge repeated pixels and still cover the stage at each target', () => {
  for (const [count, start, travel, targets, selected] of [
    [4, 10, 1, [10, 11], [0, 3]],
    [7, 20.25, 2.5, [20, 21, 22, 23], [0, 2, 4, 6]],
    // Distinct pixels alone do not guarantee distinct photos at a half-pixel tie.
    [4, 10.5, 3, [11, 12, 13, 14], [1, 2, 3, 3]],
  ]) {
    const stops = albumStops(count, start, travel);
    assert.deepEqual(stops, targets);
    const sample = createAlbum(count);
    const active = stops.map(y => {
      const layers = sample((y - start) / travel);
      assert.ok(layers.some(layer => layer.opacity === 1));
      return layers.findIndex(layer => layer.active);
    });
    assert.deepEqual(active, selected);
  }
});

test('albumSwipe accepts only radial tap jitter, not a short drag on a 320px stage', () => {
  for (const [dx, dy] of [[0, 0], [-3, 4], [8, 0], [0, -8]]) {
    assert.deepEqual(albumSwipe(4, 1, dx, dy, 320), { action: 'tap', index: 1 });
  }
  for (const [dx, dy] of [[8.01, 0], [6, -6], [0, -9], [-20, 1], [31.99, 0]]) {
    assert.deepEqual(albumSwipe(4, 1, dx, dy, 320), { action: 'scroll', index: 1 });
  }
});

test('albumSwipe leaves vertical and ambiguous diagonal drags to the page', () => {
  for (const [dx, dy] of [[0, 100], [-90, -120], [60, -60], [-48, 32.01]]) {
    assert.deepEqual(albumSwipe(4, 1, dx, dy, 320), { action: 'scroll', index: 1 });
  }
  assert.deepEqual(albumSwipe(4, 1, -48, -32, 320), { action: 'turn', index: 2 });
});

test('albumSwipe scales the horizontal threshold with a phone floor and a desktop cap', () => {
  for (const [width, threshold] of [[240, 32], [320, 32], [480, 48], [1440, 72]]) {
    assert.deepEqual(albumSwipe(4, 1, threshold - 0.01, 0, width), { action: 'scroll', index: 1 });
    assert.deepEqual(albumSwipe(4, 1, threshold, 0, width), { action: 'turn', index: 0 });
    assert.deepEqual(albumSwipe(4, 1, -threshold, 0, width), { action: 'turn', index: 2 });
  }
});

test('even a long swipe moves only one actual photo in either direction', () => {
  const stops = albumStops(7, 100.25, 600.5);
  const sample = createAlbum(7);
  for (const [dx, expected] of [[-1200, 4], [1200, 2]]) {
    const result = albumSwipe(7, 3, dx, 10, 320);
    assert.deepEqual(result, { action: 'turn', index: expected });
    const layers = sample((stops[result.index] - 100.25) / 600.5);
    assert.ok(layers[expected].active);
    assert.equal(layers[expected].opacity, 1);
  }
});

test('albumSwipe keeps outward swipes at the edges and cannot open an empty album', () => {
  assert.deepEqual(albumSwipe(4, 0, 32, 0, 320), { action: 'edge', index: 0 });
  assert.deepEqual(albumSwipe(4, 3, -32, 0, 320), { action: 'edge', index: 3 });
  assert.deepEqual(albumSwipe(4, 0, 20, 0, 320), { action: 'scroll', index: 0 });
  assert.deepEqual(albumSwipe(1, 0, 0, 0, 320), { action: 'tap', index: 0 });
  for (const dx of [-100, 100]) {
    assert.deepEqual(albumSwipe(1, 0, dx, 0, 320), { action: 'edge', index: 0 });
  }
  assert.deepEqual(albumSwipe(0, -1, 0, 0, 320), { action: 'scroll', index: -1 });
});

test('albumSwipe rejects invalid photo indices and measurements', () => {
  assert.throws(() => albumSwipe(-1, 0, 0, 0, 320), RangeError);
  for (const index of [-1, 0.5, 4]) {
    assert.throws(() => albumSwipe(4, index, 0, 0, 320), RangeError);
  }
  for (const width of [0, -1, NaN, Infinity]) {
    assert.throws(() => albumSwipe(4, 0, 0, 0, width), RangeError);
  }
  assert.throws(() => albumSwipe(4, 0, NaN, 0, 320), RangeError);
  assert.throws(() => albumSwipe(4, 0, 0, Infinity, 320), RangeError);
});
