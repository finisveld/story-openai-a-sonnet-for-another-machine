function validatePcm(pcm, rate) {
  if (!(pcm instanceof Float32Array)) {
    throw new TypeError('pcm must be an interleaved stereo Float32Array');
  }
  if (pcm.length === 0 || pcm.length % 2 !== 0) {
    throw new RangeError('pcm must contain complete stereo frames');
  }
  if (!Number.isSafeInteger(rate) || rate <= 0) {
    throw new RangeError('rate must be a positive safe integer');
  }
}

function validateInput(pcm, rate, windowMs) {
  validatePcm(pcm, rate);
  if (!Number.isFinite(windowMs)) throw new TypeError('windowMs must be a finite number');
  if (windowMs <= 0) throw new RangeError('windowMs must be positive');
  const width = Math.max(1, Math.round(windowMs * rate / 1000));
  if (!Number.isSafeInteger(width)) throw new RangeError('window size exceeds safe frame range');
  return width;
}

// Keep the original whole-buffer validation, without a callback per sample.
function validateSamples(pcm) {
  for (let i = 0; i < pcm.length; i++) {
    if (!Number.isFinite(pcm[i])) throw new TypeError('pcm samples must be finite');
  }
}

// Measure [start, end) in frames. Only differences wholly inside this
// window belong to its reference; never count the join against itself.
function measureWindow(pcm, start, end, split) {
  let energy = 0;
  let peakL = 0;
  let peakR = 0;
  let maxStepL = 0;
  let maxStepR = 0;
  let sumL = 0;
  let sumR = 0;
  let energyL = 0;
  let energyR = 0;
  for (let frame = start; frame < end; frame++) {
    const i = 2 * frame;
    const l = pcm[i];
    const r = pcm[i + 1];
    energy += l * l + r * r;
    peakL = Math.max(peakL, Math.abs(l));
    peakR = Math.max(peakR, Math.abs(r));
    if (split) {
      sumL += l;
      sumR += r;
      energyL += l * l;
      energyR += r * r;
    }
    if (frame > start) {
      maxStepL = Math.max(maxStepL, Math.abs(l - pcm[i - 2]));
      maxStepR = Math.max(maxStepR, Math.abs(r - pcm[i - 1]));
    }
  }
  const frames = end - start;
  const stereo = {
    frames,
    rms: Math.sqrt(energy / (2 * frames)),
    peak: Math.max(peakL, peakR),
    maxStepL: frames > 1 ? maxStepL : null,
    maxStepR: frames > 1 ? maxStepR : null,
  };
  if (!split) return { stereo };
  return {
    stereo,
    left: {
      frames, mean: sumL / frames, rms: Math.sqrt(energyL / frames),
      peak: peakL, maxStep: stereo.maxStepL,
    },
    right: {
      frames, mean: sumR / frames, rms: Math.sqrt(energyR / frames),
      peak: peakR, maxStep: stereo.maxStepR,
    },
  };
}

// Flag only a step larger than both sides' maximum steps combined.
function checkStep(jump, beforeStep, afterStep) {
  if (beforeStep === null || afterStep === null) return null;
  return jump > beforeStep + afterStep;
}

function compareWindows(before, after, jump, possibleClick) {
  const peak = Math.max(before.peak, after.peak);
  return {
    jump, before, after, peak,
    relativePeakDiff: peak === 0 ? 0 : Math.abs(before.peak - after.peak) / peak,
    jumpToPeak: peak === 0 ? 0 : jump / peak,
    possibleClick,
  };
}

function measureJoin(pcm, width, frame, loop) {
  const next = loop ? 0 : frame;
  const before = measureWindow(pcm, Math.max(0, frame - width), frame, loop);
  const end = next + Math.min(width, pcm.length / 2 - next);
  const after = measureWindow(pcm, next, end, loop);
  const jumpL = Math.abs(pcm[2 * next] - pcm[2 * frame - 2]);
  const jumpR = Math.abs(pcm[2 * next + 1] - pcm[2 * frame - 1]);

  // A busy channel must not mask a cut in the other. Both channels have
  // the same window lengths, so both flags are null or both are booleans.
  const clickL = checkStep(jumpL, before.stereo.maxStepL, after.stereo.maxStepL);
  const clickR = checkStep(jumpR, before.stereo.maxStepR, after.stereo.maxStepR);
  const result = {
    frame, jumpL, jumpR,
    ...compareWindows(before.stereo, after.stereo, Math.max(jumpL, jumpR), clickL || clickR),
  };
  if (loop) {
    result.channels = {
      left: {
        ...compareWindows(before.left, after.left, jumpL, clickL),
        meanShift: after.left.mean - before.left.mean,
      },
      right: {
        ...compareWindows(before.right, after.right, jumpR, clickR),
        meanShift: after.right.mean - before.right.mean,
      },
    };
  }
  return result;
}

/**
 * Inspect decoded interleaved stereo PCM, without clipping or downmixing.
 * Each strictly increasing frame b joins b-1 to b. For a loop use inspectLoop.
 * The per-side window rounds to the nearest frame (at least one), clipped
 * to the buffer. before/after are time windows; L/R are audio channels.
 *
 * Amplitudes are linear. Each RMS includes both channels. jump is the
 * larger absolute channel step; peak is the largest absolute sample in
 * either window. relativePeakDiff = |before.peak - after.peak| / peak
 * and jumpToPeak = jump / peak (up to 2 for opposite polarities).
 * Both ratios are zero in silence. possibleClick is a listening cue, not
 * an audibility test; null means either window has fewer than two frames.
 */
export function inspectJoins(pcm, rate, boundaries, windowMs = 50) {
  const width = validateInput(pcm, rate, windowMs);
  if (!Array.isArray(boundaries)) throw new TypeError('boundaries must be an array');
  const total = pcm.length / 2;
  for (let i = 0; i < boundaries.length; i++) {
    const frame = boundaries[i];
    if (!Number.isSafeInteger(frame) || frame < 1 || frame >= total) {
      throw new RangeError(`boundaries[${i}] must be a whole frame strictly inside the clip`);
    }
    if (i > 0 && frame <= boundaries[i - 1]) {
      throw new RangeError('boundaries must be strictly increasing');
    }
  }
  validateSamples(pcm);
  return boundaries.map(frame => measureJoin(pcm, width, frame, false));
}

/**
 * Inspect only the last-to-first transition, without copying PCM. Returns
 * one join at frame N, as if a second copy started there. Each window is
 * clipped to N frames independently, so short loops can have overlapping
 * windows. As in inspectJoins, all input samples must be finite.
 *
 * channels.left/right use the same metrics and flags, each normalized to
 * its own peak. Signed window means and meanShift (head minus tail) help
 * distinguish a sustained offset from a transient; they are not a DC test.
 */
export function inspectLoop(pcm, rate, windowMs = 50) {
  const width = validateInput(pcm, rate, windowMs);
  validateSamples(pcm);
  return measureJoin(pcm, width, pcm.length / 2, true);
}

/**
 * Count uninterrupted quiet frames at the head and tail, not interior gaps.
 * Both absolute channel amplitudes must be strictly below the dBFS limit
 * (0 dBFS = 1). Silence here means below threshold, not necessarily zero.
 *
 * Head and tail are independent lengths. If allSilent, both span the full
 * clip; use uniqueFrames/uniqueMs for their union, never their sum.
 */
export function edgeSilence(pcm, rate, thresholdDb = -70) {
  validatePcm(pcm, rate);
  if (!Number.isFinite(thresholdDb)) throw new TypeError('thresholdDb must be a finite number');
  // Match the PCM precision so a sample stored at the limit is not quiet.
  const limit = Math.fround(10 ** (thresholdDb / 20));
  if (!Number.isFinite(limit) || limit === 0) {
    throw new RangeError('thresholdDb must yield a positive finite Float32 amplitude');
  }
  validateSamples(pcm);

  const total = pcm.length / 2;
  function quiet(frame) {
    return Math.abs(pcm[2 * frame]) < limit && Math.abs(pcm[2 * frame + 1]) < limit;
  }

  let headFrames = 0;
  while (headFrames < total && quiet(headFrames)) headFrames++;
  const allSilent = headFrames === total;

  // The first non-quiet frame, if present, also bounds the reverse scan.
  let last = total - 1;
  while (last > headFrames && quiet(last)) last--;
  const tailFrames = allSilent ? total : total - 1 - last;
  const uniqueFrames = allSilent ? total : headFrames + tailFrames;
  return {
    thresholdDb, allSilent,
    headFrames, headMs: headFrames * 1000 / rate,
    tailFrames, tailMs: tailFrames * 1000 / rate,
    uniqueFrames, uniqueMs: uniqueFrames * 1000 / rate,
  };
}
