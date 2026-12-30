import assert from 'node:assert/strict';
import test from 'node:test';
import { pairCase } from './pair-orbit.mjs';

test('four people give six cells in three centered rows', () => {
  const { cells, find, near } = pairCase(4);
  assert.deepEqual(cells, [
    { a: 0, b: 1, x: -1, y: 0 },
    { a: 0, b: 2, x: 0, y: 0 },
    { a: 0, b: 3, x: 1, y: 0 },
    { a: 1, b: 2, x: -0.5, y: 1 },
    { a: 1, b: 3, x: 0.5, y: 1 },
    { a: 2, b: 3, x: 0, y: 2 },
  ]);
  assert.equal(find(3, 1), 4);
  assert.equal(near(0.5, 1, 0), 4);
});

test('every supported size has ordered, unit-spaced rows and reversible lookups', () => {
  for (let size = 2; size <= 128; size++) {
    const { cells, find } = pairCase(size);
    assert.equal(cells.length, size * (size - 1) / 2);
    let index = 0;
    for (let a = 0; a < size; a++) {
      assert.equal(find(a, a), -1);
      for (let b = a + 1; b < size; b++) {
        const cell = cells[index];
        assert.equal(cell.a, a);
        assert.equal(cell.b, b);
        assert.equal(cell.x, b - (a + size) / 2);
        assert.equal(cell.y, a);
        assert.equal(find(a, b), index);
        assert.equal(find(b, a), index);
        index++;
      }
    }
  }
});

test('near uses an inclusive Euclidean radius, including zero', () => {
  const { near } = pairCase(2);
  assert.equal(near(0, 0, 0), 0);
  assert.equal(near(0.01, 0, 0), -1);
  assert.equal(near(3, 4, 5), 0);
  assert.equal(near(3, 4, 4.99), -1);
});

test('near reaches the first and last cells of the largest case', () => {
  const { near } = pairCase(128);
  assert.equal(near(-63, 0, 0), 0);
  assert.equal(near(63, 0, 0), 126);
  assert.equal(near(0, 126, 0), 8127);
  assert.equal(near(0, 127, 0.99), -1);
});

test('nearest hits and lowest-index ties are stable within and across rows', () => {
  const { cells, near } = pairCase(4);
  const other = pairCase(4);
  assert.notEqual(cells, other.cells);
  for (let i = 0; i < 3; i++) {
    assert.equal(near(0.4, 1, 10), 4);
    assert.equal(near(0, 1, 0.5), 3);
    assert.equal(near(0.25, 0.5, 1), 1);
    assert.equal(near(0, 1, 0.49), -1);
  }
  assert.deepEqual(cells, other.cells);
});

test('invalid sizes are rejected without coercion', () => {
  for (const size of [-1, 0, 1, 129, 2.5, NaN, Infinity, '4', null, undefined]) {
    assert.throws(() => pairCase(size), RangeError);
  }
});

test('invalid person indices and click arguments return -1', () => {
  const { find, near } = pairCase(4);
  for (const value of [-1, 4, 1.5, NaN, Infinity, '2', null, undefined]) {
    assert.equal(find(value, 1), -1);
    assert.equal(find(1, value), -1);
  }
  for (const value of [NaN, Infinity, -Infinity, '0', null, undefined]) {
    assert.equal(near(value, 0, 1), -1);
    assert.equal(near(0, value, 1), -1);
    assert.equal(near(0, 0, value), -1);
  }
  assert.equal(near(0, 0, -1), -1);
});

test('tour follows equal snake slots and retraces them when seeking backward', () => {
  const { cells, find, near, tour } = pairCase(4);
  const weights = Object.freeze([0, 0, 1, 0, 8, 0]);
  const expected = [0, 1, 2, 4, 3, 5];
  const slot = 0.75 / cells.length;
  for (let step = 0; step < expected.length; step++) {
    assert.equal(tour(weights, step * slot), expected[step]);
    assert.equal(tour(weights, (step + 1) * slot - Number.EPSILON), expected[step]);
  }
  assert.equal(tour(weights, 1), 4);
  for (let step = expected.length - 1; step >= 0; step--) {
    const index = tour(weights, (step + 0.5) * slot);
    assert.equal(index, expected[step]);
    const { a, b, x, y } = cells[index];
    assert.equal(find(b, a), index);
    assert.equal(near(x, y, 0), index);
  }
});

test('a nine-second scan at 30 fps visits all 136 pairs once with short moves', () => {
  const size = 17;
  const { cells, tour } = pairCase(size);
  const weights = new Uint32Array(cells.length);
  weights[23] = 5;
  const frames = 9 * 30;
  const path = [];
  for (let frame = 0; frame < frames; frame++) {
    const index = tour(weights, 0.75 * frame / frames);
    assert.ok(Number.isInteger(index) && index >= 0 && index < cells.length);
    // Consecutive frames in one slot count as a single visit.
    if (index !== path.at(-1)) path.push(index);
  }
  assert.equal(path.length, 136);
  assert.equal(new Set(path).size, cells.length);
  assert.equal(path[0], 0);
  assert.equal(path.at(-1), 135);

  const rowChange = Math.sqrt(1.25);
  let distance = 0;
  for (let i = 1; i < path.length; i++) {
    const from = cells[path[i - 1]];
    const to = cells[path[i]];
    const move = Math.hypot(to.x - from.x, to.y - from.y);
    assert.ok(move <= rowChange);
    distance += move;
  }
  // Sixteen rows have 120 horizontal moves and 15 half-offset row changes.
  assert.ok(Math.abs(distance - (120 + 15 * rowChange)) < 1e-10);
  assert.equal(tour(weights, 0.75), 23);
});

test('focus starts at 75%, resolves ties by original index and holds past the end', () => {
  const { tour } = pairCase(4);
  // Index 4 is visited before index 3 on the reversed row.
  const weights = [1, 0, 0, 9, 9, 2];
  assert.equal(tour(weights, -1), 0);
  assert.equal(tour(weights, 0.75 - Number.EPSILON), 5);
  for (const t of [0.75, 0.9, 1, 2]) assert.equal(tour(weights, t), 3);
  weights[4]++;
  assert.equal(tour(weights, 1), 4);
});

test('zero records still scan every slot and hold the last cell, including size limits', () => {
  const { tour } = pairCase(4);
  const zeros = Array(6).fill(0);
  assert.deepEqual(zeros.map((_, i) => tour(zeros, (i + 0.5) / 8)), [0, 1, 2, 4, 3, 5]);
  assert.equal(tour(zeros, 0.75), 5);
  assert.equal(tour(zeros, 1), 5);

  const single = pairCase(2);
  for (const t of [0, 0.5, 0.75, 1]) {
    assert.equal(single.tour([0], t), 0);
    assert.equal(single.tour([1], t), 0);
  }
  const largest = pairCase(128);
  const emptyRecords = Array(largest.cells.length).fill(0);
  assert.equal(largest.tour(emptyRecords, 0.75 * 127.5 / emptyRecords.length), 252);
  assert.equal(largest.tour(emptyRecords, 0.75 - Number.EPSILON), 8127);
  assert.equal(largest.tour(emptyRecords, 1), 8127);
});

test('tour rejects empty, mismatched or invalid weights in both phases and invalid progress', () => {
  const { tour } = pairCase(3);
  const invalid = [null, undefined, '000', {}, [], [0, 1], [0, 1, 2, 3], Array(3)];
  for (const weight of [-1, 0.5, NaN, Infinity, '1', null, undefined]) {
    invalid.push([9, 0, weight]);
  }
  for (const weights of invalid) {
    assert.equal(tour(weights, 0), -1);
    assert.equal(tour(weights, 1), -1);
  }
  for (const t of [NaN, Infinity, -Infinity, '0.5', null, undefined]) {
    assert.equal(tour([0, 1, 2], t), -1);
  }
});

const recordingFrames = Math.round(11.3 * 30);

function recordingWeights() {
  const weights = new Uint16Array(136);
  // Index 16 wins by original index, despite being visited last on the second row.
  for (let i = 0; i < 33; i++) weights[16 + 3 * i] = i < 11 ? 2 : 1;
  return weights;
}

test('compiled 11.3 s recording covers all 136 cells before focusing at 30 fps', () => {
  const table = pairCase(17);
  const weights = recordingWeights();
  assert.equal(weights.filter(w => w > 0).length, 33);
  assert.equal(weights.reduce((sum, w) => sum + w, 0), 44);
  const at = table.compileTour(weights);
  const visits = [];
  for (let frame = 0; frame < recordingFrames; frame++) {
    const t = frame / recordingFrames;
    const index = at(t);
    assert.equal(index, table.tour(weights, t));
    if (t >= 0.75) {
      assert.equal(index, 16);
    } else if (index !== visits.at(-1)) {
      visits.push(index);
    }
  }
  assert.equal(visits.length, 136);
  assert.deepEqual(visits.slice().sort((a, b) => a - b), table.cells.map((_, i) => i));
  assert.equal(at(0.75), 16);
  assert.equal(at(1), 16);
});

test('repeated compilations snapshot arrays and typed views and allow arbitrary seeks', () => {
  const table = pairCase(17);
  const buffer = new Uint32Array(138);
  const view = buffer.subarray(1, 137);
  view.set(recordingWeights());
  const plain = Array.from(view);
  const expected = Array.from({ length: recordingFrames }, (_, i) => table.tour(plain, i / recordingFrames));
  const samplers = [table.compileTour(view), table.compileTour(view), table.compileTour(plain)];

  buffer.fill(0);
  plain.fill(-1);
  assert.equal(table.tour(view, 1), 135);
  assert.equal(table.compileTour(view)(1), 135);
  assert.equal(table.tour(plain, 1), -1);
  // A stride coprime to 339 visits every frame in a deterministic shuffled order.
  for (let i = 0; i < recordingFrames; i++) {
    const frame = (37 * i) % recordingFrames;
    for (const at of samplers) {
      assert.equal(at(frame / recordingFrames), expected[frame]);
      assert.equal(at(1), 16);
      assert.equal(at(frame / recordingFrames), expected[frame]);
    }
  }
});

test('compiling reads each weight once and sampling never reads it again', () => {
  const table = pairCase(17);
  const weights = [];
  let reads = 0;
  recordingWeights().forEach((value, i) => {
    Object.defineProperty(weights, i, {
      get() {
        reads++;
        return value;
      },
    });
  });
  for (let i = 0; i < recordingFrames; i++) table.tour(weights, i / recordingFrames);
  assert.equal(reads, recordingFrames * weights.length);
  reads = 0;
  const at = table.compileTour(weights);
  assert.equal(reads, weights.length);
  for (let i = 0; i < recordingFrames; i++) at(i / recordingFrames);
  assert.equal(reads, weights.length);
});

test('compiled tours preserve size limits, progress boundaries and invalid query results', () => {
  for (const size of [2, 128]) {
    const table = pairCase(size);
    const weights = new Uint8Array(table.cells.length);
    const at = table.compileTour(weights);
    assert.equal(at(-1), 0);
    assert.equal(at(0), 0);
    assert.equal(at(0.75 - Number.EPSILON), weights.length - 1);
    assert.equal(at(2), weights.length - 1);
    for (const t of [NaN, Infinity, -Infinity, '0.5', null, undefined]) assert.equal(at(t), -1);
  }
  const { compileTour } = pairCase(3);
  for (const weights of [null, [], [1], Array(3), [1, -1, 0], new Float64Array([0, 1, 0.5])]) {
    const at = compileTour(weights);
    assert.equal(at(0), -1);
    assert.equal(at(1), -1);
  }
});

test('walk visits the 33 lit cells once per lap in both directions, not all 44 records', () => {
  const table = pairCase(17);
  const weights = recordingWeights();
  const at = table.compileTour(weights);
  const order = table.cells.map((_, i) => at(0.75 * (i + 0.5) / table.cells.length));
  const lit = order.filter(index => weights[index] > 0);
  assert.equal(new Set(lit).size, 33);
  const walk = table.compileWalk(weights);
  weights.fill(0);
  assert.equal(table.compileWalk(weights)(-1), -1);

  for (const direction of [1, -1]) {
    const expected = direction === 1 ? lit : lit.slice().reverse();
    let current = -1;
    for (const index of expected) {
      current = walk(current, direction);
      assert.equal(current, index);
      assert.equal(walk(walk(current, direction), -direction), current);
    }
    assert.equal(walk(current, direction), expected[0]);
  }
});

test('walk resolves every dark starting cell by snake position, including reversed rows and wrap', () => {
  // Snake: 0, 1, 2, 3, 6, 5, 4, 7, 8, 9. Lit cells: 1, 6, 4, 8.
  const weights = Object.freeze([0, 1, 0, 0, 3, 0, 1, 0, 2, 0]);
  const walk = pairCase(5).compileWalk(weights);
  assert.equal(walk(-1), 1);
  assert.equal(walk(-1, -1), 8);
  assert.deepEqual(weights.map((_, i) => walk(i)), [1, 6, 6, 6, 8, 4, 4, 8, 1, 1]);
  assert.deepEqual(weights.map((_, i) => walk(i, -1)), [8, 8, 1, 1, 6, 6, 1, 4, 4, 8]);
});

test('empty walks have no selection and a single light always returns itself at both size limits', () => {
  for (const size of [2, 128]) {
    const table = pairCase(size);
    const weights = new Uint32Array(table.cells.length);
    const last = weights.length - 1;
    const empty = table.compileWalk(weights);
    weights[last] = 1000;
    const single = table.compileWalk(weights);
    for (const start of [-1, 0, last]) {
      for (const direction of [1, -1]) {
        assert.equal(empty(start, direction), -1);
        assert.equal(single(start, direction), last);
      }
    }
  }
});

test('walk rejects invalid weights, out-of-range indices and invalid directions', () => {
  const { compileWalk } = pairCase(3);
  const invalid = [null, undefined, '101', {}, [], [1], [1, 0, 1, 0], [1, , 1], new Int8Array([1, 0, -1])];
  for (const value of [-1, 0.5, NaN, Infinity, '1', null, undefined]) invalid.push([1, 0, value]);
  for (const weights of invalid) {
    const walk = compileWalk(weights);
    assert.equal(walk(-1), -1);
    assert.equal(walk(0, -1), -1);
  }
  const walk = compileWalk([1, 0, 1]);
  for (const index of [-2, 3, 1.5, NaN, Infinity, '0', null, undefined]) {
    assert.equal(walk(index), -1);
    assert.equal(walk(index, -1), -1);
  }
  for (const direction of [0, 2, -2, 0.5, NaN, Infinity, '1', null]) {
    assert.equal(walk(-1, direction), -1);
    assert.equal(walk(0, direction), -1);
  }
});

test('manual walks leave the full automatic scan and its focus unchanged', () => {
  const table = pairCase(4);
  const weights = [0, 0, 0, 9, 2, 0];
  const at = table.compileTour(weights);
  const walk = table.compileWalk(weights);
  assert.equal(walk(-1), 4);
  assert.equal(walk(4), 3);
  const scan = [0, 1, 2, 4, 3, 5];
  for (const sample of [at, table.compileTour(weights), t => table.tour(weights, t)]) {
    assert.deepEqual(scan.map((_, i) => sample((i + 0.5) / 8)), scan);
    assert.equal(sample(0.75), 3);
    assert.equal(sample(1), 3);
  }
  weights.fill(0);
  assert.equal(walk(3), 4);
  assert.equal(walk(4, -1), 3);
  assert.equal(at(1), 3);
  assert.equal(table.tour(weights, 1), 5);
});
