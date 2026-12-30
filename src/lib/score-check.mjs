// All positions and lags are stereo frames, not interleaved sample indices.
function clip(pcm) {
  if (!(pcm instanceof Float32Array) || pcm.length % 2) {
    throw new TypeError('Expected interleaved stereo Float32Array PCM');
  }
  let power = 0;
  for (let i = 0; i < pcm.length; i++) {
    const sample = pcm[i];
    if (!Number.isFinite(sample)) throw new RangeError('Nonfinite PCM');
    power += sample * sample;
  }
  return {pcm, frames: pcm.length / 2, power, scale: power ? 1 / Math.sqrt(power) : 0};
}

// In-place radix-2 FFT. Reuse the permutation and twiddles for all blocks.
function fftPlan(size) {
  const reverse = new Uint32Array(size);
  const cos = new Float64Array(size / 2), sin = new Float64Array(size / 2);
  for (let i = 1; i < size; i++) {
    reverse[i] = (reverse[i >>> 1] >>> 1) + (i % 2) * (size / 2);
  }
  for (let i = 0; i < size / 2; i++) {
    const angle = 2 * Math.PI * i / size;
    cos[i] = Math.cos(angle);
    sin[i] = Math.sin(angle);
  }
  return function fft(re, im, inverse = false) {
    for (let i = 0; i < size; i++) {
      const j = reverse[i];
      if (i >= j) continue;
      const r = re[i], s = im[i];
      re[i] = re[j]; im[i] = im[j];
      re[j] = r; im[j] = s;
    }
    for (let half = 1; half < size; half *= 2) {
      const step = size / (2 * half);
      for (let start = 0; start < size; start += 2 * half) {
        for (let i = start, k = 0; i < start + half; i++, k += step) {
          const j = i + half, c = cos[k], s = inverse ? sin[k] : -sin[k];
          const r = re[j] * c - im[j] * s, t = re[j] * s + im[j] * c;
          re[j] = re[i] - r; im[j] = im[i] - t;
          re[i] += r; im[i] += t;
        }
      }
    }
    if (inverse) {
      for (let i = 0; i < size; i++) {
        re[i] /= size;
        im[i] /= size;
      }
    }
  };
}

function project(out, {pcm, frames, scale}, start, count, sign) {
  out.fill(0);
  const stop = Math.min(count, frames - start);
  for (let i = Math.max(0, -start); i < stop; i++) {
    const src = 2 * (start + i);
    out[i] = (pcm[src] + sign * pcm[src + 1]) * scale;
  }
}

// Each reference frame belongs to one block. Its actual window has a halo
// on both ends, so indices 0..span of the circular correlation are linear
// lags -back..ahead. Sum cross spectra before doing a single inverse FFT.
function correlations(x, y, back, ahead) {
  const span = back + ahead, frames = Math.min(x.frames, y.frames + back);
  // Bound workspace by the lag window, not the duration. At ±2048 this
  // gives 12288 new reference frames per 16384-point FFT on long clips.
  let size = 1;
  while (size < span + Math.min(frames, Math.max(1024, 2 * span))) size *= 2;
  const block = size - span, fft = fftPlan(size);
  const re = new Float64Array(size), im = new Float64Array(size);

  function correlate(sign) {
    const real = new Float64Array(size), imag = new Float64Array(size);
    for (let start = 0; start < frames; start += block) {
      const count = Math.min(block, frames - start);
      project(re, x, start, count, sign);
      project(im, y, start - back, count + span, sign);
      fft(re, im);
      // Pack two real inputs in one FFT Z=X+iY. Recover X,Y using the
      // conjugate bin, then accumulate conj(X)*Y (actual minus reference).
      for (let k = 0; k <= size / 2; k++) {
        const j = k ? size - k : 0;
        const xr = (re[k] + re[j]) / 2, xi = (im[k] - im[j]) / 2;
        const yr = (im[k] + im[j]) / 2, yi = (re[j] - re[k]) / 2;
        real[k] += xr * yr + xi * yi;
        imag[k] += xr * yi - xi * yr;
      }
    }
    for (let k = 1; k < size / 2; k++) {
      real[size - k] = real[k];
      imag[size - k] = -imag[k];
    }
    fft(real, imag, true);
    return real;
  }
  return {mid: correlate(1), side: correlate(-1)};
}

function framePower(pcm, frame) {
  const i = 2 * frame;
  return pcm[i] * pcm[i] + pcm[i + 1] * pcm[i + 1];
}

// As lag decreases, both ends of the overlap move only to the right.
// Keep O(maxLag) values rather than a prefix table for the entire clip.
function overlapFractions(x, y, back, ahead) {
  const fractions = new Float64Array(back + ahead + 1);
  let first = 0, end = 0, sum = 0, lastSignal = -1;
  for (let i = back + ahead; i >= 0; i--) {
    const lag = i - back, stop = Math.min(x.frames, y.frames - lag);
    while (end < stop) {
      const power = framePower(x.pcm, end);
      if (power) lastSignal = end;
      sum += power;
      end++;
    }
    while (first < -lag) sum -= framePower(x.pcm, first++);
    // A subtraction residue in a silent window must not become a match.
    if (first > lastSignal) sum = 0;
    fractions[i] = sum / x.power;
  }
  return fractions;
}

const MATCH_GAP = 0.01;

function findLag(x, y, maxLag, report) {
  const back = Math.min(maxLag, x.frames - 1), ahead = Math.min(maxLag, y.frames - 1);
  if (!back && !ahead) return 0;
  const {mid, side} = correlations(x, y, back, ahead);
  const a = overlapFractions(x, y, back, ahead), b = overlapFractions(y, x, ahead, back);
  let best = -Infinity, lag = null;
  for (let i = 0; i < a.length; i++) {
    const j = a.length - 1 - i;
    if (a[i] <= 0 || b[j] <= 0) continue;
    // Swapping L/R preserves mid and negates side. Reuse the two FFT
    // outputs for the normalized channel-order scores, not a new lag table.
    const norm = 2 * Math.sqrt(a[i] * b[j]);
    const normal = (mid[i] + side[i]) / norm, reversed = (mid[i] - side[i]) / norm;
    mid[i] = Math.max(-1, Math.min(1, normal));
    side[i] = Math.max(-1, Math.min(1, reversed));
    const score = Math.max(mid[i], side[i]), candidate = i - back;
    // Ignore roundoff in periodic ties without letting the peak drift.
    if (lag === null || score > best + 1e-10 ||
        (Math.abs(score - best) <= 1e-10 && Math.abs(candidate) < Math.abs(lag))) {
      best = Math.max(best, score);
      lag = candidate;
    }
  }
  if (report && lag !== null) reviewLags(mid, side, a, b, back, lag, report);
  return lag;
}

// The exclusion interval is centered on the final winner, not on zero.
// Inspect every feasible lag: the runner-up can be on the same broad peak
// while a slightly lower, distant periodic peak still invalidates timing.
function reviewLags(normal, reversed, a, b, back, lag, {stats, timing}) {
  const peak = lag + back, best = Math.max(normal[peak], reversed[peak]);
  const opposite = normal[peak] >= reversed[peak] ? reversed : normal;
  let second = -Infinity, outside = -Infinity, otherOrder = -Infinity;
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < a.length; i++) {
    const j = a.length - 1 - i;
    if (a[i] <= 0 || b[j] <= 0) continue;
    const score = Math.max(normal[i], reversed[i]);
    if (i !== peak && score > second) {
      second = score;
      stats.alternativeLag = i - back;
    }
    if (Math.abs(i - peak) > timing.toleranceSamples) {
      if (score > outside) {
        outside = score;
        timing.outsideLag = i - back;
      }
      continue;
    }
    // Even an acceptable timing difference must not conceal a competing
    // channel order or a materially different gain at a plausible lag.
    if (best - score >= MATCH_GAP) continue;
    otherOrder = Math.max(otherOrder, opposite[i]);
    // Whole-clip power factors cancel in the spread of overlap gains.
    const relativeDb = 10 * Math.log10(b[j] / a[i]);
    low = Math.min(low, relativeDb);
    high = Math.max(high, relativeDb);
  }
  if (stats.alternativeLag !== null) stats.lagGap = Math.max(0, best - second);
  if (timing.outsideLag !== null) timing.outsideGap = Math.max(0, best - outside);
  timing.swapGap = Math.max(0, best - otherOrder);
  timing.gainSpreadDb = high - low;
}

// Recompute both channel orders and the levels on the original, unscaled
// overlap. Padding and encoder tails outside that overlap do not affect dB.
function measure(x, y, lag, stats) {
  let i = 2 * Math.max(0, -lag), j = 2 * Math.max(0, lag);
  let xx = 0, yy = 0, normal = 0, reversed = 0;
  for (; i < x.length && j < y.length; i += 2, j += 2) {
    const l = x[i], r = x[i + 1], a = y[j], b = y[j + 1];
    xx += l * l + r * r;
    yy += a * a + b * b;
    normal += l * a + r * b;
    reversed += l * b + r * a;
  }
  if (!xx || !yy) return null;
  const norm = Math.sqrt(xx * yy);
  if (stats) stats.swapGap = Math.abs(normal - reversed) / norm;
  const similarity = Math.max(normal, reversed) / norm;
  return {
    lag,
    similarity: Math.max(-1, Math.min(1, similarity)),
    gainDb: 10 * Math.log10(yy / xx),
    swapped: reversed > normal
  };
}

/**
 * Compare read-only, interleaved stereo Float32Array PCM at a common rate
 * (Hz, no resampling). Search inclusive integer frame offsets ±maxLag.
 * Use excerpts much longer than maxLag: tiny overlaps can match by chance.
 * Return null for empty or silent PCM or if no overlap has signal in both.
 * Otherwise return {lag, similarity, gainDb, swapped}:
 *   reference frame i matches actual frame i + lag; positive means late.
 *   similarity is the maximum signed stereo cosine in [-1, 1] on overlap.
 *   gainDb is 20 log10(RMS(actual) / RMS(reference)) on that overlap.
 *   swapped means exchanging actual L/R improves the match. Ties favor
 *   the smallest absolute lag, then the earlier lag, then original order.
 */
export function compareAudio(reference, actual, options = {}) {
  return match(reference, actual, settings(options).maxLag);
}

function settings(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('Expected comparison options');
  }
  const {rate = 48000, maxLag = 2048} = options;
  if (!Number.isSafeInteger(rate) || rate <= 0) throw new RangeError('Invalid sample rate');
  if (!Number.isSafeInteger(maxLag) || maxLag < 0) throw new RangeError('Invalid maximum lag');
  return {rate, maxLag};
}

function match(reference, actual, maxLag, report) {
  const x = clip(reference), y = clip(actual);
  if (!x.power || !y.power) return null;
  const lag = findLag(x, y, maxLag, report);
  return lag === null ? null : measure(reference, actual, lag, report?.stats);
}

// One sequential pass at the selected lag. Count whole windows (including
// the final partial one), not individual samples above the noise floor.
// Do not trim the two tracks independently: that would erase codec delay.
function levels(x, y, lag, stats) {
  const startX = Math.max(0, -lag), startY = Math.max(0, lag);
  const frames = Math.min(x.length / 2 - startX, y.length / 2 - startY);
  stats.overlapFrames = frames;
  let peakX = -Infinity, peakY = -Infinity, activeX = 0, activeY = 0;
  for (let start = 0; start < frames; start += stats.windowFrames) {
    const count = Math.min(stats.windowFrames, frames - start);
    let xx = 0, yy = 0;
    for (let i = start; i < start + count; i++) {
      xx += framePower(x, startX + i);
      yy += framePower(y, startY + i);
    }
    const dbX = 10 * Math.log10(xx / (2 * count));
    const dbY = 10 * Math.log10(yy / (2 * count));
    peakX = Math.max(peakX, dbX);
    peakY = Math.max(peakY, dbY);
    const onX = dbX >= stats.floorDb, onY = dbY >= stats.floorDb;
    if (onX !== onY) stats.oneSidedFrames += count;
    if (!onX || !onY) continue;
    stats.activeFrames += count;
    activeX += xx;
    activeY += yy;
    const gain = dbY - dbX;
    stats.gainMinDb = Math.min(stats.gainMinDb ?? gain, gain);
    stats.gainMaxDb = Math.max(stats.gainMaxDb ?? gain, gain);
  }
  stats.referencePeakRmsDb = peakX;
  stats.actualPeakRmsDb = peakY;
  if (stats.activeFrames) stats.activeGainDb = 10 * Math.log10(activeY / activeX);
}

/**
 * One comparison plus conservative, per-field review flags, not probabilities.
 * result is exactly compareAudio's result (including null); confidence marks
 * whether to report lag, swapped and a single gainDb without qualification.
 * stats.lagGap compares the best two different lags after optimizing L/R;
 * swapGap compares the two channel orders at the chosen lag. Null means no
 * observation. Levels use aligned 20 ms stereo RMS windows, 1.0 = 0 dBFS.
 * floorDb (diagnostics only, default -70) excludes quiet windows from the
 * activeGainDb RMS ratio and local gain extrema, not from matching.
 * Both timing checks need two windows' worth of joint activity, similarity
 * >= 0.8 and an interior winner. confidence.lag requires an exact-sample
 * margin >= 0.01. timing.confident also accepts a broad peak if the best
 * candidate OUTSIDE lag ± lagTolerance trails by >= 0.01. No outside
 * candidate means no relaxation of the exact check. Only the searched
 * range is tested; this is precision around lag, NOT a test against zero.
 * lagTolerance counts stereo sample frames, inclusive. Default: half a
 * video frame at 30 fps; use Math.floor(rate / (2 * fps)) or 0 for exact.
 * Channel and gain checks use timing.confident. At plausible in-band lags
 * require a 0.01 margin to the opposite order and <= 1 dB gain spread,
 * respectively. Local gain variation, one-sided windows and gate bias still
 * disqualify a single gain estimate.
 *
 * For N total input frames and W feasible lags: O(N log(2+W)) time, O(W)
 * scratch beyond the PCM (fixed minimum FFT block on long inputs). Diagnostics
 * add O(N+W) time and O(1) space: no second FFT or per-window history.
 */
export function diagnoseAudio(reference, actual, options = {}) {
  const {rate, maxLag} = settings(options);
  const {floorDb = -70, lagTolerance = Math.floor(rate / 60)} = options;
  if (!Number.isFinite(floorDb) || floorDb > 0) throw new RangeError('Invalid RMS floor');
  if (!Number.isSafeInteger(lagTolerance) || lagTolerance < 0) {
    throw new RangeError('Invalid lag tolerance');
  }
  const timing = {
    toleranceSamples: lagTolerance, confident: false,
    outsideLag: null, outsideGap: null, swapGap: null, gainSpreadDb: null
  };
  const stats = {
    alternativeLag: null, lagGap: null, swapGap: null,
    floorDb, windowFrames: Math.max(1, Math.round(rate / 50)),
    overlapFrames: 0, activeFrames: 0, oneSidedFrames: 0,
    referencePeakRmsDb: null, actualPeakRmsDb: null,
    activeGainDb: null, gainMinDb: null, gainMaxDb: null
  };
  const result = match(reference, actual, maxLag, {stats, timing});
  const confidence = {lag: false, swapped: false, gainDb: false};
  if (!result) return {result, confidence, warnings: ['no-signal'], stats, timing};
  levels(reference, actual, result.lag, stats);

  const warnings = [];
  if (Math.min(stats.referencePeakRmsDb, stats.actualPeakRmsDb) < floorDb) {
    warnings.push('low-level');
  } else if (stats.activeFrames < 2 * stats.windowFrames) {
    warnings.push('short-activity');
  }
  if (result.similarity < 0.8) warnings.push('low-similarity');
  if (stats.lagGap === null) warnings.push('lag-untested');
  if (maxLag && Math.abs(result.lag) === maxLag) warnings.push('lag-at-limit');
  const usable = warnings.length === 0;
  confidence.lag = usable && stats.lagGap >= MATCH_GAP;
  timing.confident = confidence.lag || (usable && timing.outsideGap !== null &&
    timing.outsideGap >= MATCH_GAP);
  if (stats.lagGap !== null && stats.lagGap < MATCH_GAP) {
    warnings.push('ambiguous-lag');
    if (lagTolerance > 0) {
      if (timing.outsideGap === null) warnings.push('tolerance-untested');
      else if (timing.outsideGap < MATCH_GAP) warnings.push('ambiguous-outside-tolerance');
    }
  }

  // A mono tie is not evidence for the original channel order. A changing
  // level does not by itself invalidate a unique offset or channel match.
  const distinct = stats.swapGap >= MATCH_GAP &&
    (timing.swapGap === null || timing.swapGap >= MATCH_GAP);
  const varying = stats.gainMinDb !== null && stats.gainMaxDb - stats.gainMinDb > 1;
  const ambiguousGain = timing.gainSpreadDb !== null && timing.gainSpreadDb > 1;
  // Long, individually quiet tails can still bias the full-overlap RMS.
  const biased = stats.activeGainDb !== null && Math.abs(stats.activeGainDb - result.gainDb) > 1;
  if (!distinct) warnings.push('ambiguous-channels');
  if (varying) warnings.push('variable-gain');
  if (ambiguousGain) warnings.push('ambiguous-gain');
  if (stats.oneSidedFrames) warnings.push('one-sided-activity');
  if (biased) warnings.push('gain-bias');
  confidence.swapped = timing.confident && distinct;
  confidence.gainDb = timing.confident && !varying && !ambiguousGain && !biased && !stats.oneSidedFrames;
  return {result, confidence, warnings, stats, timing};
}
