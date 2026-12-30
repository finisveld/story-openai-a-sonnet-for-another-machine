function assertName(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${label} must be a nonempty string`);
  }
}

function readId(entry, label) {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new TypeError(`${label} must be an object`);
  }
  const {id} = entry;
  assertName(id, `${label}.id`);
  return id;
}

function assertFinite(value, label) {
  if (!Number.isFinite(value)) throw new TypeError(`${label} must be a finite number`);
}

/**
 * Compile a score in anchor order in O(points.length + cues.length) time.
 * startMs retains the input unit (milliseconds or pixels). An absent cue
 * continues the current selection; a null key explicitly selects silence.
 * at(y) returns a shared, immutable stop or null before the first change.
 */
export function scorePath(points, cues) {
  if (!Array.isArray(points)) throw new TypeError('points must be an array');
  if (!Array.isArray(cues)) throw new TypeError('cues must be an array');

  // Validate the whole cue sheet, even when a shorter edition omits chapters.
  const byId = new Map();
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    const id = readId(cue, `cue ${i}`);
    if (byId.has(id)) throw new RangeError(`duplicate cue id: ${id}`);
    const {key, gain, loop = true} = cue;
    if (key !== null) assertName(key, `cue ${i}.key`);
    assertFinite(gain, `cue ${i}.gain`);
    if (gain < 0) throw new RangeError(`cue ${i}.gain must be nonnegative`);
    if (typeof loop !== 'boolean') throw new TypeError(`cue ${i}.loop must be boolean`);
    byId.set(id, {key, gain, loop});
  }

  const stops = [];
  const seen = new Set();
  let previousY = -Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    const id = readId(point, `point ${i}`);
    if (seen.has(id)) throw new RangeError(`duplicate point id: ${id}`);
    seen.add(id);
    const {y} = point;
    assertFinite(y, `point ${i}.y`);
    if (y <= previousY) throw new RangeError(`point ${i}.y must be strictly increasing`);
    previousY = y;

    const cue = byId.get(id);
    if (!cue) continue;
    const {key, gain, loop} = cue;
    const last = stops[stops.length - 1];
    if (last && last.key === key && last.gain === gain && last.loop === loop) continue;
    stops.push(Object.freeze({id, startMs: y, key, gain, loop}));
  }
  Object.freeze(stops);

  // Upper bound: an exact start belongs to the new stop, in either seek direction.
  function at(y) {
    assertFinite(y, 'y');
    let low = 0;
    let high = stops.length;
    while (low < high) {
      const mid = low + Math.floor((high - low) / 2);
      if (stops[mid].startMs <= y) low = mid + 1;
      else high = mid;
    }
    return low === 0 ? null : stops[low - 1];
  }

  return {stops, at};
}

function trackDuration(trackMs, key) {
  if (!Object.prototype.hasOwnProperty.call(trackMs, key)) {
    throw new RangeError(`missing track duration: ${key}`);
  }
  const duration = trackMs[key];
  assertFinite(duration, `trackMs[${key}]`);
  if (duration <= 0) throw new RangeError(`trackMs[${key}] must be positive`);
  return duration;
}

// Count positive multiples strictly inside the interval, without enumerating
// plays. Subtracting a large start or dividing by a fractional duration can
// round the quotient up past an integer. Check the last candidate on the
// original timeline rather than subtracting an arbitrary epsilon.
function countRestarts(startMs, endMs, duration) {
  const count = Math.ceil((endMs - startMs) / duration) - 1;
  if (!Number.isSafeInteger(count)) throw new RangeError('restart count exceeds safe precision');
  if (count <= 0) return 0;
  return startMs + count * duration < endMs ? count : count - 1;
}

/**
 * Inspect millisecond stops in O(stops.length) time, one row per [start, end).
 * Only referenced tracks need durations. Silence before the first stop has
 * no row. A restart excludes the initial play and any play exactly at end.
 */
export function inspectScore(stops, lengthMs, trackMs) {
  if (!Array.isArray(stops)) throw new TypeError('stops must be an array');
  assertFinite(lengthMs, 'lengthMs');
  if (lengthMs < 0) throw new RangeError('lengthMs must be nonnegative');
  if (trackMs === null || typeof trackMs !== 'object' || Array.isArray(trackMs)) {
    throw new TypeError('trackMs must be a plain object');
  }
  const prototype = Object.getPrototypeOf(trackMs);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError('trackMs must be a plain object');
  }

  // Walk backwards so the next boundary is already validated.
  const rows = new Array(stops.length);
  let endMs = lengthMs;
  for (let i = stops.length - 1; i >= 0; i -= 1) {
    const stop = stops[i];
    const id = readId(stop, `stop ${i}`);
    const {key, startMs, loop = true} = stop;
    assertFinite(startMs, `stop ${i}.startMs`);
    if (startMs < 0 || startMs >= endMs) {
      throw new RangeError(`stop ${i}.startMs must be nonnegative and before ${endMs}`);
    }
    if (typeof loop !== 'boolean') throw new TypeError(`stop ${i}.loop must be boolean`);

    let restMs = endMs - startMs;
    let restarts = 0;
    if (key !== null) {
      assertName(key, `stop ${i}.key`);
      const duration = trackDuration(trackMs, key);
      restMs = loop ? 0 : Math.max(0, endMs - (startMs + duration));
      if (loop) restarts = countRestarts(startMs, endMs, duration);
    }
    rows[i] = {id, key, startMs, endMs, restMs, restarts};
    endMs = startMs;
  }
  return rows;
}
