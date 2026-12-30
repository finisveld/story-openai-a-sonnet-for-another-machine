// Fixed, full-range gray8 thresholds: a cut or an entirely frozen film must
// not change what counts as noise elsewhere in the film.
const STILL_RMS = 2.5;
// A 2x2 glint shifted to a disjoint spot at 50 levels of contrast gives
// only 20,000 squared error vs the 96x54 budget of 32,400. Look for two
// edge-neighbors changing by ~4% of full scale, well above +/-1 wobble.
const DETAIL_DELTA = 10;
const BLANK_MARGIN = 8;
const BLANK_COVERAGE = 0.99;

/**
 * Scan packed grayscale samples for human review, not automatic rejection.
 * Frame i normally covers [i / rate, (i + 1) / rate) seconds. Optional
 * durationMs ends the last sample early: it must be strictly after that
 * sample's timestamp and at most frames * 1000 / rate (the default).
 * For zero frames only 0 is valid. Fractional milliseconds are not rounded.
 * Return the frame count and independent lists of holds (>= 3 s) and
 * black/white blanks (>= 1 s). A long blank can also be a hold.
 *
 * At 2 fps boundaries have 500 ms granularity. Changes between samples,
 * chroma-only motion and features lost in downsampling are invisible.
 * Below the RMS limit, weak changes or isolated pixels without a changed
 * neighbor can still look stationary. A hold isn't proof of a source freeze.
 */
export function scanPicture(bytes, options = {}) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('bytes must be a Uint8Array');
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }
  const { width = 96, height = 54, rate = 2 } = options;
  if (!Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0) {
    throw new RangeError('width and height must be positive safe integers');
  }
  const size = width * height;
  if (!Number.isSafeInteger(size) || bytes.length % size !== 0) {
    throw new RangeError('Expected whole frames of safe integer size');
  }
  const frames = bytes.length / size;
  const sampleMs = frame => (frame * 1000) / rate;
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(sampleMs(frames))) {
    throw new RangeError('rate must be finite and positive with a finite duration in ms');
  }
  const nominalEndMs = sampleMs(frames);
  const { durationMs = nominalEndMs } = options;
  if (!Number.isFinite(durationMs) || durationMs > nominalEndMs ||
      (frames === 0 ? durationMs !== 0 : durationMs <= sampleMs(frames - 1))) {
    throw new RangeError('durationMs must end within the last sample (0 for empty input)');
  }

  const still = [];
  const black = [];
  const white = [];
  function longEnough(start, end, seconds) {
    // Only a clipped tail needs a time comparison. Full samples retain the
    // frame-count test so fractional timestamps can't round a match down.
    if (end === frames && durationMs < nominalEndMs) {
      return durationMs >= sampleMs(start) + seconds * 1000;
    }
    return end - start >= seconds * rate;
  }

  function append(list, start, end, seconds) {
    if (!longEnough(start, end, seconds)) return;
    list.push({ startMs: sampleMs(start), endMs: end === frames ? durationMs : sampleMs(end) });
  }

  // Test temporal differences, not edges in the picture. An isolated
  // outlier still contributes to global RMS but can't trip the local test.
  // Looking left and above covers every edge-sharing pair without a map.
  function changed(frame, reference, tolerance = 1) {
    const here = frame * size;
    const base = reference * size;
    const maxError = (STILL_RMS * tolerance) ** 2 * size;
    const detail = DETAIL_DELTA * tolerance;
    let error = 0;
    for (let i = 0; i < size; i++) {
      const delta = bytes[here + i] - bytes[base + i];
      error += delta * delta;
      if (error > maxError) return true;
      if (Math.abs(delta) < detail) continue;
      if (i % width !== 0 && Math.abs(bytes[here + i - 1] - bytes[base + i - 1]) >= detail) return true;
      if (i >= width && Math.abs(bytes[here + i - width] - bytes[base + i - width]) >= detail) return true;
    }
    return false;
  }

  // Only refine shots that gradually left the noise band. Restarting the
  // same 2.5-level allowance at every crossing would tile a one-level/sec
  // fade with three-second 'holds'. Halve both tolerances in drifting
  // shots only. Shots are disjoint, so this costs at most one extra pass.
  function appendShot(start, end, drifting) {
    if (drifting && longEnough(start, end, 3)) {
      for (let frame = start + 1; frame < end; frame++) {
        if (changed(frame, start, 0.5)) {
          append(still, start, frame, 3);
          start = frame;
        }
      }
    }
    append(still, start, end, 3);
  }

  // Allow a few dirty pixels, but require the rest within ~3% of an endpoint
  // so a dim shot or a bright background alone needn't be a blank.
  const minCoverage = BLANK_COVERAGE * size;
  let shotStart = 0;
  let drifting = false;
  let blankStart = 0;
  let blank = null;
  for (let frame = 0; frame < frames; frame++) {
    const here = frame * size;
    let dark = 0;
    let light = 0;
    for (let i = 0; i < size; i++) {
      const value = bytes[here + i];
      if (value <= BLANK_MARGIN) dark++;
      else if (value >= 255 - BLANK_MARGIN) light++;
    }

    // A sudden jump separates shots even if both sides resemble the anchor.
    // Check the anchor for accumulated change only if it isn't the previous
    // frame and we haven't already marked the shot for refinement.
    if (frame > 0 && changed(frame, frame - 1)) {
      appendShot(shotStart, frame, drifting);
      shotStart = frame;
      drifting = false;
    } else if (!drifting && frame > shotStart + 1 && changed(frame, shotStart)) {
      drifting = true;
    }

    const next = dark >= minCoverage ? black : light >= minCoverage ? white : null;
    if (next !== blank) {
      if (blank) append(blank, blankStart, frame, 1);
      blank = next;
      blankStart = frame;
    }
  }
  appendShot(shotStart, frames, drifting);
  if (blank) append(blank, blankStart, frames, 1);
  return { frames, still, black, white };
}

function checkRanges(ranges, name, allowOverlap) {
  if (!Array.isArray(ranges)) throw new TypeError(`${name} must be an array`);
  let earliest = 0;
  for (const range of ranges) {
    if (!range || typeof range !== 'object') throw new TypeError(`${name} entries must be ranges`);
    const { startMs, endMs } = range;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs < startMs) {
      throw new RangeError(`${name} needs finite bounds with 0 <= startMs <= endMs`);
    }
    if (startMs < earliest) {
      throw new RangeError(allowOverlap ? `${name} must be sorted by startMs` :
        `${name} must be sorted and disjoint`);
    }
    earliest = allowOverlap ? startMs : endMs;
  }
}

/**
 * Subtract authored holds from measured stills. Both arrays use half-open
 * {startMs, endMs} ranges sorted by startMs. Measured holds must be disjoint;
 * touching holds stay separate across cuts. Allowed ranges may overlap or nest.
 * Keep each nonempty remainder of at least minMs, not their combined duration.
 * Linear in both inputs, without modifying them or materializing their union.
 */
export function unplannedHolds(still, allowed, minMs = 3000) {
  if (!Number.isFinite(minMs) || minMs < 0) {
    throw new RangeError('minMs must be finite and nonnegative');
  }
  checkRanges(still, 'still', false);
  checkRanges(allowed, 'allowed', true);

  const result = [];
  function keep(startMs, endMs) {
    if (endMs > startMs && endMs >= startMs + minMs) result.push({ startMs, endMs });
  }

  let next = 0;
  let cursor = 0;
  for (const { startMs, endMs } of still) {
    // An allowance can cover several measured holds. Carry its furthest end
    // across cuts, and never move backwards for an overlapping allowance.
    cursor = Math.max(cursor, startMs);
    while (next < allowed.length && allowed[next].startMs < endMs) {
      const plan = allowed[next++];
      if (plan.startMs === plan.endMs) continue;
      keep(cursor, plan.startMs);
      cursor = Math.max(cursor, plan.endMs);
    }
    keep(cursor, endMs);
  }
  return result;
}
