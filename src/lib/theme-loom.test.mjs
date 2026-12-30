import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoom, loomDifference, loomLegend } from './theme-loom.mjs';

function groupCounts(points, groupCount) {
  const counts = new Array(groupCount).fill(0);
  points.forEach((point) => {
    counts[point.group] += 1;
  });
  return counts;
}

test('uses largest remainders and conserves both endpoint allocations', () => {
  const loom = createLoom([0.34, 0.33, 0.33], [0.33, 0.34, 0.33], 7);

  assert.deepEqual(groupCounts(loom(0), 3), [3, 2, 2]);
  assert.deepEqual(groupCounts(loom(1), 3), [2, 3, 2]);
});

test('places every point in row-major viewBox cells', () => {
  const points = createLoom([1], [1], 10)(0.5);

  assert.equal(points.length, 10);
  for (let index = 0; index < points.length; index += 1) {
    assert.ok(points[index].x > 0 && points[index].x < 800);
    assert.ok(points[index].y > 0 && points[index].y < 360);
    if (index > 0) {
      const previous = points[index - 1];
      const current = points[index];
      assert.ok(current.y >= previous.y);
      if (current.y === previous.y) assert.ok(current.x > previous.x);
    }
  }
});

test('changes one cell at a time through a transparent recolor', () => {
  const loom = createLoom([1, 0], [0, 1], 4);
  const start = loom(0);
  const middle = loom(0.125);
  const next = loom(0.25);
  const end = loom(1);

  assert.deepEqual(groupCounts(start, 2), [4, 0]);
  assert.equal(middle[0].group, 1);
  assert.equal(middle[0].opacity, 0);
  assert.equal(middle[1].group, 0);
  assert.equal(middle[1].opacity, 1);
  assert.equal(next[0].opacity, 1);
  assert.equal(next[1].opacity, 1);
  assert.equal(loom(0.375)[1].opacity, 0);
  assert.deepEqual(groupCounts(end, 2), [0, 4]);
});

test('leaves common cells opaque and deterministic', () => {
  const loom = createLoom([0.5, 0.5], [0.75, 0.25], 4);
  const first = loom(0.5);
  const second = loom(0.5);

  assert.deepEqual(first, second);
  assert.deepEqual(first.slice(0, 3), [
    { x: first[0].x, y: first[0].y, group: 0, opacity: 1 },
    { x: first[1].x, y: first[1].y, group: 0, opacity: 1 },
    { x: first[2].x, y: first[2].y, group: 1, opacity: 1 },
  ]);
  assert.equal(first[3].opacity, 0);
  assert.equal(first[3].group, 0);
});

test('reverses endpoint assignments without randomness', () => {
  const forward = createLoom([0.25, 0.25, 0.5], [0.5, 0.25, 0.25], 8);
  const reverse = createLoom([0.5, 0.25, 0.25], [0.25, 0.25, 0.5], 8);

  assert.deepEqual(forward(0), reverse(1));
  assert.deepEqual(forward(1), reverse(0));
});

test('validates proportions, lengths, count, and sample time', () => {
  assert.doesNotThrow(() => createLoom(
    [0.1, 0.2, 0.7000004],
    [0.1, 0.2, 0.6999994],
    10,
  ));
  assert.throws(() => createLoom([1], [0.5, 0.5], 2), /same length/);
  assert.throws(() => createLoom([0.4, 0.4], [0.5, 0.5], 2), /sum to 1/);
  assert.throws(() => createLoom([-0.1, 1.1], [0, 1], 2), /between 0 and 1/);
  assert.throws(() => createLoom([1], [1], 1.5), /safe integer/);
  assert.throws(() => createLoom([1], [1], 1)(Number.NaN), /finite number/);
});

test('loomDifference tracks the 400-cell illustration in both directions', () => {
  const before = Object.freeze([0.2481, 0.7519]);
  const after = Object.freeze([0.2863, 0.7137]);
  const changed = Array.from({ length: 16 }, (_, i) => 384 + i);
  const first = loomDifference(before, after, 400, 0);
  const second = loomDifference(before, after, 400, 1);

  assert.deepEqual(first, {
    kept: Array.from({ length: 99 }, (_, i) => i),
    entered: changed,
    left: [],
  });
  assert.deepEqual(second, {
    kept: Array.from({ length: 285 }, (_, i) => 99 + i),
    entered: [],
    left: changed,
  });
  assert.deepEqual(loomDifference(after, before, 400, 0), {
    kept: first.kept,
    entered: first.left,
    left: first.entered,
  });
});

test('loomDifference excludes transfers between other groups', () => {
  const before = [0.375, 0.125, 0.375, 0.125];
  const after = [0.125, 0.25, 0.25, 0.375];
  const differences = before.map((_, group) => loomDifference(before, after, 8, group));

  assert.deepEqual(differences, [
    { kept: [0], entered: [], left: [5, 6] },
    { kept: [1], entered: [5], left: [] },
    { kept: [2, 3], entered: [], left: [7] },
    { kept: [4], entered: [6, 7], left: [] },
  ]);
});

test('loomDifference handles unchanged proportions, absent groups and zero cells', () => {
  const original = [0.25, 0.75, 0];
  assert.deepEqual(loomDifference(original, original, 4, 1), {
    kept: [1, 2, 3], entered: [], left: [],
  });
  const empty = { kept: [], entered: [], left: [] };
  assert.deepEqual(loomDifference(original, original, 4, 2), empty);
  assert.deepEqual(loomDifference([1, 0], [0, 1], 0, 0), empty);
});

test('loomDifference rejects invalid group indices even for an empty grid', () => {
  for (const group of [-1, 2]) {
    assert.throws(() => loomDifference([1, 0], [0, 1], 0, group), RangeError);
  }
  for (const group of [0.5, '0', null, undefined, NaN, Infinity]) {
    assert.throws(() => loomDifference([1, 0], [0, 1], 0, group), TypeError);
  }
});

test('loomLegend distinguishes the original fractions from the 400-dot change in both directions', () => {
  const start = 419 / 1689;
  const end = 300169 / 1048576;
  const before = [start, 1 - start];
  const after = [end, 1 - end];
  const percentagePoints = (end - start) * 100;

  assert.deepEqual(loomLegend(before, after, 400, 0), {
    beforeDots: 99, afterDots: 115, changeDots: 16,
    percentagePoints, representedPoints: 4,
  });
  assert.deepEqual(loomLegend(after, before, 400, 0), {
    beforeDots: 115, afterDots: 99, changeDots: -16,
    percentagePoints: -percentagePoints, representedPoints: -4,
  });
});

test('loomLegend distinguishes unchanged proportions from unchanged dot counts', () => {
  const before = [0.25, 0.75];
  const unchanged = {
    beforeDots: 1, afterDots: 1, changeDots: 0,
    percentagePoints: 0, representedPoints: 0,
  };
  assert.deepEqual(loomLegend(before, before, 4, 0), unchanged);
  assert.deepEqual(loomLegend(before, [0.3125, 0.6875], 4, 0), {
    ...unchanged, percentagePoints: 6.25,
  });
});

test('loomLegend preserves the original change when there are no dots', () => {
  assert.deepEqual(loomLegend([0.75, 0.25], [0.5, 0.5], 0, 0), {
    beforeDots: 0, afterDots: 0, changeDots: 0,
    percentagePoints: -25, representedPoints: null,
  });
});

test('loomLegend balances gains and losses across groups without rounding', () => {
  const before = [0.5, 0.25, 0.25];
  const after = [0.125, 0.375, 0.5];
  const legends = before.map((_, group) => loomLegend(before, after, 7, group));

  assert.deepEqual(legends.map((item) => item.changeDots), [-2, 1, 1]);
  assert.deepEqual(legends.map((item) => item.percentagePoints), [-37.5, 12.5, 25]);
  assert.deepEqual(legends.map((item) => item.representedPoints), [
    (-2 / 7) * 100, (1 / 7) * 100, (1 / 7) * 100,
  ]);
});

test('loomLegend follows deterministic largest-remainder ties', () => {
  const before = [0.25, 0.25, 0.25, 0.25];
  const after = [0.5, 0, 0.25, 0.25];
  const legends = before.map((_, group) => loomLegend(before, after, 2, group));

  assert.deepEqual(legends, [
    { beforeDots: 1, afterDots: 1, changeDots: 0, percentagePoints: 25, representedPoints: 0 },
    { beforeDots: 1, afterDots: 0, changeDots: -1, percentagePoints: -25, representedPoints: -50 },
    { beforeDots: 0, afterDots: 1, changeDots: 1, percentagePoints: 0, representedPoints: 50 },
    { beforeDots: 0, afterDots: 0, changeDots: 0, percentagePoints: 0, representedPoints: 0 },
  ]);
  assert.equal(legends.reduce((sum, item) => sum + item.beforeDots, 0), 2);
  assert.equal(legends.reduce((sum, item) => sum + item.afterDots, 0), 2);
  assert.equal(legends.reduce((sum, item) => sum + item.changeDots, 0), 0);
});

test('loomLegend preserves tiny nonzero percentage changes separately from dots', () => {
  const before = [0.001, 0.999];
  const after = [0.002, 0.998];
  const noChange = loomLegend(before, after, 3, 0);
  const oneDot = loomLegend(before, after, 1000, 0);

  assert.equal(noChange.beforeDots, 0);
  assert.equal(noChange.afterDots, 0);
  assert.equal(noChange.changeDots, 0);
  assert.equal(noChange.percentagePoints, (after[0] - before[0]) * 100);
  assert.equal(noChange.representedPoints, 0);
  assert.deepEqual(oneDot, {
    beforeDots: 1,
    afterDots: 2,
    changeDots: 1,
    percentagePoints: (after[0] - before[0]) * 100,
    representedPoints: 0.1,
  });
});

test('loomLegend conserves totals for multi-way transfers with more categories than dots', () => {
  const before = [0.4, 0.3, 0.2, 0.1, 0];
  const after = [0, 0.1, 0.2, 0.3, 0.4];
  const legends = before.map((_, group) => loomLegend(before, after, 2, group));

  assert.deepEqual(legends, [
    { beforeDots: 1, afterDots: 0, changeDots: -1, percentagePoints: -40, representedPoints: -50 },
    { beforeDots: 1, afterDots: 0, changeDots: -1, percentagePoints: -20, representedPoints: -50 },
    { beforeDots: 0, afterDots: 0, changeDots: 0, percentagePoints: 0, representedPoints: 0 },
    { beforeDots: 0, afterDots: 1, changeDots: 1, percentagePoints: 20, representedPoints: 50 },
    { beforeDots: 0, afterDots: 1, changeDots: 1, percentagePoints: 40, representedPoints: 50 },
  ]);
  assert.equal(legends.reduce((sum, item) => sum + item.beforeDots, 0), 2);
  assert.equal(legends.reduce((sum, item) => sum + item.afterDots, 0), 2);
  assert.equal(legends.reduce((sum, item) => sum + item.changeDots, 0), 0);
  assert.equal(legends.reduce((sum, item) => sum + item.representedPoints, 0), 0);
});

test('loomLegend satisfies independent exhaustive allocation invariants', () => {
  const distributions = [];
  for (let first = 0; first <= 4; first += 1) {
    for (let second = 0; second <= 4 - first; second += 1) {
      distributions.push([first, second, 4 - first - second]);
    }
  }

  const allocateExpected = (weights, count) => {
    const allocation = weights.map((weight) => Math.floor((weight * count) / 4));
    const order = weights.map((weight, index) => ({
      index,
      remainder: (weight * count) % 4,
    })).sort((left, right) => (
      right.remainder - left.remainder || left.index - right.index
    ));
    const remaining = count - allocation.reduce((sum, value) => sum + value, 0);
    for (let index = 0; index < remaining; index += 1) {
      allocation[order[index].index] += 1;
    }
    return allocation;
  };

  for (const beforeWeights of distributions) {
    for (const afterWeights of distributions) {
      for (let count = 0; count <= 6; count += 1) {
        const before = beforeWeights.map((weight) => weight / 4);
        const after = afterWeights.map((weight) => weight / 4);
        const expectedBefore = allocateExpected(beforeWeights, count);
        const expectedAfter = allocateExpected(afterWeights, count);
        const legends = before.map((_, group) => loomLegend(before, after, count, group));

        assert.equal(legends.reduce((sum, item) => sum + item.beforeDots, 0), count);
        assert.equal(legends.reduce((sum, item) => sum + item.afterDots, 0), count);
        assert.equal(legends.reduce((sum, item) => sum + item.changeDots, 0), 0);
        for (let group = 0; group < before.length; group += 1) {
          const change = expectedAfter[group] - expectedBefore[group];
          assert.deepEqual(legends[group], {
            beforeDots: expectedBefore[group],
            afterDots: expectedAfter[group],
            changeDots: change,
            percentagePoints: (after[group] - before[group]) * 100,
            representedPoints: count === 0 ? null : (change / count) * 100,
          });
        }
      }
    }
  }
});
