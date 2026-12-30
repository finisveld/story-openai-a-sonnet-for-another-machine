// Dissolve registered photographs inside a fixed sticky stage.

function smoothstep(start, end, value) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

function checkCount(count) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer');
  }
}

// Use the reader's unrounded scroll origin and container-minus-stage height.
// Return distinct scroll targets, not photo indices: short runs can merge stops.
export function albumStops(count, start, travel) {
  checkCount(count);
  if (!Number.isFinite(start) || !Number.isFinite(travel)) {
    throw new RangeError('start and travel must be finite numbers');
  }
  if (count === 0) return [];

  // With less than one CSS pixel of travel, park on the first photograph.
  const stops = [Math.round(start)];
  if (count === 1 || travel < 1) return stops;

  const last = count - 1;
  for (let i = 1; i <= last; i++) {
    // Round the absolute coordinate only, never the origin or step size.
    const offset = i === last ? travel : (i * travel) / last;
    const y = Math.round(start + offset);
    if (y !== stops[stops.length - 1]) stops.push(y);
  }
  return stops;
}

// Measure end minus start in CSS pixels, using the unscaled stage width.
// 'scroll' leaves the gesture to the page; it never requests a viewer click.
export function albumSwipe(count, index, dx, dy, width) {
  checkCount(count);
  if (count === 0) return { action: 'scroll', index: -1 };
  if (!Number.isInteger(index) || index < 0 || index >= count) {
    throw new RangeError('index must identify a photo in the album');
  }
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(width) || width <= 0) {
    throw new RangeError('deltas must be finite and width must be finite and positive');
  }

  // Keep tap tolerance independent of the much larger turn threshold.
  if (Math.hypot(dx, dy) <= 8) return { action: 'tap', index };
  const turnDistance = Math.max(32, Math.min(72, width / 10));
  const horizontal = Math.abs(dx);
  if (horizontal < turnDistance || horizontal < 1.5 * Math.abs(dy)) {
    return { action: 'scroll', index };
  }

  const target = index + (dx < 0 ? 1 : -1);
  if (target < 0 || target >= count) return { action: 'edge', index };
  return { action: 'turn', index: target };
}

// The caller can request stills without reading browser preferences here.
export function createAlbum(count, { reducedMotion = false, continuous = false } = {}) {
  checkCount(count);
  const last = Math.max(0, count - 1);
  const longTake = continuous && !reducedMotion && count > 1;
  const peakZoom = longTake ? 0.125 : 0.06;

  return (p) => {
    const progress = Math.max(0, Math.min(1, p)) || 0;
    const position = progress * last;
    const active = Math.round(position);
    // Multiplying i / last by last can land just to either side of i.
    const atStop = Math.abs(position - active) <= Number.EPSILON * last;
    const shot = reducedMotion || atStop ? active : position;
    const back = Math.floor(shot);
    const t = shot - back;

    // Later DOM siblings paint on top. Keep the back opaque until covered,
    // then retire it behind the front. Center the visible blend on t = 0.5.
    const edge = 1 / 8;
    const frontOpacity = smoothstep(edge, 1 - edge, t);
    const backOpacity = 1 - smoothstep(1 - edge, 1, t);

    // Only the dissolve resets at each stop during a long take.
    const phase = longTake ? progress : t;
    const scale = 1 + peakZoom * Math.sin(Math.PI * phase) ** 2;
    const zoom = scale - 1;
    let x = 20 * zoom;
    let y = 10 * zoom;
    if (longTake && zoom > 0) {
      // Rise into the close-up, then sweep from left to right as it recedes.
      // Even after scaling, 32 * 1.125 < 50 keeps both axes inside the
      // centered crop margin of 50 * zoom percent on each side.
      const pan = smoothstep(1 / 3, 5 / 6, progress);
      x = (-24 + 54 * pan) * zoom;
      y = -32 * zoom;
    }

    return Array.from({ length: count }, (_, i) => ({
      opacity: i === back ? backOpacity : i === back + 1 ? frontOpacity : 0,
      scale,
      x,
      y,
      active: i === active,
    }));
  };
}
