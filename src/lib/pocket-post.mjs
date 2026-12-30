// A single block moves from memory to an address while three follow behind.

const WIDTH = 64;
const HEIGHT = 38;
const LEFT = 48;
const RIGHT = 800 - WIDTH - LEFT;
const ROW_GAP = 52;
const LIFT = 18;
const HOLD = 1 / 8;
const STAGGER = 1 / 16;
const HIT_EPSILON = 1e-12; // Allow for round-off when undoing the SVG rotation.

function hitFrame(frame, x, y, slop) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(slop)) {
    throw new TypeError('x, y and slop must be finite numbers');
  }
  if (slop < 0) throw new RangeError('slop must be non-negative');

  let best = -1;
  let bestDistance = Infinity;
  let bestCenter = Infinity;
  for (const [i, envelope] of frame.entries()) {
    const dx = x - (envelope.x + WIDTH / 2);
    const dy = y - (envelope.y + HEIGHT / 2);
    const angle = envelope.turn * Math.PI / 180;
    const c = Math.cos(angle);
    const s = Math.sin(angle);

    // Undo the rotation, then measure distance to the nearest edge or corner.
    const outsideX = Math.max(0, Math.abs(dx * c + dy * s) - WIDTH / 2);
    const outsideY = Math.max(0, Math.abs(dy * c - dx * s) - HEIGHT / 2);
    const distance = Math.hypot(outsideX, outsideY);
    if (distance > slop + HIT_EPSILON) continue;

    const center = Math.hypot(dx, dy);
    const tied = Math.abs(distance - bestDistance) <= HIT_EPSILON;
    // Later entries are painted on top, so replace the winner on a full tie.
    if (distance < bestDistance - HIT_EPSILON || (tied && center <= bestCenter + HIT_EPSILON)) {
      best = i;
      bestDistance = distance;
      bestCenter = center;
    }
  }
  return best;
}

/**
 * Sample the envelopes in departure order at finite, normalized time t.
 * Times outside [0, 1] hold the nearest endpoint. No playback state is kept.
 * In the 800x300 viewBox, (x, y) is the unrotated 64x38 top-left corner;
 * turn is in SVG degrees around (x + 32, y + 19).
 *
 * sample.hit(t, x, y, slop = 0) returns the zero-based destination row or -1.
 * Point coordinates and the non-negative distance allowance are in viewBox
 * units. Prefer the nearest rectangle, then nearest center, then last painted.
 */
export function createPostRun(count = 4) {
  if (!Number.isInteger(count) || count < 1 || count > 5) {
    throw new RangeError('count must be an integer from 1 to 5');
  }

  const firstY = (300 - HEIGHT - (count - 1) * ROW_GAP) / 2;
  const duration = 1 - 2 * HOLD - (count - 1) * STAGGER;

  const sample = (t) => {
    if (!Number.isFinite(t)) {
      throw new TypeError('t must be a finite number');
    }

    return Array.from({ length: count }, (_, i) => {
      const elapsed = t - HOLD - i * STAGGER;
      const u = Math.max(0, Math.min(1, elapsed / duration));
      const p = u * u * (3 - 2 * u); // Ease into and out of each flight.
      const arch = 4 * p * (1 - p);

      // Tilt stays below 5 degrees, so each rotated box fits in 68x44.
      // Over 68 horizontal units the arch varies by at most 68 * 4 * 18 / 640
      // (< 8), leaving more than 44 vertical units between overlapping columns.
      return {
        x: LEFT + (RIGHT - LEFT) * p,
        y: firstY + i * ROW_GAP - LIFT * arch,
        turn: arch === 0 ? 0 : 12 * arch * (2 * p - 1),
        opacity: 1,
      };
    });
  };

  sample.hit = (t, x, y, slop = 0) => hitFrame(sample(t), x, y, slop);
  return sample;
}
