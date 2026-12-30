// A reading desk typesets its margin notes into fourteen lines in two columns.

const START = 0.06;
const BODY_END = 0.74;
const NOTE_START = 0.78;
const END = 0.94;
const FULL_MOTION_WIDTH = 680; // Usable margin width in CSS pixels, not viewport width.
const LINE_SPAN = 2.5; // Duration in intervals between consecutive starts.
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function clamp(value, upper) {
  return Number.isNaN(value) ? 0 : Math.max(0, Math.min(upper, value));
}

// Sample absolute progress, so seeking and reversing need no playback state.
export function createReturn(count = 14, options) {
  // Fit the initial horizontal offsets and tilt without changing the timeline.
  const width = options?.width;
  const scale = Number.isFinite(width) ? clamp(width / FULL_MOTION_WIDTH, 1) : 1;
  const fit = value => scale === 0 ? 0 : value * scale;

  const length = clamp(Math.trunc(count), 28);
  const bodyCount = Math.max(0, length - 1);
  const step = (BODY_END - START) / (bodyCount - 1 + LINE_SPAN);

  const plan = Array.from({ length }, (_, i) => {
    if (i === bodyCount) {
      // The handwritten note gets a beat of silence and its own approach.
      return {
        start: bodyCount ? NOTE_START : START,
        end: END,
        x: fit(26),
        y: 18,
        turn: fit(-2.6),
      };
    }

    // Scatter slips around an ellipse without randomizing between readings.
    const angle = (i + 1) * GOLDEN_ANGLE;
    return {
      start: START + i * step,
      end: BODY_END - (bodyCount - 1 - i) * step,
      x: fit(56 * Math.cos(angle)),
      y: 23 * Math.sin(angle),
      turn: fit(2.8 * Math.sin(2 * angle)),
    };
  });

  return function sample(progress) {
    let active = -1;
    let bestFocus = 0;
    const lines = plan.map(({ start, end, x, y, turn }, i) => {
      const t = clamp((progress - start) / (end - start), 1);
      const opacity = t * t * (3 - 2 * t);

      // Among overlapping arrivals, follow the one closest to mid-fade.
      const remaining = 1 - opacity;
      const focus = Math.min(opacity, remaining);
      if (focus > bestFocus) {
        bestFocus = focus;
        active = i;
      }

      // Return literal zeros at rest, even for negative starting offsets.
      if (opacity === 1) return { opacity: 1, x: 0, y: 0, turn: 0 };
      return { opacity, x: x * remaining, y: y * remaining, turn: turn * remaining };
    });

    return { lines, active, margin: lines.at(-1)?.opacity ?? 0 };
  };
}
