// Background score dynamics for a long-form scrolling reader.

/**
 * Sample a live gain transition, independent of the scroll track and mute state.
 * All inputs must be finite numbers; gains must be in [0, 1] and duration >= 0.
 * Elapsed time is clamped to the fade interval. Zero duration selects the target.
 */
export function fadeGain(from, to, elapsedMs, durationMs = 240) {
  if (!Number.isFinite(from) || !Number.isFinite(to) ||
      !Number.isFinite(elapsedMs) || !Number.isFinite(durationMs)) {
    throw new TypeError('Gains and times must be finite numbers');
  }
  if (from < 0 || from > 1 || to < 0 || to > 1) {
    throw new RangeError('Both gains must be in [0, 1]');
  }
  if (durationMs < 0) throw new RangeError('durationMs must be nonnegative');
  if (elapsedMs >= durationMs || durationMs === 0) return to;
  if (elapsedMs <= 0 || from === to) return from;

  // Cubic smoothstep has zero slope at both ends. Evaluate from the nearer
  // endpoint to avoid cancellation when fading down to silence.
  const remainingMs = durationMs - elapsedMs;
  const t = Math.min(elapsedMs, remainingMs) / durationMs;
  const weight = t * t * (3 - 2 * t);
  return elapsedMs <= remainingMs
    ? from + (to - from) * weight
    : to + (from - to) * weight;
}

/**
 * Fade in to a live gain using a millisecond clock and one-shot frame requests.
 * start() writes synchronously; stop() leaves the last written gain untouched.
 */
export function createScoreRise({ write, target, request, cancel, now }, durationMs = 420) {
  let current = null;

  function stop() {
    const run = current;
    current = null;
    if (run && run.frame !== null) cancel(run.frame);
  }

  function start() {
    stop();
    const run = { frame: null };
    current = run;
    let startedAt;

    function tick() {
      // A cancelled frame may already be dequeued when a new run starts.
      if (current !== run) return;
      run.frame = null;
      try {
        const time = now();
        startedAt ??= time;
        const elapsed = time - startedAt;
        const gain = fadeGain(0, target(), elapsed, durationMs);
        // Either callback can synchronously stop or restart the rise.
        if (current !== run) return;
        write(gain);
        if (current !== run) return;
        if (elapsed >= durationMs) current = null;
        else run.frame = request(tick);
      } catch (error) {
        if (current === run) current = null;
        throw error;
      }
    }

    tick();
  }

  return { start, stop, active: () => current !== null };
}

// Compute a / (a + b) without overflowing the sum of two large spans.
function widthShare(a, b) {
  if (a > b) return 1 / (1 + b / a);
  const ratio = a / b;
  return ratio / (1 + ratio);
}

// Limit the one-sided endpoint estimate to preserve the first segment's shape.
function endpointSlope(h0, h1, d0, d1) {
  const slope = d0 + widthShare(h0, h1) * (d0 - d1);
  if (Math.sign(slope) !== Math.sign(d0)) return 0;
  return Math.abs(slope) > 3 * Math.abs(d0) ? 3 * d0 : slope;
}

// Fall back to a horizontal tangent if the span or slope exceeds numeric range.
function localTangent(width, slope) {
  const tangent = width * slope;
  return Number.isFinite(tangent) ? tangent : 0;
}

function prepareCubics(knots) {
  const last = knots.length - 1;
  if (last === 0) return;
  if (last === 1) {
    // With only two knots the interpolant is a straight line.
    knots[0].c = knots[1].gain - knots[0].gain;
    return;
  }

  const widths = new Float64Array(last);
  const secants = new Float64Array(last);
  const slopes = new Float64Array(knots.length);
  for (let i = 0; i < last; i++) {
    widths[i] = knots[i + 1].y - knots[i].y;
    secants[i] = (knots[i + 1].gain - knots[i].gain) / widths[i];
  }

  slopes[0] = endpointSlope(widths[0], widths[1], secants[0], secants[1]);
  slopes[last] = endpointSlope(
    widths[last - 1], widths[last - 2], secants[last - 1], secants[last - 2],
  );
  for (let i = 1; i < last; i++) {
    const left = secants[i - 1];
    const right = secants[i];
    // Keep the shared tangent zero at turns and on both sides of a plateau.
    if (left === 0 || right === 0 || Math.sign(left) !== Math.sign(right)) continue;

    // PCHIP harmonic mean with normalized weights for unevenly spaced knots.
    const w = (2 - widthShare(widths[i - 1], widths[i])) / 3;
    slopes[i] = Math.abs(left) <= Math.abs(right)
      ? left / (w + (1 - w) * (left / right))
      : right / (1 - w + w * (right / left));
  }

  // Store each Hermite cubic in powers of the local coordinate t in [0, 1].
  for (let i = 0; i < last; i++) {
    const knot = knots[i];
    const delta = knots[i + 1].gain - knot.gain;
    const start = localTangent(widths[i], slopes[i]);
    const end = localTangent(widths[i], slopes[i + 1]);
    knot.a = start + end - 2 * delta;
    knot.b = 3 * delta - 2 * start - end;
    knot.c = start;
  }
}

/** Snapshot ordered gain points and return an allocation-free sampler. */
export function createGainTrack(points) {
  if (!Array.isArray(points)) throw new TypeError('Expected an array of gain points');
  if (points.length === 0) throw new RangeError('At least one gain point is required');

  const knots = new Array(points.length);
  for (let i = 0; i < points.length; i++) {
    const { y, gain } = points[i] ?? {};
    if (!Number.isFinite(y) || !Number.isFinite(gain)) {
      throw new TypeError('Each point must have finite numeric y and gain values');
    }
    if (i > 0 && y <= knots[i - 1].y) throw new RangeError('y must be strictly increasing');
    if (gain < 0 || gain > 1) throw new RangeError('gain must be in [0, 1]');
    knots[i] = { y, gain, a: 0, b: 0, c: 0 };
  }
  prepareCubics(knots);

  const last = knots.length - 1;
  return function gainAt(y) {
    if (last === 0 || y <= knots[0].y) return knots[0].gain;
    if (y >= knots[last].y) return knots[last].gain;

    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (y < knots[mid].y) hi = mid;
      else lo = mid;
    }

    const left = knots[lo];
    const right = knots[hi];
    if (y === left.y || left.gain === right.gain) return left.gain;
    const width = right.y - left.y;
    const t = Number.isFinite(width)
      ? (y - left.y) / width
      : (y / 2 - left.y / 2) / (right.y / 2 - left.y / 2);
    const gain = ((left.a * t + left.b) * t + left.c) * t + left.gain;
    // Guard against roundoff at the segment limits.
    return left.gain < right.gain
      ? Math.max(left.gain, Math.min(right.gain, gain))
      : Math.max(right.gain, Math.min(left.gain, gain));
  };
}
