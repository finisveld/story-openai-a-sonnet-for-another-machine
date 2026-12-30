function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function validateCounts(total, paired) {
  if (!Number.isSafeInteger(total) || total < 0 || total > 0xffff_ffff) {
    throw new RangeError('total must be a valid array length');
  }
  if (!Number.isSafeInteger(paired) || paired < 0 || paired > total) {
    throw new RangeError('paired must be an integer between 0 and total');
  }
}

// Compare the original fractions, not the rounded percentage labels.
export function proofDifference(before, after) {
  validateCounts(before.total, before.paired);
  validateCounts(after.total, after.paired);

  // Cross products can exceed the safe integer range even for valid counts.
  const beforeTotal = BigInt(before.total);
  const afterTotal = BigInt(after.total);
  const beforePaired = BigInt(before.paired);
  const afterPaired = BigInt(after.paired);
  const denominator = beforeTotal * afterTotal;
  let pointChange = '—';
  if (denominator !== 0n) {
    const delta = afterPaired * beforeTotal - beforePaired * afterTotal;
    const magnitude = delta < 0n ? -delta : delta;
    // Round once in tenths of a percentage point, with ties away from zero.
    const tenths = (magnitude * 1000n + denominator / 2n) / denominator;
    const sign = tenths === 0n ? '' : (delta < 0n ? '-' : '+');
    pointChange = `${sign}${tenths / 10n}.${tenths % 10n}`;
  }

  return {
    pairedChange: Number(afterPaired - beforePaired),
    totalChange: Number(afterTotal - beforeTotal),
    pointChange,
  };
}

// A paper dot plot. Group paired items first, regardless of chronology.
export function proofRows(total, paired, cols) {
  validateCounts(total, paired);
  if (!Number.isSafeInteger(cols) || cols < 1) {
    throw new RangeError('cols must be a positive safe integer');
  }

  const rows = total === 0 ? 0 : Math.ceil(total / cols);
  const marks = Array.from({ length: total }, (_, i) => ({
    x: (i % cols) + 0.5,
    y: Math.floor(i / cols) + 0.5,
    paired: i < paired,
  }));
  // Round in tenths of a percent before formatting decimal ties.
  const percent = total === 0
    ? '—'
    : `${(Math.round((paired * 1000) / total) / 10).toFixed(1)}%`;

  function sample(progress) {
    if (!Number.isFinite(progress)) {
      throw new TypeError('progress must be a finite number');
    }

    // Start a row every beat, with each smoothstep fade lasting two beats.
    const beat = clamp01(progress) * (rows + 1);
    const opacity = new Array(total);
    for (let row = 0; row < rows; row += 1) {
      const t = clamp01((beat - row) / 2);
      const alpha = t * t * (3 - 2 * t);
      opacity.fill(alpha, row * cols, (row + 1) * cols);
    }
    return opacity;
  }

  function sampleBalanced(progress) {
    if (!Number.isFinite(progress)) {
      throw new TypeError('progress must be a finite number');
    }

    const t = clamp01(progress);
    const opacity = new Array(total).fill(0);
    revealGroup(opacity, 0, paired, t);
    revealGroup(opacity, paired, total - paired, t);
    return opacity;
  }

  return { rows, marks, percent, sample, sampleBalanced };
}

// Each group occupies a contiguous run in the original row-major order.
function revealGroup(opacity, start, count, t) {
  if (count === 0) return;

  const target = count * t;
  const boundary = Math.round(target);
  const offset = target - boundary;
  const next = start + boundary;
  opacity.fill(1, start, next);

  if (boundary === 0) {
    opacity[start] = target;
  } else if (boundary === count) {
    opacity[next - 1] = 1 + offset;
  } else {
    // Quadratic fades hand off smoothly across the nearest cell boundary.
    // They sum to 1 + offset, keeping the group total at exactly count * t.
    opacity[next - 1] = 1 - (0.5 - offset) ** 2 / 2;
    opacity[next] = (0.5 + offset) ** 2 / 2;
  }
}
