// Densities of two ranked distributions woven into one field of small printed marks.

const VIEWBOX_WIDTH = 800;
const VIEWBOX_HEIGHT = 360;
const SUM_TOLERANCE = 1e-6;

function readProportions(value, name) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new TypeError(`${name} must be a non-empty array`);
  }

  const values = Array.from(value, (part, index) => {
    if (typeof part !== 'number' || !Number.isFinite(part)) {
      throw new TypeError(`${name}[${index}] must be a finite number`);
    }
    if (part < -SUM_TOLERANCE || part > 1 + SUM_TOLERANCE) {
      throw new RangeError(`${name}[${index}] must be between 0 and 1`);
    }
    return Math.abs(part) <= SUM_TOLERANCE ? 0 : part;
  });

  const total = values.reduce((sum, part) => sum + part, 0);
  if (Math.abs(total - 1) > SUM_TOLERANCE) {
    throw new RangeError(`${name} must sum to 1 within ${SUM_TOLERANCE}`);
  }

  // Normalization makes the endpoint allocation stable for small sum errors.
  return values.map((part) => part / total);
}

function allocate(proportions, count) {
  const allocation = proportions.map((part) => Math.floor(part * count));
  const remainders = proportions.map((part, index) => ({
    index,
    value: part * count - allocation[index],
  }));
  const remaining = count - allocation.reduce((sum, part) => sum + part, 0);

  remainders.sort((left, right) => (
    right.value - left.value || left.index - right.index
  ));
  for (let index = 0; index < remaining; index += 1) {
    allocation[remainders[index].index] += 1;
  }
  return allocation;
}

function makeEndpointGroups(beforeAllocation, afterAllocation) {
  const beforeGroups = [];
  const afterGroups = [];

  // Keep the common population in place and use a shared suffix for changes.
  // This minimizes flicker and makes endpoint construction reversible.
  for (let group = 0; group < beforeAllocation.length; group += 1) {
    const common = Math.min(beforeAllocation[group], afterAllocation[group]);
    for (let index = 0; index < common; index += 1) {
      beforeGroups.push(group);
      afterGroups.push(group);
    }
  }

  for (let group = 0; group < beforeAllocation.length; group += 1) {
    const surplus = beforeAllocation[group] - afterAllocation[group];
    for (let index = 0; index < surplus; index += 1) {
      beforeGroups.push(group);
    }
  }
  for (let group = 0; group < beforeAllocation.length; group += 1) {
    const deficit = afterAllocation[group] - beforeAllocation[group];
    for (let index = 0; index < deficit; index += 1) {
      afterGroups.push(group);
    }
  }

  return { beforeGroups, afterGroups };
}

function makeGrid(count) {
  if (count === 0) return [];

  // Choose a near-square cell while respecting the viewBox aspect ratio.
  const columns = Math.max(
    1,
    Math.min(count, Math.round(Math.sqrt(count * VIEWBOX_WIDTH / VIEWBOX_HEIGHT))),
  );
  const rows = Math.ceil(count / columns);
  const cells = new Array(count);

  for (let index = 0; index < count; index += 1) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    cells[index] = {
      x: (column + 0.5) * VIEWBOX_WIDTH / columns,
      y: (row + 0.5) * VIEWBOX_HEIGHT / rows,
    };
  }
  return cells;
}

/**
 * Create a deterministic grid transition between two categorical distributions.
 * @param {number[]} before Proportions at t = 0.
 * @param {number[]} after Proportions at t = 1.
 * @param {number} count Total number of grid cells.
 * @returns {(t: number) => Array<{x: number, y: number, group: number, opacity: number}>}
 */
export function createLoom(before, after, count) {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative safe integer');
  }

  const beforeProportions = readProportions(before, 'before');
  const afterProportions = readProportions(after, 'after');
  if (beforeProportions.length !== afterProportions.length) {
    throw new RangeError('before and after must have the same length');
  }

  const beforeAllocation = allocate(beforeProportions, count);
  const afterAllocation = allocate(afterProportions, count);
  const { beforeGroups, afterGroups } = makeEndpointGroups(
    beforeAllocation,
    afterAllocation,
  );
  const cells = makeGrid(count);
  const changeOrder = new Array(count).fill(-1);
  let changes = 0;

  for (let index = 0; index < count; index += 1) {
    if (beforeGroups[index] !== afterGroups[index]) {
      changeOrder[index] = changes;
      changes += 1;
    }
  }

  return function sample(t) {
    if (typeof t !== 'number' || !Number.isFinite(t)) {
      throw new TypeError('t must be a finite number');
    }
    const progress = Math.max(0, Math.min(1, t));
    const points = new Array(count);

    for (let index = 0; index < count; index += 1) {
      const beforeGroup = beforeGroups[index];
      const afterGroup = afterGroups[index];
      let group = beforeGroup;
      let opacity = 1;

      if (beforeGroup !== afterGroup) {
        const phase = progress * changes - changeOrder[index];
        if (phase <= 0) {
          group = beforeGroup;
        } else if (phase < 0.5) {
          group = beforeGroup;
          opacity = 1 - phase * 2;
        } else if (phase < 1) {
          group = afterGroup;
          opacity = phase * 2 - 1;
        } else {
          group = afterGroup;
        }
      }

      points[index] = {
        x: cells[index].x,
        y: cells[index].y,
        group,
        opacity,
      };
    }
    return points;
  };
}

export function loomDifference(before, after, count, group) {
  const sample = createLoom(before, after, count);
  if (!Number.isInteger(group)) {
    throw new TypeError('group must be an integer');
  }
  if (group < 0 || group >= before.length) {
    throw new RangeError('group must be a valid zero-based category index');
  }

  const start = sample(0);
  const end = sample(1);
  const kept = [];
  const entered = [];
  const left = [];
  for (let index = 0; index < count; index += 1) {
    const wasMember = start[index].group === group;
    const isMember = end[index].group === group;
    if (wasMember && isMember) kept.push(index);
    else if (isMember) entered.push(index);
    else if (wasMember) left.push(index);
  }
  return { kept, entered, left };
}

export function loomLegend(before, after, count, group) {
  const { kept, entered, left } = loomDifference(before, after, count, group);
  const beforeDots = kept.length + left.length;
  const afterDots = kept.length + entered.length;
  const changeDots = afterDots - beforeDots;

  return {
    beforeDots,
    afterDots,
    changeDots,
    percentagePoints: (after[group] - before[group]) * 100,
    representedPoints: count === 0 ? null : (changeDots / count) * 100,
  };
}
