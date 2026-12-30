// A conversation thread ends, its tail hangs, and a matching thread picks it up.

const CENTER_X = 480;
const BASE_Y = 130;
const SWING_END = 2 / 3;

// Clamp each third independently, with zero velocity at both ends.
function ease(t) {
  if (Number.isNaN(t) || t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

function strand(anchorX, tip) {
  const side = anchorX < CENTER_X ? -1 : 1;
  const point = (offset, depth) => ({
    x: tip.x + side * offset,
    y: BASE_Y + (tip.y - BASE_Y) * depth,
  });

  // The two cubics share both tangent and curvature at the bend.
  const points = [
    { x: anchorX, y: BASE_Y },
    point(232, 0), point(160, 0), point(104, 1 / 8),
    point(48, 1 / 4), point(8, 1 / 2), tip,
  ];
  // Construct from the fixed anchor, but draw both paths left to right.
  return side < 0 ? points : points.reverse();
}

function pathData(points) {
  const [start, c1, c2, bend, c3, c4, end] = points.map(p => `${p.x} ${p.y}`);
  return `M ${start} C ${c1} ${c2} ${bend} C ${c3} ${c4} ${end}`;
}

function curvesAt(t) {
  const phase = 3 * t;
  const restored = ease(phase - 2);
  const hang = ease(phase) - restored;

  // One small swing in the middle third, driven by progress, not elapsed time.
  const angle = 2 * Math.PI * ease(phase - 1);
  const sway = hang * Math.sin(angle);
  const bob = 2 * hang * Math.cos(angle);
  const loose = {
    x: CENTER_X - 38 * hang + 3 * sway,
    y: BASE_Y + 92 * hang + bob,
  };
  const right = {
    x: CENTER_X + 30 * hang + 2 * sway,
    y: BASE_Y + 80 * hang - bob,
  };

  return { left: strand(18, loose), right: strand(942, right), restored };
}

function svgFrame({ left, right, restored }) {
  return { before: pathData(left), after: pathData(right), loose: left[6], restored };
}

/** Sample the thread in a 960 × 260 viewBox at normalized progress t. */
export function spoolFrame(t) {
  return svgFrame(curvesAt(t));
}

function segmentCurves(shot, t, split) {
  if (!Number.isFinite(split) || split < 1 / 3 || split > SWING_END) {
    throw new RangeError('split must be in the hanging third [1/3, 2/3]');
  }

  // Clamp locally so overscroll cannot enter the other shot. Only cuts inside
  // the swing need extra easing: the original phase boundaries are at rest.
  const local = t > 0 ? Math.min(t, 1) : 0;
  const u = split === 1 / 3 || split === SWING_END ? local : ease(local);
  if (shot === 'first') return curvesAt(split * u);
  if (shot === 'second') return curvesAt(split + (1 - split) * u);
  throw new RangeError("shot must be 'first' or 'second'");
}

/**
 * Sample 'first' or 'second' with local progress t in either direction.
 * Use the same split for both shots. Hold first(1) or second(0) during a pause.
 * By default the first shot finishes the swing and the second rejoins the tips.
 */
export function spoolSegment(shot, t, split = SWING_END) {
  return svgFrame(segmentCurves(shot, t, split));
}

function mix(a, b, u) {
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
}

// The last edge of de Casteljau's construction gives the exact tangent.
function cubic([a, b, c, d], u) {
  const middle = mix(b, c, u);
  const p = mix(mix(a, b, u), middle, u);
  const q = mix(middle, mix(c, d, u), u);
  const { x, y } = mix(p, q, u);
  return { x, y, dx: 3 * (q.x - p.x), dy: 3 * (q.y - p.y) };
}

function speed(curve, u) {
  const { dx, dy } = cubic(curve, u);
  return Math.hypot(dx, dy);
}

// Simpson quadrature only sets the travel clock, never the rendered position.
function arcLength(curve, u) {
  const steps = 32;
  const h = u / steps;
  let sum = speed(curve, 0) + speed(curve, u);
  for (let i = 1; i < steps; i++) {
    sum += (i % 2 ? 4 : 2) * speed(curve, h * i);
  }
  return sum * h / 3;
}

function parameterAt(curve, distance, length) {
  // Invert distance with Newton steps, staying inside the current cubic.
  let low = 0;
  let high = 1;
  let u = distance / length;
  for (let i = 0; i < 32; i++) {
    const error = arcLength(curve, u) - distance;
    if (Math.abs(error) < 1e-11) break;
    if (error < 0) low = u;
    else high = u;
    const next = u - error / speed(curve, u);
    u = next > low && next < high ? next : (low + high) / 2;
  }
  return u;
}

function pose(curve, u) {
  const { x, y, dx, dy } = cubic(curve, u);
  // SVG y increases downwards, so positive angles are clockwise.
  return { x, y, angle: Math.atan2(dy, dx) * 180 / Math.PI };
}

function along(points, fraction) {
  const a = points.slice(0, 4);
  const b = points.slice(3);
  if (fraction <= 0) return pose(a, 0);
  if (fraction >= 1) return pose(b, 1);

  // Ease distance across both cubics, without a speed change at the bend.
  const first = arcLength(a, 1);
  const second = arcLength(b, 1);
  const distance = fraction * (first + second);
  return distance <= first
    ? pose(a, parameterAt(a, distance, first))
    : pose(b, parameterAt(b, distance - first, second));
}

/**
 * Return { frame, letter: { x, y, angle } } at local progress t. Render both
 * together; angle is clockwise in degrees from the positive SVG x axis.
 * First: reach the left tip at t=0.5, then swing with it. Second: ride the tip
 * until the join at t=0.5, then travel along the restored right strand.
 */
export function mailFrame(shot, t) {
  const second = shot === 'second';
  const phase = 2 * t;
  const curves = segmentCurves(shot, second ? phase : t, SWING_END);
  const letter = second && phase >= 1
    ? along(curves.right, ease(phase - 1))
    : along(curves.left, second ? 1 : ease(phase));
  return { frame: svgFrame(curves), letter };
}
