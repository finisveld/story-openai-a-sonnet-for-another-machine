// Decoder reports have no sample-rate field. Both encodes must use 48 kHz.
const framesPerMs = 48;
const edge = 50 * framesPerMs;
const minimum = 2000 * framesPerMs;

// Recover exact sample positions from decoder timestamps where possible,
// without rounding arbitrary fractional milliseconds to whole frames.
function localFrame(ms, frames) {
  if (ms <= 0) return 0;
  if (ms >= frames / framesPerMs) return frames;
  const position = ms * framesPerMs;
  const nearest = Math.round(position);
  return nearest / framesPerMs === ms ? nearest : position;
}

function appendRanges(target, report, key, offset) {
  if (!Array.isArray(report[key])) throw new TypeError(`Expected ${key} array`);
  for (const range of report[key]) {
    const {startMs, endMs, channel} = range;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      throw new RangeError(`Invalid ${key} interval`);
    }
    const start = offset + localFrame(startMs, report.frames);
    const end = offset + localFrame(endMs, report.frames);
    const interval = {start, end};
    if (key === 'dropouts' && channel !== undefined) {
      if (channel !== 'left' && channel !== 'right') throw new RangeError('Invalid dropout channel');
      interval.channel = channel;
    }
    if (start < end) target.push(interval);
  }
}

// Only touches private copies. Join touching fragments across chapter cuts
// before applying any duration filter, including fragments shorter than 2 s.
function union(ranges) {
  ranges.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const current of ranges) {
    const last = merged[merged.length - 1];
    if (last && current.start <= last.end) last.end = Math.max(last.end, current.end);
    else merged.push(current);
  }
  return merged;
}

function asMs({start, end, channel}) {
  const interval = {startMs: start / framesPerMs, endMs: end / framesPerMs};
  if (channel !== undefined) interval.channel = channel;
  return interval;
}

// Source minus the other encode's silences expanded at both edges. Both
// lists are sorted unions; one long mask may intersect several source runs.
function residual(source, masks) {
  const result = [];
  function keep(start, end) {
    if (end - start >= minimum) result.push(asMs({start, end}));
  }
  let index = 0;
  for (const {start, end} of source) {
    let cursor = start;
    while (index < masks.length && masks[index].start - edge < end) {
      const mask = masks[index];
      keep(cursor, mask.start - edge);
      cursor = Math.max(cursor, mask.end + edge);
      if (cursor >= end) break;
      index++;
    }
    keep(cursor, end);
  }
  return result;
}

// Scale before squaring: even finite linear RMS values can overflow when
// squared. Zero-frame chapters have no weight, including in the scale.
function weightedRms(parts, key, frames) {
  let scale = 0;
  for (const part of parts) {
    if (part.frames) scale = Math.max(scale, part[key]);
  }
  if (!scale) return 0;
  let power = 0;
  for (const part of parts) {
    if (part.frames) power += part.frames * (part[key] / scale) ** 2;
  }
  return scale * Math.sqrt(power / frames);
}

function gainDb(reference, actual) {
  if (actual === reference) return 0;
  if (!actual || !reference) return null;
  // Subtract logs rather than forming a potentially unrepresentable ratio.
  return 20 * (Math.log10(actual) - Math.log10(reference));
}

function assemble(reports) {
  let frames = 0;
  const dropouts = [], antiPhase = [], silences = [];
  for (const report of reports) {
    if (!report || typeof report !== 'object' || Array.isArray(report)) {
      throw new TypeError('Expected stereo report');
    }
    if (!Number.isSafeInteger(report.frames) || report.frames < 0 ||
        !Number.isSafeInteger(frames + report.frames)) throw new RangeError('Invalid frame count');
    for (const key of ['leftRms', 'rightRms']) {
      if (!Number.isFinite(report[key]) || report[key] < 0) throw new RangeError(`Invalid ${key}`);
    }
    appendRanges(dropouts, report, 'dropouts', frames);
    appendRanges(antiPhase, report, 'antiPhase', frames);
    appendRanges(silences, report, 'silences', frames);
    frames += report.frames;
  }
  const quiet = union(silences);
  const summary = {
    frames,
    leftRms: weightedRms(reports, 'leftRms', frames),
    rightRms: weightedRms(reports, 'rightRms', frames),
    dropouts: dropouts.map(asMs),
    antiPhase: antiPhase.map(asMs),
    silences: quiet.map(asMs)
  };
  return {summary, quiet};
}

/**
 * Compare ordered chapter reports with a master, all at 48 kHz, time zero
 * aligned. Each input report and each output summary has the same fields:
 *   {frames, leftRms, rightRms, dropouts, antiPhase, silences}.
 * Frames and their sum must be nonnegative safe integers; linear RMS must
 * be finite and nonnegative. All three interval arrays are required; reject
 * nonfinite or reversed endpoints and discard empty ranges after clipping.
 * Returns JSON evidence, not a pass/fail decision:
 *   joined, master: chapter aggregate and full encode on the common timeline;
 *   framesMatch: exact frame equality (no rescaling on mismatch);
 *   gainDb.{left,right}: master relative to joined; null for one-sided
 *     silence, 0 for equal levels including two silent versions;
 *   addedSilences, removedSilences: master-only and joined-only residuals
 *     respectively, >= 2 s after allowing +/-50 ms on the opposing ranges.
 * Ranges are half-open {startMs,endMs}, clipped to each source before
 * shifting. Only silences are unioned; phase and dropout evidence stays
 * separate, preserving optional dropout channel. Empty inputs have zero RMS.
 * Boundary fragments omitted by upstream meters cannot be reconstructed.
 */
export function reviewStereo(parts, master) {
  if (!Array.isArray(parts)) throw new TypeError('Expected ordered parts array');
  const joined = assemble(parts);
  const full = assemble([master]);
  return {
    joined: joined.summary,
    master: full.summary,
    framesMatch: joined.summary.frames === full.summary.frames,
    gainDb: {
      left: gainDb(joined.summary.leftRms, full.summary.leftRms),
      right: gainDb(joined.summary.rightRms, full.summary.rightRms)
    },
    addedSilences: residual(full.quiet, joined.quiet),
    removedSilences: residual(joined.quiet, full.quiet)
  };
}
