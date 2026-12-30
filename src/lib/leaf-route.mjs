const slotCounts = [1, 2, 4, 2, 4];

/** Return a fresh column array in execution order. Ordinals restart on each bough. */
export function leafRoute(plate, beats, ordinal) {
  if (!Number.isSafeInteger(plate) || plate < 0 || plate >= slotCounts.length) {
    throw new RangeError('plate must be an integer from 0 to 4');
  }
  if (!Number.isSafeInteger(beats) || beats < 2 || beats > 8) {
    throw new RangeError('beats must be an integer from 2 to 8');
  }
  if (!Number.isSafeInteger(ordinal) || ordinal < 0) {
    throw new RangeError('ordinal must be a non-negative integer');
  }

  const slots = slotCounts[plate];
  const columns = [0];
  let rank = 0;

  // At each of the seven gaps, staying precedes advancing in lexicographic
  // order. Only the current column's occupied slots need to be remembered.
  function place(i, occupied) {
    const column = columns[i - 1];
    if (i === 8) {
      if (column !== beats - 1) return false;
      return rank++ === ordinal;
    }

    // Sequential actions visit each slot twice. In a batch the inputs and
    // then the outputs each visit 0..slots-1 once, in that order.
    const slot = (plate < 3 ? Math.floor(i / 2) : i) % slots;
    const bit = 1 << slot;
    if ((occupied & bit) === 0) {
      columns[i] = column;
      if (place(i + 1, occupied | bit)) return true;
    }
    if (column + 1 >= beats) return false;
    columns[i] = column + 1;
    return place(i + 1, bit);
  }

  // Action zero occupies slot zero on every plate.
  if (!place(1, 1)) throw new RangeError('No leaf at this ordinal for the given plate and beats');
  return columns;
}
