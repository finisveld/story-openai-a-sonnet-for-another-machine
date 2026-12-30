// An analogue clock in a long take crossing midnight, with a hold at each dispatch.

const SECONDS_PER_DAY = 24 * 60 * 60;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;

function unwrapTimes(times) {
  if (!Array.isArray(times)) throw new TypeError('Expected an array of times');
  if (times.length === 0) throw new RangeError('Expected at least one time');

  const timeline = [];
  let previous = 0;
  let day = 0;
  for (const time of times) {
    if (typeof time !== 'string' || !TIME.test(time)) {
      throw new TypeError('Expected a 24-hour time in HH:MM:SS format');
    }
    const [h, m, s] = time.split(':').map(Number);
    const seconds = h * 3600 + m * 60 + s;
    if (seconds < previous) {
      if (day === 1) throw new RangeError('Times may cross midnight only once');
      day = 1;
    }
    timeline.push(day * SECONDS_PER_DAY + seconds);
    previous = seconds;
  }
  return timeline;
}

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  return [h, m, seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}

// Complete each clock interval in the first 88% of its measured row gap.
const SIGHT_TRAVEL = 0.88;

function validateCenters(centers, count) {
  if (!Array.isArray(centers)) throw new TypeError('Expected an array of centers');
  if (centers.length !== count) throw new RangeError('Expected one center per time');
  for (let i = 0; i < count; i++) {
    if (!Number.isFinite(centers[i])) throw new TypeError('Expected finite centers');
    if (i > 0 && centers[i] < centers[i - 1]) {
      throw new RangeError('Centers must be in nondecreasing order');
    }
  }
}

function interpolateSight(start, end, fraction) {
  if (fraction <= 0 || start === end) return start;
  if (fraction >= 1) return end;
  const gap = end - start;
  // Weight the endpoints directly if their difference would overflow.
  return Number.isFinite(gap)
    ? start + gap * fraction
    : start * (1 - fraction) + end * fraction;
}

function sightProgress(centers, y, count) {
  validateCenters(centers, count);
  if (!Number.isFinite(y)) throw new TypeError('Expected a finite sight coordinate');

  // Take the last center at or above the sight line in screen order. Ties
  // advance together at their shared coordinate, leaving a positive next gap.
  if (y < centers[0]) return 0;
  let index = 0;
  while (index + 1 < count && centers[index + 1] <= y) index++;
  if (index === count - 1) return 1;

  const start = centers[index];
  const end = centers[index + 1];
  const gap = end - start;
  // Opposite finite extremes can overflow when subtracted at full scale.
  const fraction = Number.isFinite(gap)
    ? (y - start) / gap
    : (y / 2 - start / 2) / (end / 2 - start / 2);
  let phase = Math.min(1, fraction / SIGHT_TRAVEL);
  // Subtracting the row offset can move an exact sight landmark just below it.
  const quarter = Math.round(phase * 4) / 4;
  if (y === interpolateSight(start, end, SIGHT_TRAVEL * quarter)) phase = quarter;
  return (index + phase) / count;
}

// Each dispatch owns one equal interval, including the final stationary dispatch.
export function createNightClock(times) {
  const timeline = unwrapTimes(times);
  const count = timeline.length;

  function readFrame(progress, includeActive) {
    let position = progress * count;
    // Preserve exact interval boundaries and the 3/4 sweep midpoint on round trips.
    const boundary = Math.round(position * 4) / 4;
    if (progress === boundary / count) position = boundary;
    const index = Math.min(Math.floor(position), count - 1);

    // Hold for half the interval, then ease in and out with cubic smoothstep.
    const u = Math.max(0, 2 * (position - index) - 1);
    const elapsed = u * u * (3 - 2 * u);
    const from = timeline[index];
    const to = timeline[index + 1] ?? from;
    const seconds = from + (to - from) * elapsed;
    const whole = Math.floor(seconds);

    // Keep all turns since the first midnight; only the label wraps at 24 hours.
    const frame = {
      hour: seconds / 120,
      minute: seconds / 10,
      second: seconds * 6,
      index,
      label: formatTime(whole % SECONDS_PER_DAY),
      day: Math.floor(whole / SECONDS_PER_DAY),
    };
    if (includeActive) {
      // Use the unrounded share of the time gap, also defined for equal times.
      frame.active = elapsed >= 0.5 ? Math.min(index + 1, count - 1) : index;
    }
    return frame;
  }

  function sample(t) {
    if (typeof t !== 'number' || Number.isNaN(t)) {
      throw new TypeError('Expected numeric progress');
    }
    return readFrame(Math.max(0, Math.min(1, t)), false);
  }

  sample.atSight = (centers, y) => readFrame(sightProgress(centers, y, count), true);

  // Restore a physical row and its fraction of the full gap, not the clock's
  // index or eased time. Only atSight applies the 88% travel and the holds.
  sample.sightAt = (centers, index, phase) => {
    validateCenters(centers, count);
    if (!Number.isInteger(index)) throw new TypeError('Expected an integer row index');
    if (index < 0 || index >= count) throw new RangeError('Row index out of range');
    if (!Number.isFinite(phase)) throw new TypeError('Expected a finite row phase');
    const start = centers[index];
    const end = centers[Math.min(index + 1, count - 1)];
    return interpolateSight(start, end, phase);
  };

  return sample;
}
