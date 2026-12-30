// Four equal typographic wheels with a common phase to carry a duration in seconds.
function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function clockTime(seconds, progress, linear) {
  if (seconds === 0 || progress <= 0) return 0;
  if (progress >= 1) return seconds;

  const elapsed = seconds * (linear ? progress : smoothstep(progress));
  // A few ulps of roundoff can leave an exact stop on the previous digit.
  const nearest = Math.round(elapsed);
  return Math.abs(elapsed - nearest) <= 4 * Number.EPSILON * seconds
    ? nearest
    : elapsed;
}

/**
 * Return MMSS from left to right. `next` is the adjacent digit on the wheel,
 * even when stationary. The same progress always gives the same frame.
 * Pass { linear: true } for already eased progress. This bypasses the clock's
 * smoothstep, not the local easing of the wheels that carry.
 */
export function dialRows(seconds, progress, options = null) {
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 3599) {
    throw new RangeError('seconds must be an integer from 0 to 3599');
  }
  if (!Number.isFinite(progress)) {
    throw new TypeError('progress must be a finite number');
  }

  const elapsed = clockTime(seconds, progress, options?.linear === true);
  const whole = Math.floor(elapsed);
  const fraction = elapsed - whole;
  const carry = smoothstep(fraction);

  function wheel(period, radix, phase) {
    const current = Math.floor(whole / period) % radix;
    // Only move if the upcoming second ticks this wheel forward.
    const offset = (whole + 1) % period === 0 ? phase : 0;
    return { current, next: (current + 1) % radix, offset };
  }

  return [
    wheel(600, 6, carry),
    wheel(60, 10, carry),
    wheel(10, 6, carry),
    wheel(1, 10, fraction),
  ];
}
