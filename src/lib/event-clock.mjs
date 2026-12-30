// Scroll centers are document coordinates; a mark is the reader's sight line.
// Seconds are elapsed times from zero, not the gaps between events.
function finite(value, name) {
  if (!Number.isFinite(value)) throw new TypeError(`${name} must be a finite number`);
}

function checkAxis(values, name) {
  if (!Array.isArray(values)) throw new TypeError(`${name} must be an array`);
  if (values.length < 2) throw new RangeError(`${name} needs at least two events`);
  for (let i = 0; i < values.length; i++) {
    finite(values[i], name);
    if (i > 0 && values[i] <= values[i - 1]) {
      throw new RangeError(`${name} must be strictly increasing`);
    }
  }
}

function checkSeconds(seconds) {
  checkAxis(seconds, 'seconds');
  if (seconds[0] !== 0) throw new RangeError('seconds must start at zero');
}

function checkLayout(centers, seconds) {
  checkSeconds(seconds);
  checkAxis(centers, 'centers');
  if (centers.length !== seconds.length) throw new RangeError('event counts must match');
}

// Last event at or before value, clamped to the first event below the range.
function reached(axis, value) {
  let lo = 0;
  let hi = axis.length;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (axis[mid] <= value) lo = mid;
    else hi = mid;
  }
  return lo;
}

// Only the two neighbors can be closest. Equal distances favor the earlier one.
function nearest(axis, value, left) {
  const right = left + 1;
  return right < axis.length && axis[right] - value < value - axis[left] ? right : left;
}

function interpolate(from, to, value, i) {
  if (value <= from[i] || i === from.length - 1) return to[i];
  const fraction = (value - from[i]) / (from[i + 1] - from[i]);
  return to[i] + fraction * (to[i + 1] - to[i]);
}

/**
 * Clamp outside the layout. By default, index changes exactly at each center.
 * For rounded scroll readings only, snap both fields within ±tolerancePx CSS px
 * (inclusive). Overlapping windows prefer the nearer center, then the earlier.
 */
export function timeAt(centers, seconds, mark, tolerancePx = 0) {
  checkLayout(centers, seconds);
  finite(mark, 'mark');
  finite(tolerancePx, 'tolerancePx');
  if (tolerancePx < 0) throw new RangeError('tolerancePx must be nonnegative');

  const index = reached(centers, mark);
  if (tolerancePx > 0) {
    const closest = nearest(centers, mark, index);
    if (Math.abs(mark - centers[closest]) <= tolerancePx) {
      return { elapsed: seconds[closest], index: closest };
    }
  }
  return { elapsed: interpolate(centers, seconds, mark, index), index };
}

/** Inverse of unsnapped timeAt in range. Pass freshly measured centers after reflow. */
export function markAt(centers, seconds, elapsed) {
  checkLayout(centers, seconds);
  finite(elapsed, 'elapsed');
  return interpolate(seconds, centers, elapsed, reached(seconds, elapsed));
}

function snapshotSeconds(seconds) {
  checkSeconds(seconds);
  return seconds.slice();
}

/**
 * Return (elapsed, direction) => target seconds for previous (-1) or next (1).
 * Clamp to the timeline first. Between events, choose the endpoint in that
 * direction; within half a millisecond of an event, step from that event.
 */
export function createEventNavigator(seconds) {
  const times = snapshotSeconds(seconds);
  const last = times.length - 1;
  const halfMs = 0.0005; // seconds, independent of the length of the timeline

  return (elapsed, direction) => {
    finite(elapsed, 'elapsed');
    finite(direction, 'direction');
    if (direction !== -1 && direction !== 1) {
      throw new RangeError('direction must be -1 or 1');
    }

    const t = Math.max(0, Math.min(times[last], elapsed));
    const left = reached(times, t);
    // Choose one event before applying the tolerance so dense events stay distinct.
    const closest = nearest(times, t, left);
    const event = times[closest];
    // Compare open bounds directly: e.g. 6.0005 - 6 rounds below 0.0005.
    if (t === event || (t > event - halfMs && t < event + halfMs)) {
      return times[Math.max(0, Math.min(last, closest + direction))];
    }
    return times[direction === -1 ? left : left + 1];
  };
}

/**
 * Initially paused. All methods take a host performance.now() timestamp in ms
 * and return a fresh { elapsed, index, playing }. play resumes or replays at end.
 * seek(elapsedSeconds, nowMs) keeps the playback mode unless it reaches the end.
 * The host owns frame scheduling, manual scrolling and visibility pauses.
 */
export function createEventClock(seconds) {
  const times = snapshotSeconds(seconds);
  const last = times.length - 1;
  let cursor = { elapsed: 0, index: 0 };
  let elapsedMs = 0;
  let now = 0;
  let deadlines = null;

  function locate(elapsed, index = reached(times, elapsed)) {
    cursor = { elapsed, index };
    elapsedMs = elapsed * 1000;
  }

  function start() {
    // Compare against absolute deadlines, not a sum of frame deltas.
    deadlines = times.map(t => now + (t * 1000 - elapsedMs));
  }

  function advance(nowMs) {
    finite(nowMs, 'nowMs');
    if (nowMs < 0) throw new RangeError('nowMs must be nonnegative');
    if (nowMs <= now) return; // Ignore stale frames without moving the anchor back.
    now = nowMs;
    if (deadlines === null) return;

    const index = reached(deadlines, now);
    if (index === last || now === deadlines[index]) {
      locate(times[index], index);
      if (index === last) deadlines = null;
    } else {
      // Keep the actual milliseconds across pause/resume. Converting an
      // interpolated second value back to ms can shift the next deadline.
      elapsedMs = now - deadlines[0];
      cursor = { elapsed: elapsedMs / 1000, index };
    }
  }

  function snapshot() {
    return { ...cursor, playing: deadlines !== null };
  }

  return {
    sample(nowMs) {
      advance(nowMs);
      return snapshot();
    },
    play(nowMs) {
      advance(nowMs);
      if (deadlines === null) {
        if (cursor.index === last) locate(0);
        start();
      }
      return snapshot();
    },
    pause(nowMs) {
      advance(nowMs);
      deadlines = null;
      return snapshot();
    },
    seek(elapsed, nowMs) {
      finite(elapsed, 'elapsed');
      advance(nowMs);
      locate(Math.max(0, Math.min(times[last], elapsed)));
      if (cursor.index === last) deadlines = null;
      else if (deadlines !== null) start();
      return snapshot();
    },
  };
}
