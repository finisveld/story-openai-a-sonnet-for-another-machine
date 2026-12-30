import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createReflection, reflectionDetail, safeReflectionOffset } from './reflection.mjs';

test('clamps progress and bounds the integer band count', () => {
  const sample = createReflection(48);
  assert.deepEqual(sample(-0.5), sample(0));
  assert.deepEqual(sample(1.5), sample(1));
  assert.deepEqual(sample(NaN), sample(0));
  assert.equal(createReflection(0)(0).bands.length, 12);
  assert.equal(createReflection(37.8)(0).bands.length, 37);
  assert.equal(createReflection(200)(0).bands.length, 160);
});

test('seeking backwards reproduces fresh, independent SVG frames', () => {
  const sample = createReflection(53);
  const stops = [0, 0.13, 0.4, 0.72, 1];
  const forward = stops.map(sample);
  for (let i = stops.length - 1; i >= 0; i--) {
    const expected = createReflection(53)(stops[i]);
    assert.deepEqual(forward[i], expected);
    assert.deepEqual(sample(stops[i]), expected);
  }
});

test('the full moon rises to the right without leaving the sky', () => {
  const sample = createReflection(12);
  const start = sample(0);
  assert.deepEqual(Object.keys(start).sort(), ['bands', 'cx', 'cy', 'r']);
  assert.deepEqual(Object.keys(start.bands[0]).sort(), ['height', 'opacity', 'width', 'x', 'y']);
  assert.ok(Math.abs(start.r - 64) <= 2);
  let previous = start;
  for (let i = 0; i <= 100; i++) {
    const frame = sample(i / 100);
    const { cx, cy, r } = frame;
    assert.equal(r, start.r);
    assert.ok(cx - r >= 0 && cx + r <= 800);
    assert.ok(cy - r >= 0 && cy + r <= 230);
    if (i > 0) {
      assert.ok(cx > previous.cx && cx - previous.cx < 4);
      assert.ok(cy < previous.cy && previous.cy - cy < 2);
    }
    previous = frame;
  }
  assert.ok(previous.cx - start.cx > start.r);
  assert.ok(start.cy - previous.cy > start.r / 2);
});

test('every supported count keeps entire thin rectangles inside the water', () => {
  for (let count = 12; count <= 160; count++) {
    const sample = createReflection(count);
    for (let step = 0; step <= 20; step++) {
      const { bands } = sample(step / 20);
      assert.equal(bands.length, count);
      for (const { x, y, width, height, opacity } of bands) {
        assert.ok(height > 0 && height <= 4 && width > height);
        assert.ok(x >= 0 && x + width <= 800);
        assert.ok(y >= 230 && y + height <= 480);
        assert.ok(opacity > 0 && opacity <= 1);
      }
    }
  }
});

// Compare both ends of each stripe with the ideal circle at its actual depth.
function meanEdgeError({ cx, cy, r, bands }) {
  const mirrorY = 2 * 230 - cy;
  let sum = 0;
  for (const { x, y, width, height } of bands) {
    const dy = y + height / 2 - mirrorY;
    const halfChord = Math.sqrt(Math.max(0, r ** 2 - dy ** 2));
    sum += Math.abs(x - (cx - halfChord)) + Math.abs(x + width - (cx + halfChord));
  }
  return sum / (2 * bands.length);
}

test('scattered fragments gradually resolve into the full mirrored disk', () => {
  for (const count of [12, 64, 160]) {
    const sample = createReflection(count);
    const end = sample(1);
    const early = meanEdgeError(sample(0));
    const middle = meanEdgeError(sample(0.5));
    const late = meanEdgeError(end);
    assert.ok(early > 20 && early > middle && middle > late && late < 5);
    const centers = end.bands.map(({ y, height }) => y + height / 2);
    const mirrorY = 2 * 230 - end.cy;
    assert.ok(Math.min(...centers) < mirrorY - 0.9 * end.r);
    assert.ok(Math.max(...centers) > mirrorY + 0.9 * end.r);
  }
});

test('length, thickness and brightness vary even after settling', () => {
  const sample = createReflection(64);
  for (const p of [0, 0.5, 1]) {
    const { bands } = sample(p);
    const range = (key) => {
      const values = bands.map((band) => band[key]);
      return Math.max(...values) - Math.min(...values);
    };
    assert.ok(range('width') > 40);
    assert.ok(range('height') > 0.3);
    assert.ok(range('opacity') > 0.2);
  }
});

test('64 bands retain the desktop shift and use all safe mobile travel', () => {
  const opening = createReflection(64)(0);
  const firstEdge = Math.min(...opening.bands.map(({ x }) => x));
  assert.ok(firstEdge < 224);
  assert.equal(safeReflectionOffset(64, 190), 190);
  const mobile = safeReflectionOffset(64, 224);
  assert.ok(mobile > 190 && mobile < 224);
  assert.equal(firstEdge - mobile, 4);
  assert.equal(safeReflectionOffset(64, 224, 0), firstEdge);
});

test('the halo limits travel when all glints sit farther right', () => {
  const { cx, r, bands } = createReflection(14)(0);
  const haloEdge = cx - 1.5 * r;
  assert.ok(bands.every(({ x }) => x > haloEdge));
  assert.equal(safeReflectionOffset(14, 224), haloEdge - 4);
  assert.equal(safeReflectionOffset(14, 224, 9.5), haloEdge - 9.5);
});

test('offsets use the sampler count limits and never request a rightward shift', () => {
  for (const [input, count] of [[0, 12], [64.9, 64], [200, 160]]) {
    assert.equal(safeReflectionOffset(input, 224), safeReflectionOffset(count, 224));
  }
  assert.equal(safeReflectionOffset(64, -1), 0);
  assert.equal(safeReflectionOffset(64, 224, 300), 0);
});

// Apply the same translation to the entire group and measure both viewBox edges.
function horizontalClearance({ cx, r, bands }, shift) {
  const center = cx - shift;
  let gap = Math.min(center, 800 - center) - 1.5 * r;
  for (const { x, width } of bands) {
    const left = x - shift;
    gap = Math.min(gap, left, 800 - (left + width));
  }
  return gap;
}

test('one fixed shift protects every count from start to finish and on rewind', () => {
  for (let count = 12; count <= 160; count++) {
    const sample = createReflection(count);
    const shift = safeReflectionOffset(count, 224);
    assert.equal(safeReflectionOffset(count, 190), 190);
    assert.ok(shift >= 190 && shift <= 224);
    const forward = [];
    for (let step = 0; step <= 100; step++) {
      const gap = horizontalClearance(sample(step / 100), shift);
      assert.ok(gap >= 4, `count=${count}, step=${step}, gap=${gap}`);
      forward.push(gap);
    }
    assert.equal(forward[0], 4);
    for (let step = 100; step >= 0; step--) {
      assert.equal(horizontalClearance(sample(step / 100), shift), forward[step]);
    }
  }
});

test('adaptive rows fit the shared translation and retain two device pixels of pitch', () => {
  // Expected active nodes at 1x, 2x and 3x, respectively.
  const layouts = [
    [288, [20, 44, 64]],
    [320, [24, 48, 64]],
    [390, [28, 60, 64]],
    [780, [60, 64, 64]],
  ];
  for (const [width, counts] of layouts) {
    for (let dpr = 1; dpr <= 3; dpr++) {
      const label = `${width}px at ${dpr}x`;
      const count = reflectionDetail(width, dpr);
      assert.equal(count, counts[dpr - 1], label);
      const sample = createReflection(count);
      const shift = safeReflectionOffset(count, width <= 720 ? 224 : 190);
      const scale = width * dpr / 800;
      for (let step = 0; step <= 20; step++) {
        const frame = sample(step / 20);
        assert.equal(frame.bands.length, count, label);
        assert.ok(horizontalClearance(frame, shift) >= 4, label);
        const centers = frame.bands.map(({ y, height }) => (y + height / 2) * scale);
        for (let i = 1; i < count; i++) {
          assert.ok(centers[i] - centers[i - 1] >= 2 - 1e-9, label);
        }
      }
    }
  }
});

test('detail depends on device width and grows in stable steps during resize', () => {
  for (const dpr of [0.75, 1, 1.25, 2, 3]) {
    let previous = 12;
    let lastChange = 0;
    for (let width = 1; width <= 1200; width++) {
      const count = reflectionDetail(width, dpr);
      assert.equal(count, reflectionDetail(width * dpr, 1));
      assert.ok(Number.isInteger(count) && count >= previous && count <= 64);
      if (count !== previous) {
        assert.equal(count - previous, 4);
        assert.ok(width - lastChange >= Math.floor(50 / dpr));
        lastChange = width;
      }
      previous = count;
    }
    assert.equal(previous, 64);
  }
});

test('detail handles invalid measurements and respects the node and sampler limits', () => {
  for (const value of [undefined, null, NaN, Infinity, -Infinity, -1, 0, 'bad']) {
    assert.equal(reflectionDetail(value, 2), 12);
    assert.equal(reflectionDetail(390, value), reflectionDetail(390, 1));
  }
  assert.equal(reflectionDetail(780, 3, NaN), 64);
  assert.equal(reflectionDetail(780, 3, Infinity), 64);
  assert.equal(reflectionDetail(780, 3, 0), 12);
  assert.equal(reflectionDetail(780, 3, 37.9), 37);
  assert.equal(reflectionDetail(780, 3, 512), 160);
});
