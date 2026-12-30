// Pure page model for a reversible scroll animation. Units are CSS pixels.
// The renderer needs the front clip, folded-over clip and crease in stage
// coordinates. No input device, tap timing or external state is available.

// Keep margin >= 0. Snap roundoff at the boundary to zero: an on-line
// vertex is kept once, and only strict crossings need interpolation.
function clip(points, margin, scale) {
  if (!points.length) return [];
  const tolerance = 32 * Number.EPSILON * scale;
  const side = ([x, y]) => {
    const d = margin(x, y);
    return Math.abs(d) <= tolerance ? 0 : d;
  };

  const result = [];
  let a = points[points.length - 1];
  let da = side(a);
  for (const b of points) {
    const db = side(b);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      result.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
    if (db >= 0) result.push(b);
    a = b;
    da = db;
  }
  return result.length >= 3 ? result : [];
}

// Top intercept in page widths. The crease runs left by k widths from
// top to bottom. At either corner the triangular cap has area k/2.
function intercept(p, k) {
  const cap = k / 2;
  // Invert the opening triangle's area, then sweep a trapezoid at the
  // same area rate. This exposes real paper even at small progress.
  if (p < cap) return 1 + k - Math.sqrt(2 * k * p);
  const remaining = 1 - p;
  if (remaining >= cap) return remaining + cap;
  // Match position and speed at the last corner. A quadratic instead of
  // another square root bounds the final speed at 3 widths per unit p.
  return remaining * (3 - remaining / cap);
}

// Limit both the horizontal run on narrow pages and the angle from
// vertical on wide ones. The ordinary turn uses this fixed slope.
function creaseRun(width, height) {
  const valid = Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0;
  return valid ? Math.min(0.30 * width, 0.40 * height) : 0;
}

function rectangle(width, height) {
  return [[0, 0], [width, 0], [width, height], [0, height]];
}

export function leaf(width, height, progress) {
  const run = creaseRun(width, height);
  const slope = run ? run / height : 0;
  const tilt = slope > 0 ? slope : 0.40;
  const nx = 1 / Math.hypot(1, tilt);
  const ny = tilt * nx;
  const extent = run ? nx * width + ny * height : 0;
  if (!slope || !Number.isFinite(extent) || progress >= 1) {
    return { face: [], reverse: [], nx, ny, offset: 0 };
  }
  if (!(progress > 0)) return { face: rectangle(width, height), reverse: [], nx, ny, offset: extent };

  const offset = Math.min(extent, nx * width * intercept(progress, run / width));
  return cutSheet(width, height, nx, ny, offset);
}

// A resting dog-ear, driven by raw scroll progress (no host-side minimum).
export function liftedLeaf(width, height, progress) {
  const run = creaseRun(width, height);
  // Join halfway through leaf's opening area interval, while the cut is
  // still a triangle. Its right-edge depth there is height / sqrt(2).
  const join = run ? (run / width) / 4 : 0;
  if (!join || progress >= join) return leaf(width, height, progress);

  // Measure up from the bottom: b is the crease on the right edge and
  // y is the reflected corner. Reflection gives y = 2*b*ny^2. Animating
  // these two depths avoids the tip dipping back as the crease rotates.
  const slope = run / height;
  const endB = height * Math.SQRT1_2;
  const endY = endB * (2 * slope * slope / (1 + slope * slope));
  // At 45 degrees the cut and its reflection fit the SAME square.
  const side = Math.min(0.045 * width, 0.085 * height, 0.8 * endY);
  if (!side) return leaf(width, height, progress);

  // Hermite blend: zero initial velocity, then leaf's sqrt(p) velocity
  // (end / 2 in normalized time). side <= 0.8 * end keeps both depths
  // increasing; the bottom inset b*sqrt(y/(2*b-y)) thus also increases.
  const t = progress > 0 ? progress / join : 0;
  const rest = side * (1 - t) ** 2 * (1 + 2 * t);
  const sweep = t * t * (2.5 - 1.5 * t);
  const b = rest + endB * sweep;
  const y = rest + endY * sweep;
  const ny2 = 0.5 * (y / b);
  const nx = Math.sqrt(1 - ny2);
  const ny = Math.sqrt(ny2);
  const offset = nx * width + ny * (height - b);
  if (!Number.isFinite(offset)) return leaf(width, height, progress);
  return cutSheet(width, height, nx, ny, offset);
}

function cutSheet(width, height, nx, ny, offset) {
  const gap = (x, y) => offset - nx * x - ny * y;
  const scale = Math.max(width, ny * height);
  const face = clip(rectangle(width, height), gap, scale);

  // Reflection is its own inverse. A point P on the face is covered by
  // the back iff P + 2*gap(P)*n was on the original sheet. This preimage
  // is already on the turned side, with both coordinates nonnegative.
  // Only its right and bottom bounds remain. Clipping the face by these
  // two half-planes keeps both layers in the same clockwise screen order.
  // Use half margins so we never need to double a large distance.
  const right = clip(face, (x, y) => (width - x) / 2 - nx * gap(x, y), scale);
  const reverse = clip(right, (x, y) => (height - y) / 2 - ny * gap(x, y), Math.max(width, height));
  return { face, reverse, nx, ny, offset };
}
