// Generate the complete set of unordered pair positions as a triangular typesetter's case.
export function pairCase(size) {
  if (!Number.isInteger(size) || size < 2 || size > 128) {
    throw new RangeError('size must be an integer from 2 to 128');
  }

  const cells = [];
  const rowStarts = [];
  // All tours share this private slot-to-index map. At most 8128 cells fit in a case.
  const scanOrder = new Uint16Array(size * (size - 1) / 2);
  for (let a = 0; a < size - 1; a++) {
    rowStarts.push(cells.length);
    const width = size - a - 1;
    for (let column = 0; column < width; column++) {
      const slot = a % 2 === 0 ? column : width - 1 - column;
      scanOrder[rowStarts[a] + slot] = cells.length;
      cells.push({ a, b: a + 1 + column, x: column - (width - 1) / 2, y: a });
    }
  }

  function find(a, b) {
    if (!Number.isInteger(a) || !Number.isInteger(b)) return -1;
    if (a > b) [a, b] = [b, a];
    if (a < 0 || b >= size || a === b) return -1;
    return rowStarts[a] + (b - a - 1);
  }

  function near(x, y, radius) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius) || radius < 0) {
      return -1;
    }

    let bestIndex = -1;
    let bestDistance = Infinity;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const dy = y - cell.y;
      if (Math.abs(dy) > radius) continue;
      const distance = Math.hypot(x - cell.x, dy);
      // Visit indices in order and keep the first hit on a tie.
      if (distance <= radius && distance < bestDistance) {
        bestIndex = i;
        bestDistance = distance;
      }
    }
    return bestIndex;
  }

  function hasWeightShape(weights) {
    return (Array.isArray(weights) || ArrayBuffer.isView(weights)) &&
      weights.length === scanOrder.length && cells.length === scanOrder.length;
  }

  function validWeight(weight) {
    return Number.isInteger(weight) && weight >= 0;
  }

  function focusIndex(weights) {
    const count = scanOrder.length;
    if (!hasWeightShape(weights)) return -1;

    // Stay on the last scan slot if all weights are zero. The first maximum wins.
    let focus = scanOrder[count - 1];
    let maxWeight = 0;
    for (let i = 0; i < count; i++) {
      const weight = weights[i];
      if (!validWeight(weight)) return -1;
      if (weight > maxWeight) {
        maxWeight = weight;
        focus = i;
      }
    }
    return focus;
  }

  // Finite progress holds at either end. Invalid queries return -1.
  function sample(focus, t) {
    if (focus < 0 || !Number.isFinite(t)) return -1;
    const scanEnd = 0.75;
    if (t >= scanEnd) return focus;
    const step = Math.floor(Math.max(0, t) * scanOrder.length / scanEnd);
    return scanOrder[step];
  }

  function tour(weights, t) {
    if (!Number.isFinite(t)) return -1;
    return sample(focusIndex(weights), t);
  }

  function compileTour(weights) {
    // Only the focus depends on the input. Snapshot that number, not the mutable buffer.
    const focus = focusIndex(weights);
    return t => sample(focus, t);
  }

  function compileWalk(weights) {
    if (!hasWeightShape(weights)) return () => -1;

    const count = scanOrder.length;
    const lit = new Uint8Array(count);
    let first = -1;
    let last = -1;
    for (const index of scanOrder) {
      const weight = weights[index];
      if (!validWeight(weight)) return () => -1;
      if (weight === 0) continue;
      lit[index] = 1;
      if (first === -1) first = index;
      last = index;
    }
    if (first === -1) return () => -1;

    // Seed each pass from the opposite end for wraparound. Store the neighbor
    // before updating it so a lit cell skips itself unless it is the only one.
    function buildLinks(start, step, neighbor) {
      const links = new Uint16Array(count);
      for (let slot = start; slot >= 0 && slot < count; slot += step) {
        const index = scanOrder[slot];
        links[index] = neighbor;
        if (lit[index]) neighbor = index;
      }
      return links;
    }

    const previous = buildLinks(0, 1, last);
    const next = buildLinks(count - 1, -1, first);
    return (currentIndex, direction = 1) => {
      if (direction !== 1 && direction !== -1) return -1;
      if (currentIndex === -1) return direction === 1 ? first : last;
      if (!Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= count) return -1;
      return direction === 1 ? next[currentIndex] : previous[currentIndex];
    };
  }

  return { cells, find, near, tour, compileTour, compileWalk };
}
