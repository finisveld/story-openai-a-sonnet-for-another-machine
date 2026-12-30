import assert from 'node:assert/strict';
import test from 'node:test';
import { scanPicture, unplannedHolds } from './pixel-watch.mjs';

const span = (startMs, endMs) => ({ startMs, endMs });

// One pixel per frame for timing and cut tests.
function levels(...values) {
  return scanPicture(Uint8Array.from(values), { width: 1, height: 1 });
}

function pictures(count, gray) {
  const size = 96 * 54;
  return Uint8Array.from({ length: count * size }, (_, i) => gray(Math.floor(i / size), i % size));
}

test('empty, just short and entirely identical clips need no motion baseline', () => {
  assert.deepEqual(scanPicture(new Uint8Array()), { frames: 0, still: [], black: [], white: [] });
  assert.deepEqual(levels(90, 90, 90, 90, 90), { frames: 5, still: [], black: [], white: [] });
  assert.deepEqual(levels(90, 90, 90, 90, 90, 90), {
    frames: 6, still: [span(0, 3000)], black: [], white: []
  });
});

test('default-size textured hold survives tiny codec noise without changing input', () => {
  const bytes = pictures(8, (f, p) => 40 + p % 160 + (p + f) % 3 - 1);
  const before = bytes.slice();
  assert.deepEqual(scanPicture(bytes), {
    frames: 8, still: [span(0, 4000)], black: [], white: []
  });
  assert.deepEqual(bytes, before);
});

test('a cut separates touching holds; one flash leaves a gap and is not a blank run', () => {
  const a = Array(6).fill(90);
  const b = Array(7).fill(170);
  assert.deepEqual(levels(...a, ...b, 0, ...b), {
    frames: 21, still: [span(0, 3000), span(3000, 6500), span(7000, 10500)],
    black: [], white: []
  });
  assert.deepEqual(levels(90, 90, 90, 200, 90, 90, 90).still, []);
});

test('small steps accumulating into a ramp and jumps across the anchor are motion', () => {
  assert.deepEqual(levels(...Array.from({ length: 24 }, (_, i) => 80 + i)).still, []);
  // All samples lie within two levels of the first, but one step is four.
  assert.deepEqual(levels(100, 101, 102, 98, 99, 100).still, []);
});

test('a one-level-per-second fade does not become adjacent three-second holds', () => {
  const fade = Array.from({ length: 24 }, (_, i) => 80 + Math.floor(i / 2));
  assert.deepEqual(levels(...fade).still, []);
});

test('genuine holds on either side of a gradual change survive refinement', () => {
  const result = levels(...Array(6).fill(80), 82, 84, 86, ...Array(6).fill(88));
  assert.deepEqual(result.still, [span(0, 3000), span(4500, 7500)]);
});

test('a moving six-pixel detail keeps the same histogram but is not still', () => {
  const bytes = pictures(8, (f, p) => p < 6 * 96 && p % 96 === f ? 200 : 80);
  assert.deepEqual(scanPicture(bytes), { frames: 8, still: [], black: [], white: [] });
});

// Stamp the same small shape onto a static field at each sampled position.
// Even disjoint positions change at most twice the ink area. Check that
// neither a step nor a comparison to the first sample can trip global RMS.
function detailDrill(count, rows, contrast, position) {
  const ink = [];
  for (const [y, row] of rows.entries()) {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '#') ink.push(y * 96 + x);
    }
  }
  const size = 96 * 54;
  assert.ok(2 * ink.length * contrast ** 2 < size * 2.5 ** 2);
  const bytes = new Uint8Array(count * size).fill(100);
  for (let f = 0; f < count; f++) {
    const [x, y] = position(f);
    const origin = f * size + y * 96 + x;
    for (const offset of ink) bytes[origin + offset] += contrast;
  }
  return bytes;
}

test('local motion below the whole-frame RMS threshold is not a freeze', () => {
  const cases = [
    ['type', ['###.##.', '.#..#.#', '.#..##.'], 24, f => [30, 20 + f]],
    ['seal', ['.##.', '####', '####', '.##.'], 32, f => [40 + f, 26]],
    ['glint', ['##', '##'], 50, f => [25 + f, 18]],
    // Only the two distant endpoints change on each step. Against the
    // anchor, the entering and leaving strips grow to adjacent pairs.
    ['sliding stroke', ['########'], 32, f => [10 + f, 25]]
  ];
  for (const [name, rows, contrast, position] of cases) {
    const bytes = detailDrill(12, rows, contrast, position);
    assert.deepEqual(scanPicture(bytes).still, [], name);
  }
});

test('local brightening by one level per sample accumulates, not a sequence of holds', () => {
  const bytes = pictures(24, (f, p) => p === 2000 || p === 2001 ? 100 + f : 100);
  assert.deepEqual(scanPicture(bytes).still, []);
});

test('isolated speckles and tiny codec wobble do not split a true three-second hold', () => {
  const bytes = pictures(6, (f, p) => {
    const value = 80 + p % 32 + (p + f) % 3 - 1;
    // 95 and 96 are consecutive bytes but at opposite edges of the picture.
    return f % 2 && (p === 95 || p === 96 || p === 3120) ? value + 60 : value;
  });
  assert.deepEqual(scanPicture(bytes).still, [span(0, 3000)]);
});

test('feature cadence drill: a glint stops three seconds early and resumes three seconds late', () => {
  const count = Math.ceil(24129 / 15);
  const durationMs = (24129 * 1000) / 30;
  // Same image through the accidental lead-in, authored hold and overrun.
  const bytes = detailDrill(count, ['##', '##'], 50, f => {
    // Advance one pixel per sample, except for the pause at frames 794..813.
    const tick = Math.min(f, 794) + Math.max(0, f - 813);
    return [tick % 64, 22];
  });
  const result = scanPicture(bytes, { durationMs });
  assert.equal(result.frames, 1609);
  assert.deepEqual(result.still, [span(397000, 407000)]);
  assert.deepEqual(unplannedHolds(result.still, [span(400000, 404000)]), [
    span(397000, 400000), span(404000, 407000)
  ]);
  // Neither shorter flank qualifies; they must not be pooled across the plan.
  assert.deepEqual(unplannedHolds(result.still, [span(399999, 404001)]), []);
});

test('blank coverage allows 51 outliers of 5184, not 52, at both gray limits', () => {
  const bytes = pictures(6, (f, p) => {
    const outliers = f === 2 || f === 3 ? 52 : 51;
    if (p < outliers) return 128;
    return f < 3 ? 8 : 247;
  });
  assert.deepEqual(scanPicture(bytes), {
    frames: 6, still: [], black: [span(0, 1000)], white: [span(2000, 3000)]
  });
});

test('black and white switch directly, never join across gaps, and reject near misses', () => {
  assert.deepEqual(levels(0, 0, 255, 255, 9, 9, 246, 246, 255, 0, 0), {
    frames: 11, still: [], black: [span(0, 1000), span(4500, 5500)], white: [span(1000, 2000)]
  });
});

test('brightness changes can split holds without interrupting a blank', () => {
  assert.deepEqual(levels(0, 8, 0, 8, 0, 8), {
    frames: 6, still: [], black: [span(0, 3000)], white: []
  });
});

test('fractional rate, nonzero view offset and non-default size; long blank is also still', () => {
  // 2x3 pixels: one black frame, four mid-gray, five white at 1.5 fps.
  const bytes = new Uint8Array(62).subarray(1, -1);
  bytes.fill(80, 6, 30);
  bytes.fill(255, 30);
  const tail = span(5000 / 1.5, 10000 / 1.5);
  assert.deepEqual(scanPicture(bytes, { width: 2, height: 3, rate: 1.5 }), {
    frames: 10, still: [tail], black: [], white: [tail]
  });
});

test('selecting every 15th frame of a 18386-frame cut leaves a partial final sample', () => {
  const durationMs = (18386 * 1000) / 30;
  const bytes = new Uint8Array(Math.ceil(18386 / 15));
  bytes.fill(255, bytes.length - 6);
  const options = { width: 1, height: 1 };
  assert.deepEqual(scanPicture(bytes, options).still, [span(0, 610000), span(610000, 613000)]);
  // Six white samples, but only 2866.67 ms: still a blank, no longer a hold.
  assert.deepEqual(scanPicture(bytes, { ...options, durationMs }), {
    frames: 1226, still: [span(0, 610000)], black: [span(0, 610000)],
    white: [span(610000, durationMs)]
  });
});

test('clipped tails qualify at exactly one and three seconds, not just below', () => {
  const scan = (bytes, durationMs) => scanPicture(bytes, { width: 1, height: 1, rate: 2.5, durationMs });
  const black = Uint8Array.of(90, 0, 0, 0);
  assert.deepEqual(scan(black, 1399.999).black, []);
  assert.deepEqual(scan(black, 1400).black, [span(400, 1400)]);

  const white = new Uint8Array(9).fill(255);
  white[0] = 90;
  assert.deepEqual(scan(white, 3399.999).still, []);
  assert.deepEqual(scan(white, 3400), {
    frames: 9, still: [span(400, 3400)], black: [], white: [span(400, 3400)]
  });
});

test('clipping also applies to the final piece of a refined shot', () => {
  const bytes = Uint8Array.of(...Array(6).fill(80), 82, 84, 86, ...Array(6).fill(88));
  const result = scanPicture(bytes, { width: 1, height: 1, durationMs: 7400 });
  assert.deepEqual(result.still, [span(0, 3000)]);
});

test('durationMs must be in (last timestamp, nominal end], or zero for no samples', () => {
  const bytes = Uint8Array.of(90, 90);
  const options = { width: 1, height: 1, rate: 3 };
  const scan = durationMs => scanPicture(bytes, { ...options, durationMs });
  for (const duration of [null, '600', NaN, Infinity, -1, 0, 333, 1000 / 3, 2000 / 3 + 0.001]) {
    assert.throws(() => scan(duration), RangeError);
  }
  assert.equal(scan(1000 / 3 + 0.001).frames, 2);
  assert.deepEqual(scan(2000 / 3), scanPicture(bytes, options));
  const empty = new Uint8Array();
  assert.deepEqual(scanPicture(empty, { durationMs: 0 }), scanPicture(empty));
  for (const durationMs of [-1, 0.001]) {
    assert.throws(() => scanPicture(empty, { durationMs }), RangeError);
  }
});

test('rejects invalid bytes, options, dimensions, rates and partial frames', () => {
  const bytes = new Uint8Array(96 * 54);
  for (const value of [null, [], new Uint16Array(1), bytes.buffer]) {
    assert.throws(() => scanPicture(value), TypeError);
  }
  for (const options of [null, 2, []]) assert.throws(() => scanPicture(bytes, options), TypeError);
  for (const value of [0, -1, 1.5, '2', NaN, Infinity, 2 ** 53]) {
    assert.throws(() => scanPicture(bytes, { width: value }), RangeError);
    assert.throws(() => scanPicture(bytes, { height: value }), RangeError);
  }
  for (const rate of [0, -1, '2', NaN, Infinity, Number.MIN_VALUE]) {
    assert.throws(() => scanPicture(bytes, { rate }), RangeError);
  }
  assert.throws(() => scanPicture(new Uint8Array(), { width: 2 ** 52, height: 2 }), RangeError);
  assert.throws(() => scanPicture(bytes.subarray(1)), RangeError);
});

test('subtracts nested, touching and overlapping allowances even across several cuts', () => {
  const freeze = ranges => Object.freeze(ranges.map(range => Object.freeze(range)));
  const still = freeze([span(0, 20000), span(20000, 24000), span(26000, 34000)]);
  const allowed = freeze([
    span(3000, 5000), span(3200, 3400), span(4000, 6000), span(6000, 7000),
    span(9999, 13000), span(17000, 27000), span(17000, 18000)
  ]);
  // The uncovered [7000, 9999) is too short on its own.
  assert.deepEqual(unplannedHolds(still, allowed), [
    span(0, 3000), span(13000, 17000), span(27000, 34000)
  ]);
});

test('half-open boundaries and empty allowances do not erase or join measured holds', () => {
  const still = [span(100, 3100), span(3100, 6100)];
  const result = unplannedHolds(still, [span(0, 100), span(900, 900), span(6100, 7000)]);
  assert.deepEqual(result, still);
  assert.notEqual(result[0], still[0]);
  assert.deepEqual(unplannedHolds([span(0, 2000), span(2000, 4000)], []), []);
  assert.deepEqual(unplannedHolds(still, [span(0, 7000)], 0), []);
  assert.deepEqual(unplannedHolds([], [span(0, 7000)]), []);
});

test('fractional bounds and custom minimum apply to individual nonempty pieces', () => {
  const still = [span(0.25, 5000.5)];
  const allowed = [span(1000.5, 3000), span(3000, 4000.5)];
  assert.deepEqual(unplannedHolds(still, allowed, 1000.25), [span(0.25, 1000.5)]);
  assert.deepEqual(unplannedHolds(still, allowed, 0), [span(0.25, 1000.5), span(4000.5, 5000.5)]);
});

test('validates both range lists even if the other is empty', () => {
  for (const bad of [null, {}, [null], [{}], [span(-1, 2)], [span(3, 2)],
    [span(NaN, 3)], [span(0, Infinity)], [span(5, 6), span(1, 10)]]) {
    assert.throws(() => unplannedHolds(bad, []));
    assert.throws(() => unplannedHolds([], bad));
  }
  assert.throws(() => unplannedHolds([span(0, 4), span(3, 6)], []), RangeError);
  for (const minMs of [-1, Infinity, NaN, null, '1000']) {
    assert.throws(() => unplannedHolds([], [], minMs), RangeError);
  }
});

test('sweeps large sorted inputs with overlapping allowances', () => {
  const count = 20000;
  const still = [];
  const allowed = [];
  for (let i = 0; i < count; i++) {
    const t = i * 10000;
    still.push(span(t, t + 9000));
    allowed.push(span(t + 3000, t + 5000), span(t + 4000, t + 6000));
  }
  const result = unplannedHolds(still, allowed);
  assert.equal(result.length, 2 * count);
  assert.deepEqual(result.slice(0, 2), [span(0, 3000), span(6000, 9000)]);
  const last = (count - 1) * 10000;
  assert.deepEqual(result.slice(-2), [span(last, last + 3000), span(last + 6000, last + 9000)]);
});
