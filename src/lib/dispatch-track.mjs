// Map non-uniform document stops to a real-time interval.

function snapshot(values, name) {
  if (!Array.isArray(values)) throw new TypeError(`${name} must be an array`);

  const copy = [...values];
  for (let i = 0; i < copy.length; i++) {
    if (!Number.isFinite(copy[i])) {
      throw new TypeError(`${name}[${i}] must be a finite number`);
    }
    if (i > 0 && copy[i] <= copy[i - 1]) {
      throw new RangeError(`${name} must be strictly increasing`);
    }
  }
  return copy;
}

// Both directions clamp at the ends and return stored knot values exactly.
function lookup(input, output, value, between) {
  if (!Number.isFinite(value)) throw new TypeError('Expected a finite number');

  let lo = 0;
  let hi = input.length - 1;
  if (value <= input[lo]) return output[lo];
  if (value >= input[hi]) return output[hi];

  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (value === input[mid]) return output[mid];
    if (value < input[mid]) hi = mid;
    else lo = mid;
  }
  return between(lo, value);
}

// Store the shared PCHIP velocity as a multiple of each segment's secant.
// Scaling each axis separately keeps the weights and cross products bounded
// even when forming the physical velocities would overflow or underflow.
function joinSegments(left, right) {
  const timeScale = Math.max(left.duration, right.duration);
  const distanceScale = Math.max(left.distance, right.distance);
  const a = left.duration / timeScale;
  const b = right.duration / timeScale;
  const w1 = 2 * b + a;
  const w2 = b + 2 * a;

  // p : q is the ratio of the right secant to the left secant. These
  // factors cancel the divisions in the weighted harmonic mean.
  const p = a * (right.distance / distanceScale);
  const q = b * (left.distance / distanceScale);
  const denominator = w1 * p + w2 * q;
  if (denominator === 0) throw new RangeError('Segment ratios are too small to represent');
  left.end = ((w1 + w2) * p) / denominator;
  right.start = ((w1 + w2) * q) / denominator;
}

export function createDispatchTrack(positions, times) {
  const y = snapshot(positions, 'positions');
  const t = snapshot(times, 'times');
  if (y.length !== t.length || t.length < 2) {
    throw new RangeError('positions and times must have the same length of at least two');
  }

  // The two outer tangents stay zero to join the constant extensions.
  const segments = [];
  for (let i = 0; i < t.length - 1; i++) {
    const duration = t[i + 1] - t[i];
    const distance = y[i + 1] - y[i];
    if (!Number.isFinite(duration) || !Number.isFinite(distance)) {
      throw new RangeError(`Segment ${i} exceeds the finite numeric range`);
    }
    const segment = { duration, distance, start: 0, end: 0 };
    if (i > 0) joinSegments(segments[i - 1], segment);
    segments.push(segment);
  }

  function positionIn(i, seconds) {
    const { duration, distance, start, end } = segments[i];
    const u = (seconds - t[i]) / duration;
    const v = (t[i + 1] - seconds) / duration;

    // The normalized tangents lie in [0, 3]. Group the Hermite terms
    // into nonnegative contributions relative to the nearer endpoint.
    if (u <= v) {
      const part = u * (u * (u + (3 - end) * v) + start * v * v);
      return y[i] + distance * part;
    }
    const rest = v * (v * (v + (3 - start) * u) + end * u * u);
    return y[i + 1] - distance * rest;
  }

  function secondsIn(i, position) {
    let lo = t[i];
    let hi = t[i + 1];
    let lowPosition = y[i];
    let highPosition = y[i + 1];
    // Bisect in seconds, not by position tolerance: even a tiny position
    // residual can represent a long time on a nearly stationary segment.
    let mid = lo + (hi - lo) / 2;
    while (lo < mid && mid < hi) {
      const value = positionIn(i, mid);
      if (value === position) return mid;
      if (value < position) {
        lo = mid;
        lowPosition = value;
      } else {
        hi = mid;
        highPosition = value;
      }
      mid = lo + (hi - lo) / 2;
    }
    // No representable time remains inside the bracket.
    return position - lowPosition <= highPosition - position ? lo : hi;
  }

  return {
    positionAt(seconds) {
      return lookup(t, y, seconds, positionIn);
    },
    secondsAt(position) {
      return lookup(y, t, position, secondsIn);
    },
  };
}
