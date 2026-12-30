// A typographic diagram is an SVG square. The original positions never move.
// A trace follows the reading order, with optional focus and playback.

const HOLD = 0.6;

function finite(value, name) {
  if (!Number.isFinite(value)) throw new TypeError(`${name} must be a finite number`);
}

function coordinates(point) {
  return Array.isArray(point) ? point : [point?.x, point?.y];
}

function copyPoint(point, i) {
  const [x, y] = coordinates(point);
  finite(x, `points[${i}].x`);
  finite(y, `points[${i}].y`);
  return { x, y };
}

/**
 * Hit-test letter centers in SVG user units, including the radius boundary.
 * Ties go to the first in reading order. Ignore malformed centers without
 * renumbering the others. Invalid queries and misses return -1; only seek
 * when the result is >= 0 (seek itself clamps negative indices to zero).
 */
export function nearestLetter(points, x, y, maxRadius) {
  if (!Array.isArray(points) || !Number.isFinite(x) || !Number.isFinite(y) ||
      !Number.isFinite(maxRadius) || maxRadius < 0) return -1;

  let bestIndex = -1;
  let bestDistance = Infinity;
  for (let i = 0; i < points.length; i++) {
    const [px, py] = coordinates(points[i]);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    const distance = Math.hypot(px - x, py - y);
    if (distance <= maxRadius && distance < bestDistance) {
      bestIndex = i;
      bestDistance = distance;
      if (distance === 0) break;
    }
  }
  return bestIndex;
}

// Bearings and their differences are at most one turn from zero. Don't add
// 360 to small positive angles: that can erase them. A tiny negative angle
// can round up to 360 on addition; map that and signed zero to positive zero.
function wrapDegrees(degrees) {
  const value = degrees < 0 ? degrees + 360 : degrees;
  return value === 360 || value === 0 ? 0 : value;
}

/**
 * Measure {x,y} or [x,y] centers in the supplied SVG coordinates, not CSS
 * pixels. No aspect-ratio correction: +x is 0 degrees and +y is 90 degrees.
 * Walk from outside in, retaining input order at equal radii. Each turn is
 * clockwise in [0,360), not the shortest arc. There is no closing turn.
 * Statistics are linear over adjacent turns, or null if there are none.
 * This describes the samples about (cx,cy); it cannot infer extra revolutions,
 * reading order or the rule that generated the artwork.
 */
export function measureSpiral(points, cx, cy) {
  if (!Array.isArray(points)) throw new TypeError('points must be an array');
  finite(cx, 'cx');
  finite(cy, 'cy');

  const steps = Array.from(points, (point, index) => {
    const { x, y } = copyPoint(point, index);
    const dx = x - cx;
    const dy = y - cy;
    const radius = Math.hypot(dx, dy);
    if (!Number.isFinite(radius)) throw new RangeError(`points[${index}] radius overflow`);
    if (radius === 0) throw new RangeError(`points[${index}] is at the center`);
    const angle = wrapDegrees(Math.atan2(dy, dx) * (180 / Math.PI));
    return { index, radius, angle, turn: null };
  });
  if (steps.length < 2) return { steps, mean: null, min: null, max: null };
  steps.sort((a, b) => b.radius - a.radius || a.index - b.index);

  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 1; i < steps.length; i++) {
    const turn = wrapDegrees(steps[i].angle - steps[i - 1].angle);
    steps[i].turn = turn;
    sum += turn;
    min = Math.min(min, turn);
    max = Math.max(max, turn);
  }
  return { steps, mean: sum / (steps.length - 1), min, max };
}

// Zero velocity at both ends. Only blend the two endpoints, never extrapolate.
function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function blend(a, b, t) {
  return a === b ? a : (1 - t) * a + t * b;
}

/**
 * points: nonempty reading order of {x, y} or [x, y] in SVG user units.
 * Use a positive stepMs and finite `now` timestamps on one millisecond clock.
 * Each step holds for 60%, then glides for 40%. The zero-based source index
 * stays current until arrival, when the next step starts (or playback stops).
 * Pause freezes even a partial glide. Play resumes, or restarts at the end.
 * Seek truncates and clamps a finite index, stops, and resets the step.
 * Step seeks relative to the index at `now`, truncating the finite delta.
 * Use step(-1, now) / step(1, now) for previous/next, not the slider value.
 *
 * Host: sample on animation frames only while playing. Render a decorative
 * halo at (x,y) with opacity emphasis [0,1], not a line between letters.
 * Keep keyboard focus on the control. Feed range.valueAsNumber to seek on
 * input; use index for an independent reading cue (character and ordinal).
 * Announce manual steps or completion, not each frame. No DOM or timers here.
 */
export function createTrace(points, stepMs) {
  if (!Array.isArray(points)) throw new TypeError('points must be an array');
  if (points.length === 0) throw new RangeError('points must not be empty');
  finite(stepMs, 'stepMs');
  if (stepMs <= 0) throw new RangeError('stepMs must be positive');

  const path = Array.from(points, copyPoint);
  const last = path.length - 1;
  const gaps = path.slice(1).map((p, i) =>
    Math.min(Number.MAX_VALUE, Math.hypot(p.x - path[i].x, p.y - path[i].y))
  );

  let index = last;
  let within = 0;
  let run = null;

  function park(target) {
    index = target;
    within = 0;
    run = null;
  }

  function advance(now) {
    finite(now, 'now');
    if (!run) return;

    // Measure from play/resume, not the previous frame. Stale frames cannot
    // rewind the trace; an explicit seek can, and starts a fresh timeline.
    run.latest = Math.max(run.latest, now);
    const elapsed = run.offset + (run.latest - run.at);
    // Subtracting two frame timestamps can leave an exact fractional-ms
    // boundary just below the next integer. Snap only within clock roundoff.
    const progress = elapsed / stepMs;
    const nearest = Math.round(progress);
    const tolerance = Number.EPSILON * Math.max(Math.abs(run.at), Math.abs(run.latest), elapsed);
    const boundary = Math.abs(elapsed - nearest * stepMs) <= tolerance;
    const steps = boundary ? nearest : Math.floor(progress);
    if (steps >= last - run.from) {
      park(last);
      return;
    }
    index = run.from + steps;
    within = boundary ? 0 : elapsed - steps * stepMs;
  }

  function frame() {
    const a = path[index];
    const phase = within / stepMs;
    const playing = run !== null;
    const gap = gaps[index];
    if (phase <= HOLD || !gap) {
      return { index, x: a.x, y: a.y, playing, emphasis: 1 };
    }

    const b = path[index + 1];
    const t = smoothstep((phase - HOLD) / (1 - HOLD));
    // Fade through the middle. On a long jump, limit the visible part to
    // half a local stride at either end, independent of the SVG viewBox.
    const stride = Math.min(gap, gaps[index - 1] || gap, gaps[index + 1] || gap);
    const distance = Math.min(t, 1 - t) * gap;
    const emphasis = 1 - smoothstep(Math.min(1, 2 * distance / stride));
    return { index, x: blend(a.x, b.x, t), y: blend(a.y, b.y, t), playing, emphasis };
  }

  function sample(now) {
    advance(now);
    return frame();
  }

  function play(now) {
    if (run) return sample(now);
    finite(now, 'now');
    if (last > 0) {
      if (index === last) park(0);
      run = { at: now, latest: now, from: index, offset: within };
    }
    return frame();
  }

  function pause(now) {
    advance(now);
    run = null;
    return frame();
  }

  function seek(target, now) {
    finite(now, 'now');
    finite(target, 'index');
    park(Math.max(0, Math.min(last, Math.trunc(target))));
    return frame();
  }

  function step(delta, now) {
    finite(delta, 'delta');
    // Resolve the index at the button event, not at the last slider refresh.
    advance(now);
    return seek(index + Math.trunc(delta), now);
  }

  return { play, pause, seek, sample, step };
}
