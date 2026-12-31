// All indices are stereo frames, except indices into interleaved PCM arrays.
function frameTime(ms, rate) {
  const frames = ms * rate / 1000;
  if (!Number.isFinite(ms) || ms < 0 || !Number.isSafeInteger(Math.ceil(frames))) {
    throw new RangeError('Expected nonnegative milliseconds within the sample clock');
  }
  // Preserve a timestamp supplied as frame * 1000 / rate across the round trip.
  const nearest = Math.round(frames);
  return nearest * 1000 / rate === ms ? nearest : frames;
}

function indexTracks(tracks) {
  if (!tracks || typeof tracks !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(tracks))) {
    throw new TypeError('tracks must be a plain object');
  }
  const bank = new Map();
  for (const [key, pcm] of Object.entries(tracks)) {
    if (!key.trim() || !(pcm instanceof Float32Array) || !pcm.length || pcm.length % 2) {
      throw new TypeError('Expected named, nonempty stereo Float32Array tracks');
    }
    for (let i = 0; i < pcm.length; i++) {
      if (!Number.isFinite(pcm[i])) throw new RangeError(`Nonfinite PCM in ${key}`);
    }
    bank.set(key, pcm);
  }
  return bank;
}

// Upper bound: a seek does not have to replay the score from its beginning.
function nextCue(score, frame) {
  let lo = 0, hi = score.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (score[mid].first <= frame) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// The common case: no transition. Skip silence and expired one-shots in O(1),
// and wrap a loop without division or trigonometry inside the copy loop.
function play(out, offset, cue, frame, count) {
  const {pcm, gain, loop, first} = cue;
  if (!pcm || gain === 0) return;
  let src = (frame - first) * 2;
  if (loop) src %= pcm.length;
  const size = loop ? count * 2 : Math.min(count * 2, pcm.length - src);
  if (size <= 0) return;
  if (gain === 1 && src + size <= pcm.length) {
    out.set(pcm.subarray(src, src + size), offset);
    return;
  }
  for (let i = offset; i < offset + size; i++) {
    out[i] = pcm[src++] * gain;
    if (src === pcm.length) src = 0;
  }
}

// Each transition is cos(theta) * previous mix + sin(theta) * new voice.
// Walk backwards only as far as the last completed transition. Interrupted
// fades keep evolving, with their original phases, under the next cosine.
function blend(out, offset, score, newest, frame, fade) {
  let left = 0, right = 0, remaining = 1;
  for (let i = newest; i >= 0; i--) {
    const {pcm, gain, loop, first, position, full} = score[i];
    const done = frame >= full;
    const angle = done ? 0 : (frame - position) / fade * (Math.PI / 2);
    const age = frame - first;
    if (pcm && gain && (loop || age < pcm.length / 2)) {
      const src = (age * 2) % pcm.length;
      const level = remaining * gain * (done ? 1 : Math.sin(angle));
      left += level * pcm[src];
      right += level * pcm[src + 1];
    }
    if (done) break;
    remaining *= Math.cos(angle);
  }
  out[offset] = left;
  out[offset + 1] = right;
}

/**
 * Compile a score, retaining the supplied PCM as read-only buffers. The first
 * cue starts at full gain; before it there is silence. Each cue restarts its
 * track at frame zero on the first sample at or after startMs. A null key or
 * an exhausted one-shot contributes silence, not a return to an earlier cue.
 * The returned sampler has no playhead and allocates only the requested PCM.
 */
export function createScoreBed({tracks, cues, rate = 48000, fadeMs = 2400}) {
  if (!Number.isSafeInteger(rate) || rate <= 0) throw new RangeError('Invalid sample rate');
  if (!Array.isArray(cues)) throw new TypeError('Expected an array of cues');
  const fade = frameTime(fadeMs, rate);
  const bank = indexTracks(tracks);
  const score = [];
  let previous = -1;
  for (const cue of cues) {
    if (!cue || typeof cue !== 'object' || Array.isArray(cue)) throw new TypeError('Invalid cue');
    const {startMs, key, gain = 1, loop = true} = cue;
    const position = frameTime(startMs, rate);
    if (startMs < previous) throw new RangeError('Cues must be ordered by startMs');
    if (key !== null && !bank.has(key)) throw new RangeError('Unknown track key');
    if (!Number.isFinite(gain) || gain < 0 || typeof loop !== 'boolean') {
      throw new TypeError('Expected nonnegative finite gain and boolean loop');
    }
    const first = Math.ceil(position);
    const hardCut = cue.id==='ident'||score.at(-1)?.id==='ident';
    const full = score.length && !hardCut ? Math.ceil(position + fade) : first;
    if (!Number.isSafeInteger(full)) throw new RangeError('Fade exceeds the sample clock');
    score.push({id:cue.id, first, position, full, pcm: bank.get(key), gain, loop});
    previous = startMs;
  }

  return function sample(startSampleFrame, count) {
    if (!Number.isSafeInteger(startSampleFrame) || startSampleFrame < 0 ||
        !Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(startSampleFrame + count)) {
      throw new RangeError('Expected a safe nonnegative sample frame range');
    }
    const out = new Float32Array(count * 2);
    const end = startSampleFrame + count;
    let frame = startSampleFrame;
    let next = nextCue(score, frame);
    while (frame < end) {
      const stop = Math.min(end, score[next]?.first ?? end);
      if (next > 0) {
        const current = score[next - 1];
        const fadeEnd = Math.min(stop, current.full);
        for (; frame < fadeEnd; frame++) {
          blend(out, (frame - startSampleFrame) * 2, score, next - 1, frame, fade);
        }
        if (frame < stop) play(out, (frame - startSampleFrame) * 2, current, frame, stop - frame);
      }
      frame = stop;
      next++;
    }
    return out;
  };
}
