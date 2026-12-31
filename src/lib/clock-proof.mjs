// Full-range gray8. Ignore weak reference differences (including faint
// antialiasing) and require at least a 2x2 patch's worth of evidence, not
// a percentage of the crop: a single clock segment may be all that changes.
const DETAIL = 24;
const MIN_PIXELS = 4;

function fit(actual, reference, other, changedPixels) {
  // Fit only a mild additive brightness shift. Unbounded normalization
  // could make a blank or a very different exposure look like the reference.
  let sum = 0;
  for (let i = 0; i < actual.length; i++) sum += actual[i] - reference[i];
  const bias = Math.max(-16, Math.min(16, sum / actual.length));

  let total = 0;
  let detail = 0;
  let contextMisses = 0;
  for (let i = 0; i < actual.length; i++) {
    const error = Math.abs(actual[i] - reference[i] - bias);
    total += error;
    if (Math.abs(reference[i] - other[i]) >= DETAIL) detail += error;
    else if (error > 80) contextMisses++;
  }
  return { bias, mae: total / actual.length, detailMae: detail / changedPixels, contextMisses };
}

function identify(actual, before, after, changedPixels, separation) {
  const first = fit(actual, before, after, changedPixels);
  const second = fit(actual, after, before, changedPixels);
  const best = first.detailMae < second.detailMae ? first : second;
  const margin = Math.abs(first.detailMae - second.detailMae);
  let state;
  // Whole-crop MAE checks the backdrop. Also reject a segment's worth of
  // gross errors off the mask: missing common ink on a mostly blank crop
  // can be invisible to whole-crop MAE and still win the detail comparison.
  if (best.mae > 18 || best.contextMisses >= changedPixels) {
    state = 'mismatch';
  } else if (margin < separation / 3) {
    state = 'uncertain'; // e.g. a blended frame, not a clean switch
  } else if (best.detailMae > Math.min(36, separation / 2)) {
    state = 'mismatch'; // nearer than the alternative, but not close
  } else {
    state = best === first ? 'before' : 'after';
  }
  return { state, before: first, after: second };
}

function timing(left, right) {
  if (left === 'mismatch' || right === 'mismatch') return 'mismatch';
  if (left === 'uncertain' || right === 'uncertain') return 'uncertain';
  if (left === right) return left === 'before' ? 'late' : 'early';
  return left === 'before' ? 'match' : 'reversed';
}

/**
 * Compare equal-sized, aligned gray8 renderer and decoded crops from the
 * two frames bracketing the expected switch. A/B are the before/after
 * references: AB is match, BB early, AA late, BA reversed. A poor fit on
 * either side yields mismatch; otherwise weak evidence yields uncertain.
 * Two frames cannot establish how early/late or correct misregistration.
 *
 * separation is mean reference contrast on changedPixels. Per decoded crop,
 * each fit reports signed brightness bias (actual minus reference), corrected
 * mean absolute errors on the whole crop and changed pixels, and a count of
 * large residuals elsewhere. Units are gray levels, not probabilities.
 * Insufficient reference detail yields uncertain with no fits. Thresholds
 * assume mild codec noise, not scaling, arbitrary animation or heavy blur.
 * Linear time, constant extra space; no decoding or mutation.
 */
export function compareClock(before, after, actualBefore, actualAfter) {
  const crops = [before, after, actualBefore, actualAfter];
  if (!crops.every(crop => crop instanceof Uint8Array)) {
    throw new TypeError('All four crops must be Uint8Array gray8 images');
  }
  const pixels = before.length;
  if (!pixels || crops.some(crop => crop.length !== pixels)) {
    throw new RangeError('Crops must have equal, nonzero lengths');
  }

  let changedPixels = 0;
  let contrast = 0;
  for (let i = 0; i < pixels; i++) {
    const delta = Math.abs(before[i] - after[i]);
    if (delta < DETAIL) continue;
    changedPixels++;
    contrast += delta;
  }
  const separation = changedPixels ? contrast / changedPixels : 0;
  const evidence = { pixels, changedPixels, separation };
  if (changedPixels < MIN_PIXELS) {
    return { status: 'uncertain', ...evidence, actualBefore: null, actualAfter: null };
  }

  const left = identify(actualBefore, before, after, changedPixels, separation);
  const right = identify(actualAfter, before, after, changedPixels, separation);
  return { status: timing(left.state, right.state), ...evidence, actualBefore: left, actualAfter: right };
}
