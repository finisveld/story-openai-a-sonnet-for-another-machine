const silenceLimit = 10 ** (-70 / 20); // dBFS to linear amplitude

/**
 * Measure successive blocks of interleaved stereo PCM. Times are half-open
 * [startMs, endMs) on the absolute frame clock. Only the reported intervals
 * grow with the input; no PCM or per-block history is retained.
 */
export function createScoreMeter(rate = 48000) {
  if (!Number.isSafeInteger(rate) || rate <= 0) throw new RangeError('Invalid sample rate');
  const minimumFrames = 2 * rate;
  const silences = [];
  let frames = 0, peak = 0, clipped = 0;
  let energy = 0, correction = 0;
  let quietStart = -1;
  let result;

  function closeSilence(start, end) {
    if (start >= 0 && end - start >= minimumFrames) {
      silences.push({startMs: start * 1000 / rate, endMs: end * 1000 / rate});
    }
  }

  function push(pcm) {
    if (result) throw new Error('Score meter already finished');
    if (!(pcm instanceof Float32Array)) throw new TypeError('Expected Float32Array PCM');
    if (pcm.length % 2) throw new RangeError('Expected complete stereo frames');
    if (!Number.isSafeInteger(frames * 2 + pcm.length)) throw new RangeError('Too many samples');

    // Commit only complete valid blocks. On failure, discard any intervals
    // closed in this block as well, including one begun in a previous block.
    const previousLength = silences.length;
    let frame = frames, start = quietStart;
    let maximum = peak, clips = clipped;
    let sum = energy, carry = correction;
    for (let i = 0; i < pcm.length; i += 2, frame++) {
      const left = Math.abs(pcm[i]);
      const right = Math.abs(pcm[i + 1]);
      const level = Math.max(left, right);
      if (!Number.isFinite(level)) {
        silences.length = previousLength;
        throw new RangeError(`Nonfinite PCM at frame ${frame}`);
      }
      if (level > maximum) maximum = level;
      if (left >= 1) clips++;
      if (right >= 1) clips++;

      // Carry the compensation across pushes so small contributions to
      // long mixes are not lost and block boundaries do not affect RMS.
      const increment = left * left + right * right - carry;
      const next = sum + increment;
      carry = (next - sum) - increment;
      sum = next;

      if (level < silenceLimit) {
        if (start < 0) start = frame;
      } else if (start >= 0) {
        closeSilence(start, frame);
        start = -1;
      }
    }
    frames = frame;
    quietStart = start;
    peak = maximum;
    clipped = clips;
    energy = sum;
    correction = carry;
  }

  function finish() {
    if (!result) {
      closeSilence(quietStart, frames);
      const rms = frames ? Math.sqrt(energy / (2 * frames)) : 0;
      result = {frames, peak, rms, clipped, silences};
    }
    return result;
  }

  return {push, finish};
}
