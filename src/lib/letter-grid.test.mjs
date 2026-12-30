import assert from 'node:assert/strict';
import test from 'node:test';
import { createGridReading } from './letter-grid.mjs';

test('rejects sizes outside the integer range 2..20', () => {
  for (const n of [1, 21, 2.5, NaN, Infinity, '3', undefined]) {
    assert.throws(() => createGridReading(n), RangeError);
  }
});

test('both size limits produce complete frames and clamp progress', () => {
  for (const n of [2, 20]) {
    const read = createGridReading(n);
    const off = Array(n).fill(0);
    const on = Array(n).fill(1);
    for (const p of [-1, 0]) {
      assert.deepEqual(read(p), { down: off, up: off, initials: off });
    }
    for (const p of [1, 2]) {
      assert.deepEqual(read(p), { down: on, up: on, initials: on });
    }
  }
});

test('each third reveals its letters in reading order and retains earlier readings', () => {
  const read = createGridReading(3);
  const off = [0, 0, 0];
  const half = [1, 0.5, 0];
  const on = [1, 1, 1];
  assert.deepEqual(read(1 / 6), { down: half, up: off, initials: off });
  assert.deepEqual(read(1 / 2), { down: on, up: half, initials: off });
  assert.deepEqual(read(5 / 6), { down: on, up: on, initials: half });
});

test('pauses on both sides of each transition', () => {
  const read = createGridReading(2);
  for (const offset of [-0.01, 0, 0.01]) {
    assert.deepEqual(read(1 / 3 + offset), {
      down: [1, 1], up: [0, 0], initials: [0, 0],
    });
    assert.deepEqual(read(2 / 3 + offset), {
      down: [1, 1], up: [1, 1], initials: [0, 0],
    });
  }
});

test('a letter fades more slowly near the ends than in the middle', () => {
  const read = createGridReading(2);
  const [a, b, c, d] = [0.05, 0.08, 0.11, 0.14].map(p => read(p).down[0]);
  assert.ok(0 < a && a < b && b < c && c < d && d < 1);
  assert.ok(b - a < c - b && d - c < c - b);
});

test('intensities stay ordered, bounded and nondecreasing across a full reading', () => {
  const read = createGridReading(20);
  let previous = read(0);
  for (let step = 1; step <= 300; step++) {
    const frame = read(step / 300);
    for (const key of ['down', 'up', 'initials']) {
      const values = frame[key];
      assert.equal(values.length, 20);
      for (let i = 0; i < values.length; i++) {
        assert.ok(values[i] >= previous[key][i] && values[i] <= 1);
        if (i > 0) assert.ok(values[i] <= values[i - 1]);
      }
    }
    previous = frame;
  }
});

test('seeking backwards reproduces the same values without sharing mutable frames', () => {
  const read = createGridReading(4);
  const snapshot = read(0.5);
  read(1);
  const replay = read(0.5);
  assert.deepEqual(replay, snapshot);
  replay.up[0] = 0;
  assert.deepEqual(snapshot.up, [1, 1, 0, 0]);
  assert.deepEqual(read(0.5), snapshot);
});

test('focus isolates each reading on the full timeline, including holds and overshoot', () => {
  const read = createGridReading(8);
  const off = Array(8).fill(0);
  const on = Array(8).fill(1);
  const half = [1, 1, 1, 1, 0, 0, 0, 0];
  const dark = { down: off, up: off, initials: off };
  for (const which of ['down', 'up', 'initials']) {
    for (const p of [1.5, 1, 0.95]) {
      assert.deepEqual(read.focus(which, p), { ...dark, [which]: on });
    }
    assert.deepEqual(read.focus(which, 0.5), { ...dark, [which]: half });
    for (const p of [0.05, 0, -0.5]) {
      assert.deepEqual(read.focus(which, p), dark);
    }
  }
  assert.deepEqual(read(1), { down: on, up: on, initials: on });
  assert.throws(() => read.focus('unknown', 0.5), RangeError);
});

test('reverse focus seeks match the fades in the corresponding director third', () => {
  const read = createGridReading(8);
  for (const [phase, which] of ['down', 'up', 'initials'].entries()) {
    for (const p of [0.875, 0.625, 0.375, 0.125]) {
      assert.deepEqual(read.focus(which, p)[which], read((phase + p) / 3)[which]);
    }
  }
});

test('on an 8x8 grid, up intensities draw letters from top right to bottom left', () => {
  const read = createGridReading(8);
  const grid = [
    '.......H',
    '......G.',
    '.....F..',
    '....E...',
    '...D....',
    '..C.....',
    '.B......',
    'A.......',
  ];
  const cells = read.cells();
  const indices = [0, 1, 2, 3, 4, 5, 6, 7];
  assert.deepEqual(cells.slice(0, 8), indices.map(i => ({ which: 'down', row: i, column: i })));
  assert.deepEqual(cells.slice(16), indices.map(row => ({ which: 'initials', row, column: 8 })));
  const up = cells.slice(8, 16);
  assert.ok(up.every(cell => cell.which === 'up'));
  function visible(frame) {
    return up.map(({ row, column }, i) => frame.up[i] > 0 ? grid[row][column] : '').join('');
  }
  assert.equal(visible(read.focus('up', 1)), 'HGFEDCBA');
  assert.equal(visible(read.focus('up', 0.5)), 'HGFE');
  assert.equal(visible(read(0.5)), 'HGFE');
  assert.equal(visible(read.focus('up', 0)), '');
});

test('forward and reverse taps follow distinct letters across the diagonal intersection', () => {
  const read = createGridReading(5);
  const rows = ['ABCDE', 'FGHIJ', 'KLMNO', 'PQRST', 'UVWXY'];
  const text = read.extract(rows, 'abcde');
  assert.deepEqual(text, { down: 'AGMSY', up: 'EIMQU', initials: 'abcde' });
  const up = read.cells().slice(5, 10);
  // Normalized image centers and the progress halfway through each fade.
  const taps = [
    [0.2356, 0.2625, 0.14],
    [0.1892, 0.3318, 0.32],
    [0.1428, 0.4011, 0.50],
    [0.0964, 0.4704, 0.68],
    [0.0500, 0.5397, 0.86],
  ];
  for (const i of [0, 1, 2, 3, 4, 3, 2, 1, 0]) {
    const [u, v, p] = taps[i];
    for (const frame of [read.focus('up', p), read((1 + p) / 3)]) {
      assert.ok(Math.abs(frame.up[i] - 0.5) < 1e-12);
      const visible = up.filter((_, j) => frame.up[j] > 0)
        .map(({ row, column }) => rows[row][column]).join('');
      assert.equal(visible, text.up.slice(0, i + 1));
    }
    const hit = read.hit(u, v, 320, 480, 1);
    // The shared M is selectable as down, the first cell in the tie.
    assert.deepEqual(hit, i === 2 ? { which: 'down', row: 2, column: 2 } : up[i]);
    assert.equal(rows[hit.row][hit.column], text.up[i]);
    const selected = read.focus(hit.which, p);
    assert.ok(Math.abs(selected[hit.which][hit.row] - 0.5) < 1e-12);
  }
});

test('extract counts surrogate pairs once and preserves original glyphs and case', () => {
  const read = createGridReading(3);
  const rows = Object.freeze(['𠀀中體', '甲𠀁乙', '体丙可']);
  assert.deepEqual(read.extract(rows, 'A𝔅c'), {
    down: '𠀀𠀁可', up: '體𠀁体', initials: 'A𝔅c',
  });
});

test('extract rejects wrong row counts, non-strings and widths measured in code units', () => {
  const read = createGridReading(3);
  const rows = ['ABC', 'DEF', 'GHI'];
  assert.throws(() => read.extract(rows.slice(1), 'xyz'), RangeError);
  assert.throws(() => read.extract(['ABC', 'DE', 'GHI'], 'xyz'), RangeError);
  assert.throws(() => read.extract(['ABC', '𠀀E', 'GHI'], 'xyz'), RangeError);
  assert.throws(() => read.extract(['ABC', 'DEFG', 'GHI'], 'xyz'), RangeError);
  assert.throws(() => read.extract(rows, 'A𝔅'), RangeError);
  assert.throws(() => read.extract(rows, 'wxyz'), RangeError);
  assert.throws(() => read.extract(['ABC', null, 'GHI'], 'xyz'), TypeError);
  assert.throws(() => read.extract(rows, ['x', 'y', 'z']), TypeError);
});

test('odd grids keep two logical readings at the shared center, each half lit at midpoint', () => {
  const read = createGridReading(5);
  const cells = read.cells();
  assert.equal(cells.length, 15);
  assert.deepEqual(cells[2], { which: 'down', row: 2, column: 2 });
  assert.deepEqual(cells[7], { which: 'up', row: 2, column: 2 });
  assert.deepEqual(cells[12], { which: 'initials', row: 2, column: 5 });
  for (const which of ['down', 'up', 'initials']) {
    assert.deepEqual(read.focus(which, 0.5)[which], [1, 1, 0.5, 0, 0]);
  }
  cells[7].row = 0;
  assert.equal(read.cells()[7].row, 2);
});

test('a 320px image picks the nearest of overlapping up and initials targets', () => {
  const read = createGridReading(8);
  const topRight = { which: 'up', row: 0, column: 7 };
  const initial = { which: 'initials', row: 0, column: 8 };
  // Both centers are within 16px of each tap, but the closer one changes.
  assert.deepEqual(read.hit(0.405, 0.2625, 320, 480, 16), topRight);
  assert.deepEqual(read.hit(0.415, 0.2625, 320, 480, 16), initial);
  assert.deepEqual(read.hit(0.05, 0.7476, 320, 480, 1), { which: 'up', row: 7, column: 0 });
});

test('the same normalized point hits different cells on narrow and ultrawide images', () => {
  const read = createGridReading(8);
  // The tap shares column 0 with the first cell and row 1 with the second.
  assert.deepEqual(read.hit(0.05, 0.3318, 320, 480, 16), { which: 'down', row: 1, column: 1 });
  assert.deepEqual(read.hit(0.05, 0.3318, 2400, 200, 16), { which: 'down', row: 0, column: 0 });
});

test('an odd grid resolves the shared center in cells order and returns fresh cells', () => {
  const read = createGridReading(5);
  const expected = { which: 'down', row: 2, column: 2 };
  const hit = read.hit(0.1428, 0.4011, 320, 480, 1);
  assert.deepEqual(hit, expected);
  hit.which = 'up';
  hit.row = 0;
  assert.deepEqual(read.hit(0.1428, 0.4011, 320, 480, 1), expected);
  assert.deepEqual(read.cells()[2], expected);
  assert.deepEqual(read.hit(0.447, 0.4011, 320, 480, 1), { which: 'initials', row: 2, column: 5 });
});

test('hit includes the image and radius edges but leaves blank space for zoom', () => {
  const read = createGridReading(8);
  const first = { which: 'down', row: 0, column: 0 };
  assert.deepEqual(read.hit(0.05, 0.2625, 320, 480, 0), first);
  assert.deepEqual(read.hit(0, 0.2625, 320, 480, 16), first);
  assert.equal(read.hit(0, 0.2625, 320, 480, 15.99), null);
  // A 3-by-4 pixel offset lies on a circle of radius 5, not inside radius 4.
  const u = 0.05 - 3 / 320;
  const v = 0.2625 - 4 / 480;
  assert.deepEqual(read.hit(u, v, 320, 480, 5), first);
  assert.equal(read.hit(u, v, 320, 480, 4), null);
  assert.equal(read.hit(0.8, 0.5, 320, 480, 24), null);
});

test('hit rejects non-finite inputs, invalid dimensions and off-image taps', () => {
  const read = createGridReading(8);
  const args = [0.05, 0.2625, 320, 480, 16];
  for (let i = 0; i < args.length; i++) {
    for (const invalid of [NaN, Infinity, -Infinity]) {
      const input = [...args];
      input[i] = invalid;
      assert.equal(read.hit(...input), null);
    }
  }
  for (const size of [0, -1]) {
    assert.equal(read.hit(0.05, 0.2625, size, 480, 16), null);
    assert.equal(read.hit(0.05, 0.2625, 320, size, 16), null);
  }
  assert.equal(read.hit(0.05, 0.2625, 320, 480, -1), null);
  for (const outside of [-1, 2]) {
    assert.equal(read.hit(outside, 0.2625, 320, 480, 10000), null);
    assert.equal(read.hit(0.05, outside, 320, 480, 10000), null);
  }
});
