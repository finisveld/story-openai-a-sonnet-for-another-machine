import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPlates } from './asset-proof.mjs';

const plate = Object.freeze({
  path: 'plates/山水-Lake-01.webp',
  source: 'https://images.example.test/lake.webp?w=640&by=@artist',
  credit: '王林',
  page: 'https://example.test/gallery/lake',
  sha256: '0123456789aBcDeF'.repeat(4),
  width: 640,
  height: 480,
});

function oneError(entries, paths) {
  const errors = checkPlates(entries, paths);
  assert.ok(Array.isArray(errors));
  assert.equal(errors.length, 1, JSON.stringify(errors));
  return errors[0];
}

test('an empty catalogue with no references passes', () => {
  assert.deepEqual(checkPlates([], []), []);
});

test('supports mixed-language paths, image queries and repeated references without mutation', () => {
  const icon = Object.freeze({ ...plate, path: 'icon-小.png', width: 1, height: 1 });
  const entries = Object.freeze([plate, icon]);
  const paths = Object.freeze([icon.path, plate.path, icon.path]);
  assert.deepEqual(checkPlates(entries, paths), []);
});

test('catalogue paths must be unique even when the metadata differs', () => {
  const error = oneError([plate, { ...plate, credit: 'Lee' }], [plate.path]);
  assert.match(error, /duplicate/i);
  assert.ok(error.includes(plate.path));
});

test('reports a missing path once even if referenced repeatedly', () => {
  const error = oneError([], [plate.path, plate.path]);
  assert.match(error, /missing/i);
  assert.ok(error.includes(plate.path));
});

test('reports unused catalogue paths', () => {
  const error = oneError([plate], []);
  assert.match(error, /unused/i);
  assert.ok(error.includes(plate.path));
});

test('checks relative file paths independently on both sides', () => {
  for (const path of [
    '', null, '/a.jpg', 'C:/a.jpg', 'dir\\a.jpg', 'dir/', 'dir//a.jpg',
    '../a.jpg', 'dir/..', 'dir/../a.jpg', 'dir/./a.jpg', 'dir/%2e%2e/a.jpg',
    'https://example.test/a.jpg', 'a.jpg?q=1', 'a.jpg#id', 'a\0.jpg',
  ]) {
    assert.match(oneError([{ ...plate, path }], []), /entries\[0\]\.path/, String(path));
    assert.match(oneError([], [path]), /usedPaths\[0\]/, String(path));
  }
});

function checkInvalidValues(field, values) {
  for (const value of values) {
    const entry = { ...plate, [field]: value };
    const error = oneError([entry], [plate.path]);
    assert.match(error, new RegExp(field), `${field}: ${String(value)}`);
  }
}

for (const field of ['source', 'page']) {
  test(`${field} requires a well-formed absolute HTTPS URL without credentials`, () => {
    checkInvalidValues(field, [
      null, '', '//example.test/a', 'http://example.test/a', 'https:example.test',
      'https:///example.test', 'https://bad host/a', 'https://example.test:99999/a',
      'https://example.test\\a', 'https://example.test/a\nb',
      'https://user@example.test', 'https://:pass@example.test', 'https://@example.test',
    ]);
  });
}

test('sha256 requires exactly 64 hex digits without coercion', () => {
  checkInvalidValues('sha256', [undefined, 'a'.repeat(63), 'a'.repeat(65), 'z'.repeat(64), [plate.sha256]]);
});

for (const field of ['width', 'height']) {
  test(`${field} requires a positive safe integer`, () => {
    checkInvalidValues(field, [undefined, 0, -1, 1.5, '640', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]);
  });
}

test('credit must contain non-whitespace text', () => {
  checkInvalidValues('credit', [undefined, null, 1, '', ' \t\n　']);
});

test('malformed collections and entries produce diagnostics rather than exceptions', () => {
  assert.match(oneError(null, []), /entries/);
  assert.match(oneError([], 'a.jpg'), /usedPaths/);
  assert.match(oneError([null], []), /entries\[0\]/);
});
