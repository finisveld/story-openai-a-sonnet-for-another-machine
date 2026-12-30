function requireFinite(value, name) {
  if (!Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
}

function audibleGaps(durationMs, intervals) {
  if (!Array.isArray(intervals)) {
    throw new TypeError('intervals must be an array');
  }

  const sorted = [];
  for (let i = 0; i < intervals.length; i++) {
    const interval = intervals[i];
    if (interval === null || typeof interval !== 'object' || Array.isArray(interval)) {
      throw new TypeError(`intervals[${i}] must be an object with start and end`);
    }
    const { start, end } = interval;
    requireFinite(start, `intervals[${i}].start`);
    requireFinite(end, `intervals[${i}].end`);
    if (start < 0 || start >= end || end > durationMs) {
      throw new RangeError(`intervals[${i}] must satisfy 0 <= start < end <= durationMs`);
    }
    sorted.push({ start, end });
  }
  sorted.sort((a, b) => a.start - b.start);

  // Keep only the complement of the silence union. Touching or nested
  // intervals advance the same boundary without creating a new gap.
  const gaps = [];
  let left = 0;
  for (const { start, end } of sorted) {
    if (left < start) gaps.push({ start: left, end: start });
    left = Math.max(left, end);
  }
  if (left < durationMs) gaps.push({ start: left, end: durationMs });
  return gaps;
}

function halfCosine(distance, fadeMs) {
  if (distance >= fadeMs) return 1;
  return 0.5 * (1 - Math.cos(Math.PI * (distance / fadeMs)));
}

// Return a gain sampler for a looping bed with planned silences.
// All times are finite milliseconds. The clip [0, durationMs) and each
// silence [start, end) are half-open, including when fadeMs is zero.
export function quietSpace(durationMs, intervals, fadeMs) {
  requireFinite(durationMs, 'durationMs');
  requireFinite(fadeMs, 'fadeMs');
  if (durationMs <= 0) throw new RangeError('durationMs must be positive');
  if (fadeMs < 0) throw new RangeError('fadeMs must be nonnegative');
  const gaps = audibleGaps(durationMs, intervals);

  return function at(ms) {
    requireFinite(ms, 'ms');
    if (ms < 0 || ms >= durationMs) return 0;

    let lo = 0;
    let hi = gaps.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const { start, end } = gaps[mid];
      if (ms < start) {
        hi = mid;
      } else if (ms >= end) {
        lo = mid + 1;
      } else {
        if (fadeMs === 0) return 1;
        // Multiplication keeps the slope continuous where the fades overlap.
        return halfCosine(ms - start, fadeMs) * halfCosine(end - ms, fadeMs);
      }
    }
    return 0;
  };
}

function prepareCycle(loop, overlap) {
  if (!(loop instanceof Float32Array)) {
    throw new TypeError('loop must be an interleaved stereo Float32Array');
  }
  if (loop.length === 0 || loop.length % 2 !== 0) {
    throw new RangeError('loop must contain complete stereo frames');
  }
  const period = loop.length / 2 - overlap;
  if (overlap > period) throw new RangeError('crossfade exceeds half the loop');
  if (!loop.every(Number.isFinite)) throw new TypeError('loop samples must be finite');

  // Phase zero starts on the tail. Overlap the head once per period, then
  // play the untouched middle. Keep the sum in double precision until gain
  // and clipping: two finite Float32 samples can overflow a Float32 sum.
  const seam = new Float64Array(2 * overlap);
  for (let k = 0; k < overlap; k++) {
    const angle = (k / overlap) * (Math.PI / 2);
    const incoming = Math.sin(angle);
    const outgoing = Math.cos(angle);
    const head = 2 * k;
    const tail = 2 * (period + k);
    seam[head] = loop[tail] * outgoing + loop[head] * incoming;
    seam[head + 1] = loop[tail + 1] * outgoing + loop[head + 1] * incoming;
  }
  const body = loop.slice(2 * overlap, 2 * period);
  return { period, seam, body };
}

function clip(value) {
  return Math.max(-1, Math.min(1, value));
}

// originFrames shifts only the loop. Sample ranges, the envelope and levelAt
// use time local to the selection. For repeatable seeks, levelAt must be pure.
export function mixBed(loop, rate, durationMs, intervals, fadeMs, crossfadeMs, levelAt, originFrames = 0) {
  if (!Number.isSafeInteger(rate) || rate <= 0) {
    throw new RangeError('rate must be a positive safe integer');
  }
  if (!Number.isSafeInteger(originFrames) || originFrames < 0) {
    throw new RangeError('originFrames must be a nonnegative safe integer');
  }
  if (typeof levelAt !== 'function') throw new TypeError('levelAt must be a function');
  requireFinite(crossfadeMs, 'crossfadeMs');
  if (crossfadeMs < 0) throw new RangeError('crossfadeMs must be nonnegative');

  const envelope = quietSpace(durationMs, intervals, fadeMs);
  const total = Math.floor(durationMs * rate / 1000);
  if (!Number.isSafeInteger(total) || total < 1) {
    throw new RangeError('duration must yield a positive safe number of whole frames');
  }
  const overlap = Math.round(crossfadeMs * rate / 1000);
  const { period, seam, body } = prepareCycle(loop, overlap);
  const originPhase = originFrames % period;

  return function sample(start, count) {
    if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(count) ||
        count <= 0 || start > total - count) {
      throw new RangeError('expected a nonempty range of whole frames within the clip');
    }

    // Reduce both offsets before adding: originFrames + start may not be safe.
    const firstPhase = (originPhase + (start % period)) % period;
    const out = new Float32Array(2 * count);
    for (let i = 0; i < count; i++) {
      const frame = start + i;
      const ms = frame * 1000 / rate;
      const level = levelAt(ms);
      requireFinite(level, 'levelAt(ms)');
      if (level < 0) throw new RangeError('levelAt(ms) must be nonnegative');
      const gain = envelope(ms) * level;
      if (gain === 0) continue;

      const phase = (firstPhase + i) % period;
      const inSeam = phase < overlap;
      const source = inSeam ? seam : body;
      const index = 2 * (inSeam ? phase : phase - overlap);
      out[2 * i] = clip(source[index] * gain);
      out[2 * i + 1] = clip(source[index + 1] * gain);
    }
    return out;
  };
}
