// Printed calendar numerals occupy four vertical columns. Each cell is one em high.
const PLACES = [1000, 100, 10, 1];

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

// Like min(t, length - t), but a seek and its mirror round the same way.
function edgeDistance(t, length) {
  return length - Math.max(t, length - t);
}

function positionAt(from, to, progress) {
  if (typeof progress !== 'number' || Number.isNaN(progress)) {
    throw new TypeError('Progress must be a number');
  }
  if (progress <= 0) return from;
  if (progress >= 1) return to;

  // Apply cubic smoothstep once to the whole roll, measured from the nearer end.
  const shift = (to - from) * smoothstep(edgeDistance(progress, 1));
  const position = progress <= 0.5 ? from + shift : to - shift;

  // Remove floating-point noise only at digit changes and year rounding ties.
  const boundary = Math.round(position * 2) / 2;
  const tolerance = 4 * Number.EPSILON * Math.max(from, to);
  return Math.abs(position - boundary) <= tolerance ? boundary : position;
}

/**
 * Sample a four-place year (thousands first). `year` is the nearest integer;
 * the glyphs always use the lower and upper neighbors, even when rewinding.
 *
 * Keep the paper on the stationary parent. Each cell contains one track with
 * two spans, current above next. Set --offset to the unitless column offset.
 * .year-cell { display: inline-block; width: 1ch; height: 1em; overflow: hidden;
 *              line-height: 1; text-align: center; font-variant-numeric: tabular-nums; }
 * .year-track { display: block; transition: none;
 *               transform: translateY(calc(-1em * var(--offset, 0))); }
 * .year-track > span { display: block; height: 1em; }
 */
export function createYearReel(from, to) {
  for (const year of [from, to]) {
    if (!Number.isInteger(year) || year < 0 || year > 9999) {
      throw new RangeError('Year must be an integer from 0000 to 9999');
    }
  }

  return (progress) => {
    const position = positionAt(from, to, progress);
    const lower = Math.floor(position);
    const upper = Math.ceil(position);
    const offset = position - lower;
    const columns = PLACES.map((place) => {
      const current = Math.floor(lower / place) % 10;
      const next = Math.floor(upper / place) % 10;
      return { current, next, offset: current === next ? 0 : offset };
    });
    return { year: Math.round(position), columns };
  };
}

/**
 * Sample at an absolute time in ms. durationMs includes both holdMs pauses.
 * Titles fade over the first and last quarters of the roll, leaving its middle
 * half to the numerals. The title timing also applies when the years are equal.
 */
export function createYearShot(from, to, { durationMs, holdMs } = {}) {
  const reel = createYearReel(from, to);
  if (!Number.isFinite(durationMs) || !Number.isFinite(holdMs)) {
    throw new TypeError('durationMs and holdMs must be finite numbers');
  }
  const rollMs = durationMs - 2 * holdMs;
  if (holdMs < 0 || rollMs <= 0) {
    throw new RangeError('Expected holdMs >= 0 and durationMs > 2 * holdMs');
  }

  return (timeMs) => {
    if (!Number.isFinite(timeMs)) {
      throw new TypeError('timeMs must be a finite number');
    }

    // Fold the timeline at its midpoint. Both holds and out-of-range seeks
    // give zero distance into the roll. Only the reel eases the digits.
    const firstHalf = timeMs <= durationMs / 2;
    const elapsed = edgeDistance(timeMs, durationMs) - holdMs;
    const fraction = Math.max(0, elapsed / rollMs);
    const opacity = smoothstep(Math.max(0, 1 - 4 * fraction));
    return {
      ...reel(firstHalf ? fraction : 1 - fraction),
      fromOpacity: firstHalf ? opacity : 0,
      toOpacity: firstHalf ? 0 : opacity,
    };
  };
}

export function yearAt(from, to, progress) {
  return createYearReel(from, to)(progress).year;
}
