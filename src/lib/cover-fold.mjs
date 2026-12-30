// Four adjacent book covers line up to reveal a single continuous picture.

const STAGGER = 0.15;
const HOLD_START = 0.85;

function checkCount(count) {
  if (!Number.isInteger(count) || count < 2 || count > 8) {
    throw new RangeError('count must be an integer from 2 to 8');
  }
}

// Offsets are percentages of one cover, not of the whole row. Turns are degrees.
export function createCoverFold(count = 4) {
  checkCount(count);

  const center = (count - 1) / 2;
  const spacing = Math.min(6, 12 / center);
  const duration = HOLD_START - Math.floor(center) * STAGGER;

  const covers = Array.from({ length: count }, (_, index) => {
    const distance = index - center;
    // Ring zero is the middle book or the middle pair.
    const ring = Math.floor(Math.abs(distance));
    const x = distance * spacing;
    return {
      x,
      y: (index % 2 === 0 ? -1 : 1) * (2 + ring / 2),
      turn: x / 3,
      delay: ring * STAGGER,
    };
  });

  return function fold(t = 0) {
    return covers.map(({ x, y, turn, delay }) => {
      const u = t > delay ? (t - delay) / duration : 0;
      if (u >= 1) return { x: 0, y: 0, turn: 0, opacity: 1 };

      // Smoothstep fades monotonically. The extra motion term gives a 2.4%
      // overshoot at u = 0.8, with zero velocity at both ends and no history.
      const eased = u * u * (3 - 2 * u);
      const remaining = 1 - eased - 5 * (u * (1 - u)) ** 2;
      return {
        x: x * remaining,
        y: y * remaining,
        turn: turn * remaining,
        opacity: 1 - 0.06 * (1 - eased),
      };
    });
  };
}

// Start one sheet per beat, with two beats for each descent. Normalize first
// so the last landing is exactly HOLD_START, regardless of the row length.
export function createStairReveal(count = 4) {
  checkCount(count);
  const beatTime = beat => HOLD_START * (beat / (count + 1));
  const sheets = Array.from({ length: count }, (_, i) => ({
    start: beatTime(i),
    end: beatTime(i + 2),
    position: i / (count - 1),
  }));

  return function reveal(t = 0) {
    return sheets.map(({ start, end, position }) => {
      if (t >= end) return { x: 0, y: 0, turn: 0, opacity: 1 };

      // Smoothstep the time left: no bounce, with zero speed at both ends.
      const u = t > start ? (end - t) / (end - start) : 1;
      const lift = u * u * (3 - 2 * u);
      // Keep the left edge anchored and fan the waiting sheets slightly right.
      const drift = position * lift;
      return {
        x: 6 * drift,
        y: -(12 + 12 * position) * lift,
        turn: 0.6 * drift,
        opacity: 1 - (0.04 + 0.06 * position) * lift,
      };
    });
  };
}

// CSS-pixel clips relative to a device-aligned tray origin. In each clip,
// place the same full-width image at -left, not at a percentage of the clip.
// An empty array means the host should use the unsliced image instead.
export function coverSlices(width, count, dpr) {
  checkCount(count);
  if (!Number.isFinite(width) || width < 0) {
    throw new RangeError('width must be finite and non-negative');
  }
  if (!Number.isFinite(dpr) || dpr <= 0) {
    throw new RangeError('dpr must be finite and positive');
  }

  const pixels = width * dpr;
  if (pixels > Number.MAX_SAFE_INTEGER) {
    throw new RangeError('device width exceeds safe pixel precision');
  }
  if (pixels < count) return [];

  const slices = [];
  let left = 0;
  for (let i = 1; i < count; i++) {
    // Snap shared cuts, not individual widths. On very narrow trays reserve
    // at least one device pixel for each remaining cover.
    const nearest = Math.round((pixels * i) / count);
    const latest = Math.floor(pixels) - (count - i);
    const right = Math.min(nearest, latest) / dpr;
    slices.push({ left, width: right - left });
    left = right;
  }
  // The outer edge belongs to the original image, even between device pixels.
  slices.push({ left, width: width - left });
  return slices;
}
