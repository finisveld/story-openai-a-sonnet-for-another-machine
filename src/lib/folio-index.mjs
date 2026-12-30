// Long-form reader. Separate real content from the sticky travel of a shot.
export function pageRatio(y, height) { return y / height; }

// Store the same normalized boundaries for both directions. In particular,
// multiplying a chapter's progress back by the total can round it down.
function indexProgress(points) {
  const largest = points.reduce((max, point) => Math.max(max, point.weight), 0);
  const scale = largest > Number.MAX_VALUE / points.length ? largest : 1;
  let total = 0;
  for (const point of points) {
    point.progress = total;
    total += point.weight / scale;
  }

  let previous = -1;
  for (const point of points) {
    point.progress /= total;
    if (!(point.progress > previous)) {
      throw new RangeError('Weights must give each section a distinct progress interval');
    }
    previous = point.progress;
  }
}

// The last point closes the search interval but cannot itself be selected.
function sectionAt(points, key, value) {
  if (!Number.isFinite(value)) throw new TypeError(`${key} must be finite`);
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (points[mid][key] <= value) lo = mid;
    else hi = mid;
  }
  return lo;
}

function fractionOf(value, start, end) {
  if (value <= start) return 0;
  if (value >= end) return 1;
  return (value - start) / (end - start);
}

function interpolate(start, end, fraction) {
  if (fraction === 1) return end;
  return start + (end - start) * fraction;
}

// Shared validation and snapshot for both document and scroll coordinates.
function indexStops(stops) {
  if (!Array.isArray(stops)) throw new TypeError('Expected an array of stops');
  if (stops.length < 2) throw new RangeError('Expected a chapter and an end marker');

  const tops = new Map();
  const points = [];
  for (let i = 0; i < stops.length; i++) {
    if (!Object.hasOwn(stops, i)) throw new TypeError(`Missing stop at index ${i}`);
    const stop = stops[i];
    if (!stop || typeof stop !== 'object') throw new TypeError(`Invalid stop at index ${i}`);
    const { id, top, weight = 1 } = stop;
    if (typeof id !== 'string' || !id.trim()) throw new TypeError(`Invalid id at index ${i}`);
    if (tops.has(id)) throw new RangeError(`Duplicate stop id: ${id}`);
    if (!Number.isFinite(top)) throw new TypeError(`Non-finite top for ${id}`);

    const terminal = i === stops.length - 1;
    if (!terminal && (!Number.isFinite(weight) || weight <= 0)) {
      throw new RangeError(`Expected a positive finite weight for ${id}`);
    }

    const previous = points[points.length - 1];
    if (previous) {
      const distance = top - previous.top;
      if (terminal && distance <= 0) {
        throw new RangeError('The end marker must be strictly after every chapter');
      }
      if (distance < 0 || !Number.isFinite(distance)) {
        throw new RangeError('Stops must be in document order with finite distances');
      }
      if (distance === 0) points.pop();
    }
    tops.set(id, top);
    points.push({ id: terminal ? null : id, top, weight: terminal ? 0 : weight });
  }
  indexProgress(points);
  return { tops, points };
}

/**
 * Convert document measurements (last top = document height) to new stops for
 * createFolioIndex (last top = maximum scroll). Always use fresh measurements,
 * not a previous projection, when the viewport changes.
 * A page that fits in the viewport has no invertible scroll range: RangeError.
 * The host can show it as complete and skip scroll navigation in that case.
 * @param {Array<{id: string, top: number, weight?: number}>} stops
 * @param {number} viewportHeight
 */
export function reachableStops(stops, viewportHeight) {
  if (!Number.isFinite(viewportHeight)) throw new TypeError('Viewport height must be finite');
  if (viewportHeight <= 0) throw new RangeError('Viewport height must be positive');

  const { points } = indexStops(stops);
  if (points[0].top < 0) throw new RangeError('Document tops must be non-negative');
  const height = points.at(-1).top;
  const lastTop = points.at(-2).top;
  const limit = height - viewportHeight;
  if (limit <= 0) throw new RangeError('Document must be taller than the viewport');

  // With at least half a screen of travel left, only the marker moves.
  // Otherwise map [pivot, height] linearly onto the last screen of scrolling.
  const pivot = limit - lastTop >= viewportHeight / 2
    ? lastTop
    : Math.max(0, limit - viewportHeight);

  const result = [];
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    const top = stop.top <= pivot ? stop.top
      : interpolate(pivot, limit, fractionOf(stop.top, pivot, height));
    // Never let rounding merge distinct chapters or erase the last interval.
    if (i > 0 && stop.top !== stops[i - 1].top && top <= result[i - 1].top) {
      throw new RangeError('Projected stops are too close to distinguish');
    }
    result.push({ ...stop, top });
  }
  return result;
}

/**
 * Snapshot a dense array of stops in document order. The final stop must be
 * the reachable scroll limit strictly after every chapter (see reachableStops).
 * Its id is searchable but its weight is ignored. Chapter weights default to 1.
 * Equal chapter tops keep all ids for topOf; only the last has reading space.
 * Rebuild after measuring a new layout. O(n) build, O(log n) locate/at.
 * @param {Array<{id: string, top: number, weight?: number}>} stops
 */
export function createFolioIndex(stops) {
  const { tops, points } = indexStops(stops);
  return {
    locate(y) {
      const i = sectionAt(points, 'top', y);
      const start = points[i];
      const end = points[i + 1];
      const fraction = fractionOf(y, start.top, end.top);
      return {
        id: start.id,
        previous: points[i - 1]?.id ?? null,
        next: end.id,
        fraction,
        progress: interpolate(start.progress, end.progress, fraction),
      };
    },

    at(progress) {
      const i = sectionAt(points, 'progress', progress);
      const start = points[i];
      const end = points[i + 1];
      const fraction = fractionOf(progress, start.progress, end.progress);
      return interpolate(start.top, end.top, fraction);
    },

    topOf(id) {
      return tops.get(id) ?? null;
    },
  };
}
