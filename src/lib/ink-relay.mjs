// Three lanes of dated arrivals. A mark arrives on a specific lane and stays printed.

const LEFT = 16;
const RIGHT = 644;
const LANE_Y = [19, 57, 95];
const PULSE_SECONDS = 2;

export function createRelay(times, lanes) {
  if (!Array.isArray(times) || !Array.isArray(lanes)) {
    throw new TypeError('times and lanes must be arrays');
  }
  if (times.length !== lanes.length) {
    throw new RangeError('times and lanes must have the same length');
  }

  // Keep the timeline independent of the input arrays and the public marks.
  const arrivals = [];
  for (let i = 0; i < times.length; i++) {
    const time = times[i];
    const lane = lanes[i];
    if (!Number.isFinite(time) || time < 0 || (i > 0 && time < times[i - 1])) {
      throw new RangeError(`times[${i}] must be finite, nonnegative and in nondecreasing order`);
    }
    if (!Number.isInteger(lane) || lane < 0 || lane >= LANE_Y.length) {
      throw new RangeError(`lanes[${i}] must be an integer from 0 to 2`);
    }
    arrivals.push({ time, lane });
  }

  const first = times[0] ?? 0;
  const last = times[times.length - 1] ?? first;
  function xAt(seconds) {
    // Empty and zero-duration timelines stay at the left edge.
    if (first === last || seconds <= first) return LEFT;
    if (seconds >= last) return RIGHT;
    const fraction = (seconds - first) / (last - first);
    return LEFT + fraction * (RIGHT - LEFT);
  }

  const marks = arrivals.map(({ time, lane }) => ({ x: xAt(time), y: LANE_Y[lane], lane }));

  function sample(seconds) {
    if (!Number.isFinite(seconds)) throw new TypeError('seconds must be a finite number');

    // Scan backwards so the last input wins ties within a lane, even when seeking.
    const seen = [false, false, false];
    const states = new Array(arrivals.length);
    for (let i = arrivals.length - 1; i >= 0; i--) {
      const { time, lane } = arrivals[i];
      const age = seconds - time;
      if (age < 0) {
        states[i] = { opacity: 0.18, pulse: 0, active: false };
        continue;
      }

      // A half cosine softens both ends of the fade as the ink darkens.
      const pulse = age >= PULSE_SECONDS ? 0 : (1 + Math.cos(Math.PI * age / PULSE_SECONDS)) / 2;
      states[i] = { opacity: 1 - 0.4 * pulse, pulse, active: !seen[lane] };
      seen[lane] = true;
    }
    return { x: xAt(seconds), states };
  }

  return { marks, sample };
}

const REST_RADIUS = 6;
const ACTIVE_SCALE = 1.5;
const ACTIVE_DIAMETER = 2 * REST_RADIUS * ACTIVE_SCALE;
const LANE_HEIGHT = LANE_Y[1] - LANE_Y[0];

// Place a connected run of at least two marks in cyclic rows. Reserve two
// units of the lane height for gaps, shared across all rows, even for ties.
function arrangeCluster(points) {
  let rows = 2;
  let diameter = 0;
  let low = 2;
  let high = points.length;
  while (low <= high) {
    const count = Math.floor((low + high) / 2);
    const vertical = Math.min(ACTIVE_DIAMETER, (LANE_HEIGHT - 2) / count);
    let horizontal = Infinity;
    // Consecutive occupants of a row are exactly count indices apart.
    for (let i = count; i < points.length; i++) {
      horizontal = Math.min(horizontal, points[i].x - points[i - count].x);
    }

    const fit = Math.min(horizontal, vertical);
    if (fit > diameter) {
      diameter = fit;
      rows = count;
    }
    // More rows can only increase horizontal clearance and reduce vertical
    // clearance. Search for the largest diameter where the two limits meet.
    if (horizontal < vertical) low = count + 1;
    else high = count - 1;
  }

  const step = LANE_HEIGHT / rows;
  const r = diameter / (2 * ACTIVE_SCALE);
  for (let i = 0; i < points.length; i++) {
    points[i].y += (i % rows - (rows - 1) / 2) * step;
    points[i].r = r;
  }
}

// Lay out createRelay marks once, independent of playback. Even two fully
// enlarged dots fit; decorative halos are not part of the collision bounds.
export function arrangeMarks(marks) {
  if (!Array.isArray(marks)) throw new TypeError('marks must be an array');
  const byLane = LANE_Y.map(() => []);
  const result = [];
  for (let i = 0; i < marks.length; i++) {
    const { x, lane } = marks[i];
    if (!Number.isFinite(x)) throw new RangeError(`marks[${i}].x must be finite`);
    if (!Number.isInteger(lane) || lane < 0 || lane >= LANE_Y.length) {
      throw new RangeError(`marks[${i}].lane must be an integer from 0 to 2`);
    }
    const point = { x, y: LANE_Y[lane], lane, r: REST_RADIUS };
    result.push(point);
    byLane[lane].push(point);
  }

  for (const points of byLane) {
    // Stable sorting keeps input order for ties without reordering result.
    points.sort((a, b) => a.x - b.x);
    let start = 0;
    while (start < points.length) {
      let end = start + 1;
      while (end < points.length && points[end].x - points[end - 1].x < ACTIVE_DIAMETER) {
        end++;
      }
      if (end - start > 1) arrangeCluster(points.slice(start, end));
      start = end;
    }
  }
  return result;
}

const VIEW_WIDTH = 660;
const VIEW_HEIGHT = LANE_HEIGHT * LANE_Y.length;

// Hit-test in CSS pixels for preserveAspectRatio="none". The returned index
// refers to the original message order, not the visual order of the dots.
export function nearestArrival(points, x, y, w, h, radius = 24) {
  if (!Array.isArray(points) || !points.length || ![x, y, w, h, radius].every(Number.isFinite)) {
    return -1;
  }
  if (w <= 0 || h <= 0 || radius < 0 || x < 0 || x > w || y < 0 || y > h) return -1;

  // Select the nearest fixed lane center first. The upper lane owns a shared
  // boundary, and an empty lane never redirects a tap to a neighboring lane.
  const band = h / LANE_Y.length;
  const lane = y <= band ? 0 : y <= 2 * band ? 1 : 2;
  let index = -1;
  let best = Infinity;
  // Fractional CSS projections can round two equal distances differently.
  const tolerance = 2 * Number.EPSILON * Math.max(w, h);
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (point?.lane !== lane) continue;
    if (!Number.isFinite(point.x) || point.x < 0 || point.x > VIEW_WIDTH ||
        !Number.isFinite(point.y) || point.y < 0 || point.y > VIEW_HEIGHT) continue;

    // Use the actual arranged center, including any vertical displacement.
    const dx = point.x * w / VIEW_WIDTH - x;
    const dy = point.y * h / VIEW_HEIGHT - y;
    const distance = Math.hypot(dx, dy);
    if (distance <= radius && distance < best - tolerance) {
      best = distance;
      index = i;
    }
  }
  return index;
}
