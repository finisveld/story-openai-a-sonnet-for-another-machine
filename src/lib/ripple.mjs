// A point on water expands into an orbit of beads. Coordinates are relative
// to a square viewport. The art uses render results in both HTML and SVG.
export function orbit(count, radius) {
  return Array.from({length:count}, (_,i) => ({
    x:radius*Math.cos(i*2*Math.PI/count),
    y:radius*Math.sin(i*2*Math.PI/count)
  }));
}

const clamp = t => Math.max(0, Math.min(1, t));
const mix = (a, b, t) => a * (1 - t) + b * t;

function checkCount(count, minimum) {
  if (!Number.isInteger(count) || count < minimum || count > 32) {
    throw new RangeError(`count must be an integer from ${minimum} to 32`);
  }
}

function normalizedProgress(progress) {
  if (!Number.isFinite(progress)) {
    throw new TypeError('progress must be a finite number');
  }
  return clamp(progress);
}

function smooth(t) {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
}

// Index-addressed variation, with no shared generator or frame history.
function sample(key) {
  const x = Math.imul(key + 1, 0x9e3779b1);
  return (Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0) / 0x100000000;
}

function beadPath(i, count) {
  // Split the reflection above and below the title. Jitter within slots
  // rather than sampling the whole column, so even sparse counts span it.
  const split = Math.ceil(count / 2);
  const bottom = i < split;
  const slot = bottom ? i : i - split;
  const slots = bottom ? split : count - split;
  const key = 4 * i;
  const band = (slot + 0.5 * sample(key)) / (slots - 0.5);
  const height = 44 + 116 * band;
  const tilt = 0.2 * (sample(key + 1) - 0.5);
  const glint = 1 + 1.25 * sample(key + 2);
  const light = 0.22 + 0.42 * sample(key + 3);
  const delay = 0.1 * (1 - band);

  // Unwrapped angles, clockwise from twelve o'clock. Both arms sweep
  // forward by half to one turn instead of taking the shortest chord.
  const start = bottom ? -Math.PI : 0;
  const target = i * 2 * Math.PI / count;
  return (t, gather) => {
    const u = clamp((t - delay) / (1 - delay));
    // Spin leads the radial lift; the remaining angle dies away cubically.
    const remaining = (1 - u) ** 3 * (1 + 3 * u);
    const angle = mix(target, start, remaining) + tilt * (1 - gather);
    const lift = smooth((u - 0.2) / 0.8);
    const rx = mix(74 + 44 * band, 162, lift);
    const ry = mix(mix(height, 46 + 28 * band, gather), 162, lift);
    return {
      x: rx * Math.sin(angle),
      y: -ry * Math.cos(angle),
      opacity: mix(1, light, remaining),
      r: mix(glint, 5, lift)
    };
  };
}

function ring(t, i) {
  // Outer wave leads. Increasing both axes in the same order keeps the
  // three ellipses nested, even as their aspect ratios approach one.
  const delay = (2 - i) * 0.07;
  const wave = smooth((t - delay) / (1 - delay));
  const rx = 100 + 26 * i + 36 * wave;
  return {
    rx,
    ry: rx * (0.36 + 0.64 * wave),
    opacity: (0.52 - 0.08 * i) * 4 * wave * (1 - wave)
  };
}

/**
 * Sample a -200 -200 400 400 viewBox. Count must be an integer in [4, 32];
 * finite progress is clamped to [0, 1]. Each call returns a fresh frame.
 * Use frame(1).beads for static layout, or frame(p).beads for hit targets
 * keyed by the same indices. For a square HTML overlay, x maps to (x+200)/4
 * percent and likewise for y. For SVG clicks use hitBead with the same frame.
 */
export function createRipple(count) {
  checkCount(count, 4);
  const paths = Array.from({length: count}, (_, i) => beadPath(i, count));
  return function frame(progress) {
    const t = normalizedProgress(progress);
    const gather = smooth(t / 0.3);
    return {
      beads: paths.map(path => path(t, gather)),
      rings: [0, 1, 2].map(i => ring(t, i))
    };
  };
}

const VIEW_HALF = 200;
const TITLE_RADIUS = 36; // The clear disk reserved by the artwork, in viewBox units.

/**
 * Find the nearest bead center within radiusPx (inclusive) or return -1.
 * Bounds and click coordinates are viewport CSS pixels. The host supplies
 * the displayed frame on click; this function never reads layout or events.
 */
export function hitBead(frame, bounds, clientX, clientY, radiusPx = 22) {
  const beads = frame?.beads;
  const {left, top, width, height} = bounds ?? {};
  if (!Array.isArray(beads) ||
      ![left, top, width, height, clientX, clientY, radiusPx].every(Number.isFinite) ||
      width <= 0 || height <= 0 || radiusPx < 0) return -1;

  // xMidYMid meet: the square and the SVG share a center, not an origin.
  const half = Math.min(width, height) / 2;
  const scale = half / VIEW_HALF;
  const dx = clientX - (left + width / 2);
  const dy = clientY - (top + height / 2);

  // Allow for projection roundoff at boundaries and on bisectors.
  const magnitude = Math.max(width, height, Math.abs(clientX), Math.abs(clientY));
  const epsilon = 8 * Number.EPSILON * magnitude;
  if (Math.max(Math.abs(dx), Math.abs(dy)) > half + epsilon ||
      Math.hypot(dx, dy) <= TITLE_RADIUS * scale + epsilon) return -1;

  // Scan in array order so equal distances favor the smaller index.
  let nearest = -1;
  let best = Infinity;
  for (let i = 0; i < beads.length; i++) {
    const {x, y} = beads[i] ?? {};
    if (!Number.isFinite(x) || !Number.isFinite(y) ||
        Math.abs(x) > VIEW_HALF || Math.abs(y) > VIEW_HALF) continue;
    const distance = Math.hypot(dx - x * scale, dy - y * scale);
    if (distance <= radiusPx + epsilon && distance + epsilon < best) {
      nearest = i;
      best = distance;
    }
  }
  return nearest;
}

/**
 * Frame-addressable roll call for 1..32 guests. Segment 0 and count + 1
 * are overviews. Each cut belongs to the next segment (phase resets to 0).
 * With only one guest the featured hold fills the entire middle.
 */
export function createRollCall(count, featuredIndex) {
  checkCount(count, 1);
  if (!Number.isInteger(featuredIndex) || featuredIndex < 0 || featuredIndex >= count) {
    throw new RangeError('featuredIndex must be a guest index');
  }

  const introEnd = 0.08;
  const featureStart = 0.72;
  const outroStart = 0.92;
  const cuts = [0, introEnd];
  for (let k = 1; k < count; k++) {
    // Concave cut times shorten successive holds without moving either end.
    const u = k / (count - 1);
    cuts.push(mix(introEnd, featureStart, u + 0.3 * u * (1 - u)));
  }
  cuts.push(outroStart, 1);

  return function frame(progress) {
    const t = normalizedProgress(progress);
    let segment = 0;
    while (segment <= count && t >= cuts[segment + 1]) segment++;
    const start = cuts[segment];
    const phase = (t - start) / (cuts[segment + 1] - start);
    const glow = Array(count).fill(0);
    if (segment === 0) return {index: -1, phase, glow};
    if (segment > count) {
      glow[featuredIndex] = 1 - smooth(phase);
      return {index: -1, phase, glow};
    }

    const index = (featuredIndex + segment) % count;
    glow[index] = 1;
    // Only visited guests can trail. Let the entire tail decay during the
    // featured hold so just the featured lamp fades into the final overview.
    const trail = 3;
    const travel = segment === count ? trail * phase : phase;
    for (let back = 1; back <= trail && back < segment; back++) {
      const age = (back - 1 + travel) / trail;
      glow[(index - back + count) % count] = 0.6 * (1 - smooth(age));
    }
    return {index, phase, glow};
  };
}

/** Step by -1 or +1 in web order: overview, 0, ..., count - 1, overview. */
export function stepGuest(count, index, direction) {
  checkCount(count, 1);
  if (!Number.isInteger(index) || index < -1 || index >= count) {
    throw new RangeError('index must be -1 or a guest index');
  }
  if (direction !== -1 && direction !== 1) {
    throw new RangeError('direction must be -1 or 1');
  }
  const size = count + 1;
  return (index + 1 + direction + size) % size - 1;
}
