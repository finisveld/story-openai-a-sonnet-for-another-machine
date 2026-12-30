// Animated reflow of a fixed set of distinct glyphs sorted by selected labels.
const DIM = 0.18;

export function letterDrawer(items, groups, cols) {
  if (!Array.isArray(items) || !Array.isArray(groups)) {
    throw new TypeError('items and groups must be arrays');
  }
  if (!Number.isInteger(cols) || cols < 1) {
    throw new RangeError('cols must be a positive integer');
  }

  // Treat each string as one glyph, including any variation selectors.
  const all = new Set();
  for (const item of items) {
    if (typeof item !== 'string' || item.length === 0) {
      throw new TypeError('items must contain non-empty strings');
    }
    if (all.has(item)) throw new RangeError('items must be distinct');
    all.add(item);
  }

  function layout(members) {
    // Two write positions give a stable partition without reordering the result.
    let front = 0;
    let back = members.size;
    return items.map(item => {
      const selected = members.has(item);
      const slot = selected ? front++ : back++;
      return {
        x: slot % cols,
        y: Math.floor(slot / cols),
        opacity: selected ? 1 : DIM,
      };
    });
  }

  // Slot zero stores the all-glyph layout, addressed by group -1.
  const layouts = [layout(all)];
  for (const group of groups) {
    if (!Array.isArray(group)) throw new TypeError('Each group must be an array');
    const members = new Set(group);
    for (const item of members) {
      if (!all.has(item)) throw new RangeError('Group members must occur in items');
    }
    layouts.push(layout(members));
  }

  function getLayout(index) {
    if (!Number.isInteger(index) || index < -1 || index >= layouts.length - 1) {
      throw new RangeError('Invalid group index');
    }
    return layouts[index + 1];
  }

  function interpolate(start, end, t) {
    if (typeof t !== 'number' || Number.isNaN(t)) {
      throw new TypeError('Progress must be a number');
    }

    // Copy exact endpoints without exposing the snapshot or cached points.
    if (t <= 0 || t >= 1) {
      const points = t <= 0 ? start : end;
      return points.map(({ x, y, opacity }) => ({ x, y, opacity }));
    }

    // Cubic smoothstep is symmetric under time reversal and stops at both ends.
    const weight = t * t * (3 - 2 * t);
    const mix = (a, b) => a === b ? a : (1 - weight) * a + weight * b;

    return start.map((a, i) => {
      const b = end[i];
      return {
        x: mix(a.x, b.x),
        y: mix(a.y, b.y),
        opacity: mix(a.opacity, b.opacity),
      };
    });
  }

  function validateSnapshot(snapshot) {
    if (!Array.isArray(snapshot)) throw new TypeError('Snapshot must be an array');
    if (snapshot.length !== layouts[0].length) {
      throw new RangeError('Snapshot must contain one point per item');
    }
    // Check every index, including holes, even at clamped progress boundaries.
    for (let i = 0; i < snapshot.length; i++) {
      const point = snapshot[i];
      if (point === null || typeof point !== 'object' ||
          !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
          !Number.isFinite(point.opacity)) {
        throw new TypeError(`Snapshot point ${i} requires finite x, y and opacity`);
      }
      if (point.opacity < 0 || point.opacity > 1) {
        throw new RangeError(`Snapshot opacity at ${i} must be between 0 and 1`);
      }
    }
  }

  function frame(from, to, t) {
    return interpolate(getLayout(from), getLayout(to), t);
  }

  // Keep the last rendered snapshot fixed for the entire redirected transition.
  frame.resume = function resume(snapshot, to, t) {
    const end = getLayout(to);
    validateSnapshot(snapshot);
    return interpolate(snapshot, end, t);
  };

  // Both endpoints may be in-between frames, indexed in the original item order.
  frame.blend = function blend(startSnapshot, endSnapshot, t) {
    validateSnapshot(startSnapshot);
    validateSnapshot(endSnapshot);
    return interpolate(startSnapshot, endSnapshot, t);
  };

  return frame;
}
