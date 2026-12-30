import { inspectJoins } from './cue-envelope.mjs';

// Use the same Float32 amplitude threshold as edgeSilence at -70 dBFS.
const QUIET_LIMIT = Math.fround(10 ** (-70 / 20));

function summarize(pcm, rate, start, end) {
  const frames = end - start;
  if (frames === 0) {
    return { frames, rms: 0, peak: 0, leftRms: 0, rightRms: 0, quietMs: 0 };
  }

  let energy = 0;
  let leftEnergy = 0;
  let rightEnergy = 0;
  let peak = 0;
  let quietFrames = 0;
  for (let frame = start; frame < end; frame++) {
    const left = pcm[2 * frame];
    const right = pcm[2 * frame + 1];
    const framePeak = Math.max(Math.abs(left), Math.abs(right));
    peak = Math.max(peak, framePeak);
    if (framePeak < QUIET_LIMIT) quietFrames++;

    const l2 = left * left;
    const r2 = right * right;
    leftEnergy += l2;
    rightEnergy += r2;
    energy += l2 + r2; // Match inspectJoins' stereo accumulation order.
  }
  return {
    frames,
    rms: Math.sqrt(energy / (2 * frames)),
    peak,
    leftRms: Math.sqrt(leftEnergy / frames),
    rightRms: Math.sqrt(rightEnergy / frames),
    quietMs: quietFrames * 1000 / rate,
  };
}

/**
 * Review one nonempty [startFrame, endFrame) passage in a short interleaved
 * stereo Float32Array. Indices are local to pcm; rate is in frames/second.
 * before and after include up to the nearest two seconds each, without
 * padding. Missing context has frames = 0 and all other fields zero.
 *
 * Levels are linear, unweighted sample RMS and absolute sample peak, not
 * perceptual loudness or true peak. quietMs sums all frames in the segment
 * with BOTH magnitudes strictly below -70 dBFS (1 = full scale), including
 * isolated quiet frames. It does not diagnose a dropout or judge a pause.
 *
 * joins contains the unmodified inspectJoins results in frame order, only
 * for endpoints with samples on both sides. A join at b compares b-1 to b.
 * The default 50 ms side windows may overlap for a short passage. The
 * possibleClick field is a listening cue, null if either side has <2 frames.
 * inspectJoins checks every sample in the supplied window for finiteness.
 */
export function passageSound(pcm, rate, startFrame, endFrame) {
  if (!(pcm instanceof Float32Array)) {
    throw new TypeError('pcm must be an interleaved stereo Float32Array');
  }
  const total = pcm.length / 2;
  if (!Number.isSafeInteger(startFrame) || !Number.isSafeInteger(endFrame) ||
      startFrame < 0 || startFrame >= endFrame || endFrame > total) {
    throw new RangeError('expected whole frames with 0 <= startFrame < endFrame <= total frames');
  }

  const boundaries = [];
  if (startFrame > 0) boundaries.push(startFrame);
  if (endFrame < total) boundaries.push(endFrame);
  // Even with no interior joins, reuse PCM, rate and sample validation.
  const joins = inspectJoins(pcm, rate, boundaries);
  const context = 2 * rate;
  const beforeStart = Math.max(0, startFrame - context);
  const afterEnd = endFrame + Math.min(context, total - endFrame);
  return {
    before: summarize(pcm, rate, beforeStart, startFrame),
    during: summarize(pcm, rate, startFrame, endFrame),
    after: summarize(pcm, rate, endFrame, afterEnd),
    joins,
  };
}
