// Power thresholds, relative to a full-scale sample of 1.0.
const active = 10 ** (-50 / 10);
const dead = 10 ** (-60 / 10);
const maxLeakage = 10 ** (-40 / 10);
const silencePower = 10 ** (-70 / 10); // score-meter's amplitude limit squared

// l, r and sum are sums of L², R² and (L + R)², respectively.
function classify(l, r, sum, count) {
  const floor = active * count;
  if (l >= floor && r >= floor) {
    // Mean-square (L + R)/2 divided by mean stereo power is
    // sum / (2 * (l + r)). Require at most 5% to survive (~13 dB loss).
    return sum <= 0.1 * (l + r) ? 'antiPhase' : null;
  }
  if (l >= floor && r <= dead * count && r <= l * maxLeakage) return 'right';
  if (r >= floor && l <= dead * count && l <= r * maxLeakage) return 'left';
  return null;
}

// Compensate additions across the many analysis windows of a feature film.
function powerTotal() {
  let total = 0, correction = 0;
  return {
    add(power) {
      const increment = power - correction;
      const next = total + increment;
      correction = (next - total) - increment;
      total = next;
    },
    rms(frames) {
      return frames ? Math.sqrt(total / frames) : 0;
    }
  };
}

/**
 * Analyze successive Float32Array blocks of interleaved L,R PCM. RMS covers
 * all frames, including rests. Intervals are half-open on the frame clock;
 * only runs of at least one second are reported. No PCM history is stored.
 *
 * Use ~20 ms power windows anchored at frame zero, not at push boundaries.
 * Dropout: live side >= -50 dBFS RMS, missing side <= -60 dBFS RMS AND at
 * least 40 dB lower. Anti-phase: both active and >= ~13 dB mono fold loss.
 * These are review candidates: a sustained hard pan can sound just like a
 * dead channel. Mixed transitions have window resolution; a single clean
 * change of frame verdict within a window is timed to the frame instead.
 */
export function createStereoPrint(rate = 48000) {
  const {push, finish} = createMeter(rate);
  return {push, finish};
}

// The public PCM API supplies native floats. The byte decoder can instead
// supply a little-endian DataView, without copying an unaligned chunk.
function checkFinite(block, firstFrame) {
  const native = block instanceof Float32Array;
  const samples = block.byteLength / 4;
  for (let i = 0; i < samples; i++) {
    const value = native ? block[i] : block.getFloat32(i * 4, true);
    if (!Number.isFinite(value)) {
      throw new RangeError(`Nonfinite PCM at frame ${firstFrame + Math.floor(i / 2)}`);
    }
  }
}

function createMeter(rate, {trackSilences = false} = {}) {
  if (!Number.isSafeInteger(rate) || rate <= 0) throw new RangeError('Invalid sample rate');
  const windowSize = Math.max(1, Math.round(rate / 50));
  const left = powerTotal(), right = powerTotal();
  const dropouts = [], antiPhase = [];
  const silences = trackSilences ? [] : null;
  let frames = 0, quietStart = -1, result;
  let run = null, runStart = 0, runEnd = 0;
  let windowStart = 0, l = 0, r = 0, sum = 0;
  let first, last, edge, changes = 0;

  function closeSilence() {
    if (quietStart >= 0 && frames - quietStart >= 2 * rate) {
      silences.push({startMs: quietStart * 1000 / rate, endMs: frames * 1000 / rate});
    }
    quietStart = -1;
  }

  function observe(kind, start, end) {
    if (kind !== run) {
      if (run !== null && runEnd - runStart >= rate) {
        const interval = {startMs: runStart * 1000 / rate, endMs: runEnd * 1000 / rate};
        if (run === 'antiPhase') antiPhase.push(interval);
        else dropouts.push({...interval, channel: run});
      }
      run = kind;
      runStart = start;
    }
    runEnd = end;
  }

  function flushWindow() {
    if (frames === windowStart) return;
    left.add(l);
    right.add(r);
    const verdict = classify(l, r, sum, frames - windowStart);
    if (changes === 1) {
      // Preserve both sides of a clean cut, even between two faults. If
      // the window passes as a whole, trim a neutral edge at the outside
      // of a run but don't let a zero crossing break adjacent good evidence.
      if (first !== null || verdict !== last) observe(first, windowStart, edge);
      if (last !== null || verdict !== first) observe(last, edge, frames);
    } else {
      observe(verdict, windowStart, frames);
    }
    windowStart = frames;
    l = r = sum = changes = 0;
  }

  function push(pcm) {
    if (result) throw new Error('Stereo print already finished');
    if (!(pcm instanceof Float32Array)) throw new TypeError('Expected Float32Array PCM');
    if (pcm.length % 2) throw new RangeError('Expected complete stereo frames');
    write(pcm);
  }

  // A split frame and the following whole frames form one atomic push.
  // Validate both before changing any window, run, result list or RMS total.
  function write(block, prefix = null) {
    const start = frames + (prefix ? 1 : 0);
    if (!Number.isSafeInteger(start * 2 + block.byteLength / 4)) throw new RangeError('Too many samples');
    if (prefix) checkFinite(prefix, frames);
    checkFinite(block, start);
    if (prefix) measure(prefix);
    measure(block);
  }

  function measure(block) {
    const native = block instanceof Float32Array;
    const samples = block.byteLength / 4;
    for (let i = 0; i < samples; i += 2) {
      const a = native ? block[i] : block.getFloat32(i * 4, true);
      const b = native ? block[i + 1] : block.getFloat32(i * 4 + 4, true);
      const ll = a * a, rr = b * b, ss = (a + b) * (a + b);
      l += ll;
      r += rr;
      sum += ss;

      // Score-meter silence is a strict peak test on both samples of each
      // frame, independent of the stereo windows and of mono cancellation.
      if (silences) {
        if (ll < silencePower && rr < silencePower) {
          if (quietStart < 0) quietStart = frames;
        } else if (quietStart >= 0) {
          closeSilence();
        }
      }

      // Once there are multiple transitions (e.g. noisy audio), use only
      // the integrated power test. No per-frame labels need to be retained.
      if (changes < 2) {
        const kind = classify(ll, rr, ss, 1);
        if (frames === windowStart) first = last = kind;
        else if (kind !== last) {
          changes++;
          edge = frames;
          last = kind;
        }
      }
      frames++;
      if (frames - windowStart === windowSize) flushWindow();
    }
  }

  function finish() {
    if (!result) {
      flushWindow();
      observe(null, frames, frames);
      result = {frames, leftRms: left.rms(frames), rightRms: right.rms(frames), dropouts, antiPhase};
      if (silences) {
        closeSilence();
        result.silences = silences;
      }
    }
    return result;
  }

  return {push, write, finish};
}

const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
const frameBytes = 8; // two f32le samples
const maxPadding = 1023;

/**
 * Consume ffmpeg stereo f32le stdout as Uint8Array chunks (including Buffer).
 * Measure and check finite PCM only in the first expectedFrames frames.
 * At EOF require complete frames and allow 0..1023 extra AAC padding frames;
 * their bytes are counted, not interpreted. Only a split frame is buffered.
 * The decoder adds `silences` to the stereo report: half-open intervals of
 * at least two seconds with both channels strictly below -70 dBFS on every
 * frame. These can be authored rests; they are observations, not errors.
 */
export function createStereoDecoder(expectedFrames, rate = 48000) {
  if (!Number.isSafeInteger(expectedFrames) || expectedFrames < 0 ||
      !Number.isSafeInteger(expectedFrames * 2)) {
    throw new RangeError('Invalid expected frame count');
  }
  const meter = createMeter(rate, {trackSilences: true});
  const carry = new Uint8Array(frameBytes);
  const prefix = new DataView(carry.buffer);
  let held = 0, received = 0, result;

  function push(chunk) {
    if (result) throw new Error('Stereo decoder already finished');
    if (!(chunk instanceof Uint8Array)) throw new TypeError('Expected Uint8Array f32le bytes');
    const bytes = held + chunk.byteLength;
    if (bytes < frameBytes) {
      carry.set(chunk, held);
      held = bytes;
      return;
    }

    const complete = Math.floor(bytes / frameBytes);
    if (received < expectedFrames) {
      const count = Math.min(complete, expectedFrames - received);
      // Fill only the unused end of carry: a rejected push leaves the
      // previously held bytes intact, even if the error is late in chunk.
      const take = held ? frameBytes - held : 0;
      if (held) carry.set(chunk.subarray(0, take), held);
      const offset = chunk.byteOffset + take;
      const whole = count - (held ? 1 : 0);
      const block = littleEndian && offset % 4 === 0
        ? new Float32Array(chunk.buffer, offset, whole * 2)
        : new DataView(chunk.buffer, offset, whole * frameBytes);
      meter.write(block, held ? prefix : null);
    }

    // Saturate once EOF is certain to fail, even for unbounded excess data.
    received = Math.min(received + complete, expectedFrames + maxPadding + 1);
    held = bytes % frameBytes;
    if (held) carry.set(chunk.subarray(chunk.byteLength - held));
  }

  function finish() {
    if (held) throw new RangeError('Misaligned f32le: incomplete stereo frame at EOF');
    if (received < expectedFrames) {
      throw new RangeError(`Short f32le stream: expected ${expectedFrames} frames, got ${received}`);
    }
    if (received - expectedFrames > maxPadding) {
      throw new RangeError(`Excess AAC padding: more than ${maxPadding} frames`);
    }
    if (!result) result = meter.finish();
    return result;
  }

  return {push, finish};
}
