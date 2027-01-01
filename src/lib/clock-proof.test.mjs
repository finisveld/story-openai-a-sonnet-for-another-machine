import assert from 'node:assert/strict';
import test from 'node:test';
import { compareClock } from './clock-proof.mjs';

// 0 -> 8 adds just nine pixels on an otherwise identical 24,576-pixel crop.
const width = 256;
function digit(middle) {
  const image = new Uint8Array(width * 96).fill(48);
  const rows = ['###', '#.#', middle ? '###' : '#.#', '#.#', '###'];
  for (let y = 0; y < 15; y++) {
    for (let x = 0; x < 9; x++) {
      if (rows[Math.floor(y / 3)][Math.floor(x / 3)] === '#') {
        image[(40 + y) * width + 120 + x] = 208;
      }
    }
  }
  return image;
}

// Deterministic stress fixture, not a codec: light spatial blur, block
// offsets, sample noise, brightness drift and four-level quantization steps.
function degrade(image, shift) {
  return image.map((v, i) => {
    const neighbors = (image[i - 1] ?? v) + (image[i + 1] ?? v) +
      (image[i - width] ?? v) + (image[i + width] ?? v);
    const soft = (12 * v + neighbors) / 16;
    const block = 2 * (Math.floor(i / 8) % 3 - 1);
    const noise = (i * 13) % 7 - 3;
    return 4 * Math.round((soft + shift + block + noise) / 4);
  });
}

const a = digit(false);
const b = digit(true);
for (const [status, left, right] of [
  ['match', a, b], ['early', b, b], ['late', a, a], ['reversed', b, a]
]) {
  test(`${status}: tiny digit change with opposite exposure shifts and compression-like errors`, () => {
    const result = compareClock(a, b, degrade(left, 12), degrade(right, -10));
    assert.equal(result.status, status);
    assert.equal(result.changedPixels, 9);
    assert.equal(result.separation, 160);
    assert.equal(result.pixels, a.length);
    assert.equal(result.actualBefore.state, left === a ? 'before' : 'after');
    assert.equal(result.actualAfter.state, right === a ? 'before' : 'after');
    const fit = result.actualBefore[result.actualBefore.state];
    assert.ok(Math.abs(fit.bias - 12) < 1);
    assert.ok(fit.mae < 5 && fit.detailMae < 25);
  });
}

test('same histogram, different positions: compare pixels, not mean brightness', () => {
  const left = Uint8Array.of(30, 30, 210, 210);
  const right = left.slice().reverse();
  assert.equal(compareClock(left, right, right, left).status, 'reversed');
});

test('identical, weak, or single-pixel references cannot certify a switch', () => {
  const speck = a.slice();
  speck[0] = 255;
  for (const other of [a, a.map(v => v + 8), speck]) {
    const result = compareClock(a, other, a, other);
    assert.equal(result.status, 'uncertain');
    assert.equal(result.actualBefore, null);
    assert.ok(Number.isFinite(result.separation));
  }
});

test('a half-dissolved segment is ambiguous, not an early or late switch', () => {
  const blend = a.map((v, i) => (v + b[i]) / 2);
  const result = compareClock(a, b, blend, b);
  assert.equal(result.status, 'uncertain');
  assert.equal(result.actualBefore.state, 'uncertain');
  assert.equal(result.actualAfter.state, 'after');
});

test('a missing digit matches the off segment and background but loses the common strokes', () => {
  const blank = new Uint8Array(a.length).fill(48);
  const result = compareClock(a, b, blank, b);
  assert.equal(result.status, 'mismatch');
  assert.ok(result.actualBefore.before.mae < 2);
  assert.ok(result.actualBefore.before.contextMisses > result.changedPixels);
});

test('rejects a wrong backdrop even if the switched segment itself matches', () => {
  const unrelated = b.map((v, i) => a[i] !== b[i] ? v : v + (i % 2 ? 32 : -32));
  const result = compareClock(a, b, a, unrelated);
  assert.equal(result.status, 'mismatch');
  assert.ok(result.actualAfter.after.detailMae < 1);
  assert.ok(result.actualAfter.after.mae > 30);
});

test('brightness correction cannot explain away an unrelated exposure', () => {
  const washedOut = a.map(v => v + 45);
  const result = compareClock(a, b, washedOut, b);
  assert.equal(result.status, 'mismatch');
  assert.equal(result.actualBefore.before.bias, 16);
  assert.equal(result.actualBefore.before.mae, 29);
});

test('a third appearance is not accepted just because one reference wins', () => {
  const wrong = b.map((v, i) => a[i] === v ? v : 0);
  assert.equal(compareClock(a, b, wrong, b).status, 'mismatch');
});

test('accepts nonzero byte offsets and does not modify any input', () => {
  const images = [a, b, a, b].map(image => {
    const backing = new Uint8Array(image.length + 4);
    backing.set(image, 2);
    return backing.subarray(2, -2);
  });
  const copies = images.map(image => image.slice());
  assert.equal(compareClock(...images).status, 'match');
  assert.deepEqual(images, copies);
});

test('requires four nonempty, equally sized byte arrays', () => {
  for (const bad of [null, [], a.buffer, new Uint16Array(a.length)]) {
    assert.throws(() => compareClock(a, b, bad, b), TypeError);
  }
  assert.throws(() => compareClock(a, b, a), TypeError);
  assert.throws(() => compareClock(a, b, a, b.subarray(1)), RangeError);
  const empty = new Uint8Array();
  assert.throws(() => compareClock(empty, empty, empty, empty), RangeError);
});
