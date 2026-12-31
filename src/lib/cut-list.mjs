// Offline film and still-frame capture need deterministic seeking.
// Shot entries refer to stable anchors or progress in individual scenes.

const MAX_SAFE_FRAME = Number.MAX_SAFE_INTEGER;
const SECOND_TOLERANCE_ULPS = 8;

function assertFiniteNumber(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
}

function assertProgress(value, name) {
  assertFiniteNumber(value, name);
  if (value < 0 || value > 1) {
    throw new RangeError(`${name} must be between 0 and 1`);
  }
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function progressAt(localFrame, frameCount, from, to, ease) {
  // A one-frame shot has a beginning but no interval over which to travel.
  // Sampling it at t=0 is deterministic and avoids a 0/0 calculation.
  if (frameCount === 1 || localFrame === 0) return from;
  if (localFrame === frameCount - 1) return to;

  const t = localFrame / (frameCount - 1);
  const eased = ease === 'smooth' ? smoothstep(t) : t;
  return from + (to - from) * eased;
}

function normaliseShot(shot, index) {
  if (shot === null || typeof shot !== 'object' || Array.isArray(shot)) {
    throw new TypeError(`shot ${index} must be an object`);
  }
  if (typeof shot.id !== 'string') {
    throw new TypeError(`shot ${index}.id must be a string`);
  }
  if (!Number.isSafeInteger(shot.frames) || shot.frames <= 0) {
    throw new RangeError(`shot ${index}.frames must be a positive integer`);
  }

  const from = shot.from === undefined ? 0 : shot.from;
  const to = shot.to === undefined ? 1 : shot.to;
  assertProgress(from, `shot ${index}.from`);
  assertProgress(to, `shot ${index}.to`);

  const ease = shot.ease === undefined ? 'linear' : shot.ease;
  if (ease !== 'linear' && ease !== 'smooth') {
    throw new RangeError(`shot ${index}.ease must be linear or smooth`);
  }

  return {id: shot.id, frames: shot.frames, from, to, ease};
}

// Find the rightmost start <= value. An exact boundary belongs to the new interval.
function indexAtOrBefore(starts, value) {
  let low = 0;
  let high = starts.length;
  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    if (starts[middle] <= value) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

function frameForSeconds(seconds, fps, totalFrames) {
  const scaled = seconds * fps;
  const nearest = Math.round(scaled);
  const tolerance = Number.EPSILON * Math.max(1, Math.abs(scaled)) * SECOND_TOLERANCE_ULPS;

  // Multiplication such as (1 / 29.97) * 29.97 can be one ulp below the
  // intended boundary.  Recognise only a very small neighbourhood of an
  // integer; values genuinely inside a frame still use floor semantics.
  const frame = Math.abs(scaled - nearest) <= tolerance
    ? nearest
    : Math.floor(scaled);

  // The end of a finite sequence is a useful seek position, but is not an
  // additional frame.  Map duration to the final frame rather than exposing
  // a phantom frame at totalFrames.
  return frame >= totalFrames ? totalFrames - 1 : frame;
}

/**
 * Compile a frame-addressable cut list.
 *
 * `frames` is the number of output frames in each shot.  `from` and `to` are
 * normalised source progress values and are interpolated over local frames,
 * including both endpoints.  Thus local frame 0 is `from`, and the final
 * local frame is `to`; a one-frame shot samples `from`.  A reversed range is
 * valid, and equal endpoints produce a hold.
 *
 * `at(frame)` accepts a zero-based output frame in [0, frames - 1].
 * `atSeconds(seconds)` uses floor-to-frame playback semantics and also accepts
 * exactly `duration`, which resolves to the final output frame.  Both methods
 * are stateless, so they can be used for sequential playback or random seeks.
 * `ranges()` returns a fresh lazy iterator.  It yields `{start, frames, id,
 * progress}` runs; moving samples normally have one frame, while exact holds
 * are emitted as one run and equal samples at shot boundaries are merged.
 */
export function compileCut(shots, fps) {
  if (!Array.isArray(shots)) {
    throw new TypeError('shots must be an array');
  }
  assertFiniteNumber(fps, 'fps');
  if (fps <= 0) {
    throw new RangeError('fps must be greater than 0');
  }

  const normalised = [];
  const starts = [];
  let totalFrames = 0;
  for (let index = 0; index < shots.length; index += 1) {
    const shot = normaliseShot(shots[index], index);
    starts.push(totalFrames);
    totalFrames += shot.frames;
    if (totalFrames > MAX_SAFE_FRAME) {
      throw new RangeError('total frame count exceeds Number.MAX_SAFE_INTEGER');
    }
    normalised.push(shot);
  }

  const duration = totalFrames / fps;
  if (!Number.isFinite(duration)) {
    throw new RangeError('duration is outside the finite number range');
  }

  function at(frame) {
    if (!Number.isSafeInteger(frame)) {
      throw new TypeError('frame must be a safe integer');
    }
    if (frame < 0 || frame >= totalFrames) {
      throw new RangeError(`frame must be between 0 and ${totalFrames - 1}`);
    }

    const index = indexAtOrBefore(starts, frame);
    const shot = normalised[index];
    const localFrame = frame - starts[index];
    return {
      id: shot.id,
      progress: progressAt(localFrame, shot.frames, shot.from, shot.to, shot.ease),
      frame,
      localFrame,
      index
    };
  }

  function atSeconds(seconds) {
    assertFiniteNumber(seconds, 'seconds');
    if (seconds < 0 || seconds > duration) {
      throw new RangeError(`seconds must be between 0 and ${duration}`);
    }
    if (totalFrames === 0) {
      throw new RangeError('cannot seek an empty cut');
    }
    return at(frameForSeconds(seconds, fps, totalFrames));
  }

  /**
   * Yield contiguous runs of exactly equal samples.  A static shot is emitted
   * in one step, rather than asking at() for every frame; moving shots are
   * sampled at their natural frame boundaries.  `pending` is deliberately
   * local to this generator so separate ranges() calls can be interleaved.
   */
  function* ranges() {
    let pending = null;

    const append = (start, frameCount, id, progress) => {
      if (pending !== null
        && pending.start + pending.frames === start
        && pending.id === id
        && pending.progress === progress) {
        pending.frames += frameCount;
        return null;
      }

      const finished = pending;
      pending = {start, frames: frameCount, id, progress};
      return finished;
    };

    for (let index = 0; index < normalised.length; index += 1) {
      const shot = normalised[index];
      const start = starts[index];

      // Equal endpoints, and a one-frame shot, have one exact sample for the
      // whole shot.  This is the important fast path for multi-million-frame
      // holds: no frame-sized loop or temporary array is created.
      if (shot.frames === 1 || shot.from === shot.to) {
        const finished = append(start, shot.frames, shot.id, shot.from);
        if (finished !== null) yield finished;
        continue;
      }

      // A moving shot is intentionally represented by natural frame samples.
      // append() still coalesces any exact repeated floating-point sample and
      // can join the first/last sample to a neighbouring shot.
      for (let localFrame = 0; localFrame < shot.frames; localFrame += 1) {
        const progress = progressAt(
          localFrame, shot.frames, shot.from, shot.to, shot.ease
        );
        const finished = append(start + localFrame, 1, shot.id, progress);
        if (finished !== null) yield finished;
      }
    }

    if (pending !== null) yield pending;
  }

  return {frames: totalFrames, duration, at, atSeconds, ranges};
}

// Kept as a small standalone helper for callers that only need an ordinary
// full-shot sample.  Unlike the old frame/frames ratio, the final discrete
// frame now reaches progress 1 and a one-frame shot remains well-defined.
export function sampleShot(shot, frame) {
  if (shot === null || typeof shot !== 'object') {
    throw new TypeError('shot must be an object');
  }
  if (!Number.isSafeInteger(shot.frames) || shot.frames <= 0) {
    throw new RangeError('shot.frames must be a positive integer');
  }
  if (!Number.isSafeInteger(frame) || frame < 0 || frame >= shot.frames) {
    throw new RangeError(`frame must be between 0 and ${shot.frames - 1}`);
  }
  return {
    id: shot.id,
    progress: progressAt(frame, shot.frames, 0, 1, 'linear')
  };
}

// PCHIP: share a duration-weighted harmonic mean of the two secant speeds.
// Store it in each leg's own units (velocity / secant), not as a common
// progress slope. Zero slopes at both ends give the original smoothstep.
function flowSlopes(positions, arrivals, departures, flows) {
  const startSlopes = new Float64Array(flows.length);
  const endSlopes = new Float64Array(flows.length);
  for (let i = 1; i < flows.length; i += 1) {
    if (!flows[i - 1] || !flows[i] || arrivals[i] !== departures[i]) continue;

    const leftMs = arrivals[i] - departures[i - 1];
    const rightMs = arrivals[i + 1] - departures[i];
    const leftSpeed = (positions[i] - positions[i - 1]) / leftMs;
    const rightSpeed = (positions[i + 1] - positions[i]) / rightMs;
    const scale = Math.max(leftSpeed, rightSpeed);
    const left = leftSpeed / scale;
    const right = rightSpeed / scale;
    // An overflowing span/speed or an underflowing ratio cannot represent
    // a shared velocity reliably. Leave BOTH sides of just this join at rest.
    if (!(left > 0 && right > 0)) continue;

    // Weights (leftMs + 2*rightMs, 2*leftMs + rightMs) scaled to sum
    // to 3. With the larger speed scaled to 1, both slopes lie in [0, 3],
    // the monotone Hermite region, even for very unequal legs.
    const leftWeight = 1 + rightMs / (arrivals[i + 1] - departures[i - 1]);
    const factor = 3 / (leftWeight * right + (3 - leftWeight) * left);
    endSlopes[i - 1] = factor * right;
    startSlopes[i] = factor * left;
  }
  return {startSlopes, endSlopes};
}

function readingProgress(t, a, b) {
  if (a === 0 && b === 0) return smoothstep(t);
  // Bernstein form avoids cancellation and gives H(t,a,b) = 1-H(1-t,b,a).
  const u = 1 - t;
  return t * (a * u * u + t * ((3 - b) * u + t));
}

function inverseReadingProgress(p, a, b) {
  let low = 0;
  let high = 1;
  if (a === 0 && b === 0) {
    high = Math.sqrt(p); // smoothstep(t) >= t²
  } else if (p < 1 / 8) {
    // H >= t³, so here t < 1/2. Each nonnegative term also bounds
    // the root: H >= a*t/4 and H >= (3-b)*t²/2. Tighten the bracket
    // before bisection to keep relative precision for tiny offsets.
    high = Math.cbrt(p);
    if (a > 0) high = Math.min(high, 4 * p / a);
    if (b < 3) high = Math.min(high, Math.sqrt(2 * p / (3 - b)));
  }
  for (let i = 0; i < 54; i += 1) {
    const mid = (low + high) / 2;
    const value = readingProgress(mid, a, b);
    if (value === p) return mid;
    if (value < p) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * Snapshot a reading timeline in O(n) space and time. All queries clamp
 * to the timeline and use O(log n) lookup without storing playback state.
 * Holds are [arrival, departure); the final stop stays put. Progress is the
 * eased fraction of the distance. timeAt returns the first arrival at a stop,
 * not the end of its hold, including for the last stop.
 * resumeAt(y, previousMs, tolerance = 0.5) keeps the clamped playback time
 * if its unrounded position is within tolerance of the observed y (inclusive,
 * in y units). Otherwise it treats the change as a seek via timeAt(y).
 * `flow: true` marks the outgoing movement. Only two such movements
 * meeting at a zero-hold stop share a nonzero velocity there.
 */
export function createReadingCut(stops) {
  if (!Array.isArray(stops)) throw new TypeError('stops must be an array');
  if (stops.length < 2) throw new RangeError('at least two stops are required');

  const count = stops.length;
  const positions = new Float64Array(count);
  const arrivals = new Float64Array(count);
  const departures = new Float64Array(count);
  const flows = new Uint8Array(count - 1);
  let durationMs = 0;

  for (let i = 0; i < count; i += 1) {
    const stop = stops[i];
    if (stop === null || typeof stop !== 'object' || Array.isArray(stop)) {
      throw new TypeError(`stop ${i} must be an object`);
    }
    const {y, holdMs, travelMs} = stop;
    assertFiniteNumber(y, `stop ${i}.y`);
    assertFiniteNumber(holdMs, `stop ${i}.holdMs`);
    assertFiniteNumber(travelMs, `stop ${i}.travelMs`);
    if (i > 0 && y <= positions[i - 1]) {
      throw new RangeError(`stop ${i}.y must be strictly increasing`);
    }
    if (holdMs < 0) throw new RangeError(`stop ${i}.holdMs must be nonnegative`);
    if (i === count - 1) {
      if (travelMs !== 0) throw new RangeError('last stop.travelMs must be zero');
    } else if (travelMs <= 0) {
      throw new RangeError(`stop ${i}.travelMs must be positive`);
    }

    const departure = durationMs + holdMs;
    const end = departure + travelMs;
    // Reject overflow or a positive interval lost to timestamp rounding.
    if (!Number.isFinite(end) || (holdMs > 0 && departure === durationMs)
      || (travelMs > 0 && end === departure)) {
      throw new RangeError(`stop ${i} exceeds timeline precision`);
    }
    positions[i] = y;
    arrivals[i] = durationMs;
    departures[i] = departure;
    if (i < count - 1) flows[i] = stop.flow === true;
    durationMs = end;
  }

  const {startSlopes, endSlopes} = flowSlopes(positions, arrivals, departures, flows);
  // Timed artwork already eases its own strokes. Its scroll axis is time.
  for (let i=0;i<count-1;i++) {
    if(stops[i].linear) startSlopes[i]=endSlopes[i]=1;
  }

  function boundedTime(ms, name) {
    assertFiniteNumber(ms, name);
    return Math.max(0, Math.min(durationMs, ms));
  }

  function at(ms) {
    return sample(boundedTime(ms, 'ms'));
  }

  function sample(time) {
    const index = indexAtOrBefore(arrivals, time);
    const from = positions[index];
    const start = departures[index];
    if (index === count - 1 || time < start) {
      return {y: from, index, holding: true, progress: 0};
    }

    const end = arrivals[index + 1];
    const to = positions[index + 1];
    // Measure from the nearer end in time, swapping slopes when reversed
    // so small offsets aren't rounded away by subtraction.
    const elapsed = time - start;
    const remaining = end - time;
    const t = Math.min(elapsed, remaining) / (end - start);
    const offset = elapsed <= remaining
      ? readingProgress(t, startSlopes[index], endSlopes[index])
      : readingProgress(t, endSlopes[index], startSlopes[index]);
    const progress = elapsed <= remaining ? offset : 1 - offset;
    const span = to - from;
    let y;
    if (Number.isFinite(span)) {
      y = elapsed <= remaining ? from + span * offset : to - span * offset;
    } else {
      // Opposite finite coordinates can have an infinite difference.
      y = from * (1 - progress) + to * progress;
    }
    return {y, index, holding: false, progress};
  }

  function timeAt(y) {
    assertFiniteNumber(y, 'y');
    y = Math.max(positions[0], Math.min(positions[count - 1], y));
    const index = indexAtOrBefore(positions, y);
    let from = positions[index];
    if (y === from) return arrivals[index];

    let to = positions[index + 1];
    if (!Number.isFinite(to - from)) {
      from /= 2;
      to /= 2;
      y /= 2;
    }
    const left = y - from;
    const right = to - y;
    // The nearer end in distance need not be the nearer end in time.
    const p = Math.min(left, right) / (to - from);
    const t = left <= right
      ? inverseReadingProgress(p, startSlopes[index], endSlopes[index])
      : inverseReadingProgress(p, endSlopes[index], startSlopes[index]);
    const start = departures[index];
    const end = arrivals[index + 1];
    const offsetMs = (end - start) * t;
    return left <= right ? start + offsetMs : end - offsetMs;
  }

  function resumeAt(y, previousMs, tolerance = 0.5) {
    assertFiniteNumber(y, 'y');
    const time = boundedTime(previousMs, 'previousMs');
    assertFiniteNumber(tolerance, 'tolerance');
    if (tolerance < 0) throw new RangeError('tolerance must be nonnegative');

    // A rounded pixel cannot identify the elapsed part of a hold or slow move.
    return Math.abs(y - sample(time).y) <= tolerance ? time : timeAt(y);
  }

  return {durationMs, at, timeAt, resumeAt};
}
