import test from 'node:test';
import assert from 'node:assert/strict';
import { parcelResult } from './parcel-slate.mjs';
import { leafRoute } from './leaf-route.mjs';
import { herbariumPlates } from './path-herbarium.mjs';

// The external plate data, with boughs ordered by 2..8 beats.
const counts = [
  [0, 0, 0, 0, 0, 0, 1],
  [0, 0, 0, 1, 3, 3, 1],
  [0, 0, 0, 1, 3, 3, 1],
  [0, 0, 1, 10, 15, 7, 1],
  [1, 12, 31, 35, 21, 7, 1],
];
const sequential = [0, 1, 2, 3, 4, 5, 6, 7];
const orders = [
  [1, sequential],
  [2, sequential],
  [4, sequential],
  [2, [0, 2, 1, 3, 4, 6, 5, 7]],
  [4, [0, 2, 4, 6, 1, 3, 5, 7]],
];

// Independent oracle: cut the actual action list in all 2^7 possible ways,
// reject duplicate (column, slot) cells, then sort the surviving rows.
function enumerate([slots, ids]) {
  const buckets = Array.from({ length: 7 }, () => []);
  for (let cuts = 0; cuts < 128; cuts++) {
    const row = [0];
    for (let gap = 0; gap < 7; gap++) row.push(row[gap] + ((cuts >> gap) & 1));
    const cells = ids.map((id, i) => `${row[i]}:${Math.floor(id / 2) % slots}`);
    if (new Set(cells).size === ids.length) buckets[row[7] - 1].push(row);
  }
  // All elements are single decimal digits and all rows have equal length.
  for (const rows of buckets) rows.sort();
  return buckets;
}

test('every printed leaf corresponds to exactly one ranked route within its plate and bough', () => {
  const plates = herbariumPlates(counts);
  assert.deepEqual(plates.map(p => p.total), [1, 8, 8, 34, 108]);
  let checked = 0;
  for (const [plate, order] of orders.entries()) {
    const buckets = enumerate(order);
    assert.deepEqual(buckets.map(rows => rows.length), counts[plate]);
    for (const [k, rows] of buckets.entries()) {
      const beats = k + 2;
      const group = `plate ${plate}, beats ${beats}`;
      // In PathHerbarium only these marks receive data-ph-leaf. A twig is
      // not a leaf and must not consume an ordinal in a dense spray.
      const leaves = plates[plate].sprays[k].filter(mark => !mark.twig);
      assert.equal(leaves.length, rows.length, group);
      for (const ordinal of leaves.keys()) {
        assert.deepEqual(leafRoute(plate, beats, ordinal), rows[ordinal], `${group}, ordinal ${ordinal}`);
        assert.deepEqual(parcelResult(plate<3?'serial':'batch',order[0],leafRoute(plate,beats,ordinal)),
          {plate, beats, ordinal, count:rows.length});
        checked++;
      }
      // Includes the zero-count boughs, where even ordinal zero is invalid.
      assert.throws(() => leafRoute(plate, beats, rows.length), RangeError, group);
    }
  }
  assert.equal(checked, 159);
});

test('execution order and the two ends of a 35-leaf bough', () => {
  assert.deepEqual(leafRoute(0, 8, 0), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(leafRoute(3, 4, 0), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual(leafRoute(4, 2, 0), [0, 0, 0, 0, 1, 1, 1, 1]);
  assert.deepEqual(leafRoute(4, 5, 0), [0, 0, 0, 0, 1, 2, 3, 4]);
  assert.deepEqual(leafRoute(4, 5, 34), [0, 1, 2, 3, 4, 4, 4, 4]);
});

test('all arguments reject invalid indices and non-integers without coercion', () => {
  const valid = [4, 5, 0];
  const outside = [[-1, 5], [1, 9], [-1, 35, Number.MAX_SAFE_INTEGER]];
  for (const [i, value] of valid.entries()) {
    const invalid = [NaN, Infinity, -Infinity, null, undefined, false, String(value), BigInt(value), value + 0.25];
    for (const bad of [...outside[i], ...invalid]) {
      const args = valid.slice();
      args[i] = bad;
      assert.throws(() => leafRoute(...args), RangeError);
    }
  }
});

test('returned arrays can be edited without affecting another lookup', () => {
  const first = leafRoute(4, 5, 17);
  const expected = first.slice();
  const second = leafRoute(4, 5, 17);
  assert.equal(Object.getPrototypeOf(first), Array.prototype);
  assert.notStrictEqual(first, second);
  first[0] = 99;
  first.push(42);
  assert.deepEqual(second, expected);
  assert.deepEqual(leafRoute(4, 5, 17), expected);
});
