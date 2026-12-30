import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import test from 'node:test';
import {compareAudio, diagnoseAudio} from './score-check.mjs';

function noise(frames, seed = 1) {
  const out = new Float32Array(2 * frames);
  for (let i = 0; i < out.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    out[i] = seed / 2 ** 32 - 0.5;
  }
  return out;
}

function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`);
}

// Independent scalar oracle for small non-periodic fixtures, including
// unrelated inputs where the best lag is not known in advance.
function direct(reference, actual, limit) {
  let best = null;
  for (let lag = -limit; lag <= limit; lag++) {
    for (const swapped of [false, true]) {
      let dot = 0, xx = 0, yy = 0;
      for (let i = 0; i < reference.length; i++) {
        const j = i + 2 * lag;
        if (j < 0 || j >= actual.length) continue;
        const x = reference[i], y = actual[swapped ? j ^ 1 : j];
        dot += x * y;
        xx += x * x;
        yy += y * y;
      }
      if (!xx || !yy) continue;
      const similarity = dot / Math.sqrt(xx * yy);
      if (!best || similarity > best.similarity) {
        best = {lag, similarity, gainDb: 10 * Math.log10(yy / xx), swapped};
      }
    }
  }
  return best;
}

test('delay at the default inclusive limit; gain excludes padding and tail', () => {
  const reference = noise(5003);
  const actual = new Float32Array(reference.length + 2 * (2048 + 71));
  actual.set(reference, 2 * 2048);
  for (let i = 0; i < actual.length; i++) actual[i] *= 0.5;
  actual.fill(1, actual.length - 2 * 71);
  const result = compareAudio(reference, actual);
  assert.equal(result.lag, 2048);
  assert.equal(result.swapped, false);
  close(result.similarity, 1);
  close(result.gainDb, -6.020599913279624);
});

test('advance in frames, cropped view, positive gain, read-only input', () => {
  const reference = noise(5201);
  const storage = reference.slice();
  const actual = storage.subarray(2 * 73);
  storage[0] = NaN; // Outside the supplied view.
  for (let i = 0; i < actual.length; i++) actual[i] *= 2;
  const before = actual.slice(), original = reference.slice();
  const result = compareAudio(reference, actual, {rate: 44100, maxLag: 73});
  assert.equal(result.lag, -73);
  assert.equal(result.swapped, false);
  close(result.similarity, 1);
  close(result.gainDb, 6.020599913279624);
  assert.deepEqual(reference, original);
  assert.deepEqual(actual, before);
});

test('channel swap survives an exactly silent mono downmix', () => {
  const x = noise(2501), y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += 2) {
    x[i + 1] = -x[i];
    y[i] = x[i + 1];
    y[i + 1] = x[i];
  }
  assert.deepEqual(compareAudio(x, y, {maxLag: 113}), {
    lag: 0, similarity: 1, gainDb: 0, swapped: true
  });
});

test('single-channel transient in the last partial block after long silence', () => {
  const x = new Float32Array(2 * 25019), y = new Float32Array(x.length);
  x[2 * 24999 + 1] = 0.25;
  y[2 * (24999 - 2048)] = 0.25;
  assert.deepEqual(compareAudio(x, y), {
    lag: -2048, similarity: 1, gainDb: 0, swapped: true
  });
});

test('FFT agrees with exhaustive overlap scoring for different clip lengths and windows', () => {
  for (const [n, m, maxLag] of [[37, 51, 9], [69, 31, 13], [3209, 3209, 23], [7, 5, 20]]) {
    const x = noise(n, 21), y = noise(m, 102);
    const expected = direct(x, y, maxLag);
    const result = compareAudio(x, y, {maxLag});
    assert.equal(result.lag, expected.lag);
    assert.equal(result.swapped, expected.swapped);
    close(result.similarity, expected.similarity);
    close(result.gainDb, expected.gainDb);
  }
});

test('zero lag only, signed similarity, oversized bound, and deterministic ties', () => {
  const x = Float32Array.of(1, 1, 0, 0), y = Float32Array.of(-1, -1, 1, 1);
  const result = compareAudio(x, y, {maxLag: 0});
  assert.equal(result.lag, 0);
  close(result.similarity, -Math.SQRT1_2);
  close(result.gainDb, 3.010299956639812);
  const mono = new Float32Array(128).fill(0.25);
  assert.deepEqual(compareAudio(mono, mono, {maxLag: Number.MAX_SAFE_INTEGER}), {
    lag: 0, similarity: 1, gainDb: 0, swapped: false
  });
  assert.equal(compareAudio(Float32Array.of(1, 0), Float32Array.of(0, 1)).swapped, true);
});

test('empty, silent, or no jointly measurable overlap returns null', () => {
  const silence = new Float32Array(100), signal = noise(50);
  assert.equal(compareAudio(silence, silence), null);
  assert.equal(compareAudio(signal, silence), null);
  assert.equal(compareAudio(silence, signal), null);
  assert.equal(compareAudio(new Float32Array(), signal), null);
  const late = Float32Array.of(0, 0, 0, 0, 1, -1);
  assert.equal(compareAudio(late, Float32Array.of(1, -1), {maxLag: 1}), null);
});

test('reject malformed PCM, nonfinite samples even after silence, and invalid options', () => {
  const x = noise(5);
  for (const invalid of [null, [], new Float64Array(2), new Float32Array(3)]) {
    assert.throws(() => compareAudio(invalid, x), TypeError);
  }
  for (const bad of [NaN, Infinity, -Infinity]) {
    assert.throws(() => compareAudio(new Float32Array(2), Float32Array.of(0, bad)), RangeError);
  }
  for (const options of [null, 48000, []]) {
    assert.throws(() => compareAudio(x, x, options), TypeError);
  }
  for (const invalid of [-1, 0.5, Infinity, NaN, '48', 2 ** 53]) {
    assert.throws(() => compareAudio(x, x, {maxLag: invalid}), RangeError);
    assert.throws(() => compareAudio(x, x, {rate: invalid}), RangeError);
  }
  assert.throws(() => compareAudio(x, x, {rate: 0}), RangeError);
});

test('a perfect match below the RMS floor is still inconclusive; the gate is adjustable', () => {
  const x = noise(6000).map(v => v * 1e-5);
  const report = diagnoseAudio(x, x);
  assert.deepEqual(report.result, compareAudio(x, x));
  close(report.result.similarity, 1);
  assert.ok(report.warnings.includes('low-level'));
  assert.equal(report.timing.confident, false);
  assert.deepEqual(report.confidence, {lag: false, swapped: false, gainDb: false});
  assert.equal(report.stats.activeFrames, 0);
  assert.equal(report.stats.gainMinDb, null);
  assert.ok(report.stats.actualPeakRmsDb < -100);
  assert.equal(diagnoseAudio(x, x, {floorDb: -120}).confidence.lag, true);
  for (const floorDb of [1, NaN, -Infinity, '-70']) {
    assert.throws(() => diagnoseAudio(x, x, {floorDb}), RangeError);
  }
});

test('dual mono and near-mono do not establish channel order, even for a raw swap', () => {
  for (const residual of [0, 0.001]) {
    const x = noise(5500), y = new Float32Array(x.length);
    for (let i = 0; i < x.length; i += 2) {
      x[i + 1] = x[i] + residual * x[i + 1];
      y[i] = x[i + 1];
      y[i + 1] = x[i];
    }
    const report = diagnoseAudio(x, y, {maxLag: 128});
    assert.equal(report.result.swapped, residual !== 0);
    assert.deepEqual(report.confidence, {lag: true, swapped: false, gainDb: true});
    assert.ok(report.stats.swapGap < 0.01);
    assert.deepEqual(report.warnings, ['ambiguous-channels']);
  }
});

test('a repeated stereo pattern has distinct equally good delays despite a perfect fit', () => {
  const period = 97, offset = 17, cycle = noise(period);
  const x = new Float32Array(2 * period * 70), y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    x[i] = cycle[i % cycle.length];
    y[i] = cycle[(i + cycle.length - 2 * offset) % cycle.length];
  }
  const {result, confidence, warnings, stats} = diagnoseAudio(x, y, {maxLag: 127});
  assert.equal(result.lag, offset);
  close(result.similarity, 1);
  close(stats.lagGap, 0);
  assert.equal(Math.abs(stats.alternativeLag - offset), period);
  assert.ok(warnings.includes('ambiguous-lag'));
  assert.equal(confidence.lag, false);
  assert.equal(confidence.swapped, false);
  assert.equal(confidence.gainDb, false);
});

test('simulated codec padding, quiet tails and an optional local level change', () => {
  const rate = 24000, block = rate / 50, delay = 511;
  const x = new Float32Array(2 * 12 * block);
  x.set(noise(8 * block), 2 * 2 * block);
  for (const varying of [false, true]) {
    const y = noise(12 * block + delay + 137, 77).map(v => v * 1e-5);
    for (let i = 0; i < x.length; i++) {
      const gain = varying && i >= x.length / 2 ? 1 : 0.5;
      y[i + 2 * delay] += gain * x[i ^ 1];
    }
    const options = {rate, maxLag: 700};
    const {result, confidence, warnings, stats} = diagnoseAudio(x, y, options);
    assert.deepEqual(result, compareAudio(x, y, options));
    assert.equal(result.lag, delay);
    assert.equal(result.swapped, true);
    assert.equal(stats.overlapFrames, 12 * block);
    assert.equal(stats.activeFrames, 8 * block);
    assert.equal(stats.oneSidedFrames, 0);
    close(stats.gainMinDb, -6.0206, 0.001);
    close(stats.gainMaxDb, varying ? 0 : -6.0206, 0.001);
    assert.deepEqual(confidence, {lag: true, swapped: true, gainDb: !varying});
    assert.deepEqual(warnings, varying ? ['variable-gain'] : []);
  }
});

test('one-sided silence biases full-overlap gain even with stable active windows', () => {
  const x = noise(6000), y = x.slice();
  y.fill(0, 2 * 4800);
  const report = diagnoseAudio(x, y, {maxLag: 80});
  assert.equal(report.stats.oneSidedFrames, 1200);
  close(report.stats.gainMinDb, 0);
  close(report.stats.gainMaxDb, 0);
  assert.ok(report.result.gainDb < -0.5);
  assert.ok(report.warnings.includes('one-sided-activity'));
  assert.deepEqual(report.confidence, {lag: true, swapped: true, gainDb: false});
});

test('long below-floor tails can bias global RMS even without one-sided active windows', () => {
  const y = noise(8000, 73).map(v => Math.sign(v) * 0.0002);
  const x = new Float32Array(y.length + 2 * 37);
  const signal = noise(800).map(v => Math.sign(v) * 0.001);
  x.set(signal, 2 * (3600 + 37));
  y.set(signal, 2 * 3600);
  const report = diagnoseAudio(x, y, {rate: 10000, maxLag: 80});
  assert.equal(report.result.lag, -37);
  assert.equal(report.stats.oneSidedFrames, 0);
  assert.equal(report.stats.activeFrames, 800);
  close(report.stats.activeGainDb, 0);
  assert.ok(report.result.gainDb > 1);
  assert.deepEqual(report.warnings, ['gain-bias']);
  assert.deepEqual(report.confidence, {lag: true, swapped: true, gainDb: false});
});

test('silence, unrelated inputs, tiny overlap and constrained lag searches are not verified', () => {
  const x = noise(5000), y = new Float32Array(x.length + 64);
  y.set(x, 64);
  const silent = diagnoseAudio(x, new Float32Array(x.length));
  assert.equal(silent.result, null);
  assert.equal(silent.timing.confident, false);
  assert.equal(silent.timing.outsideGap, null);
  assert.deepEqual(silent.warnings, ['no-signal']);
  assert.deepEqual(silent.confidence, {lag: false, swapped: false, gainDb: false});
  const tiny = x.subarray(0, 512);
  for (const [a, b, maxLag, reason] of [
    [x, noise(5000, 12), 128, 'low-similarity'],
    [tiny, tiny, 32, 'short-activity'],
    [x, x, 0, 'lag-untested'],
    [x, y, 32, 'lag-at-limit']
  ]) {
    const report = diagnoseAudio(a, b, {maxLag, lagTolerance: 4});
    assert.equal(report.confidence.lag, false);
    assert.equal(report.timing.confident, false);
    assert.ok(report.warnings.includes(reason));
  }
});

// A low-frequency 120–400 Hz sweep at 48 kHz. Its correlation maximum is
// broad over a few samples, but there is no distant periodic replica.
function sweep(frames) {
  const pcm = new Float32Array(2 * frames);
  for (let i = 0; i < frames; i++) {
    const phase = 2 * Math.PI * i * (120 + 140 * i / frames) / 48000;
    pcm[2 * i] = 0.4 * Math.cos(phase);
    pcm[2 * i + 1] = 0.4 * Math.sin(phase);
  }
  return pcm;
}

test('a broad low-frequency peak supports video timing, order and gain but not exact lag', () => {
  const x = sweep(24000), y = noise(24000, 8);
  for (let i = 0; i < y.length; i++) y[i] = 0.9989 * x[i] + 0.008 * y[i];
  const {result, stats, timing, confidence, warnings} = diagnoseAudio(x, y);
  assert.deepEqual(result, compareAudio(x, y));
  assert.equal(result.lag, 0);
  assert.ok(result.similarity > 0.9999);
  assert.equal(Math.abs(stats.alternativeLag), 1);
  assert.ok(stats.lagGap > 0.0004 && stats.lagGap < 0.001);
  assert.equal(timing.toleranceSamples, 800);
  assert.ok(Math.abs(timing.outsideLag) > 800);
  assert.ok(timing.outsideGap > 0.01);
  assert.equal(timing.confident, true);
  assert.deepEqual(confidence, {lag: false, swapped: true, gainDb: true});
  assert.deepEqual(warnings, ['ambiguous-lag']);
});

test('tolerance is centered on the signed winner; zero is exact and no outside test is not a pass', () => {
  const x = sweep(9600), padded = new Float32Array(x.length + 2 * 37);
  padded.set(x, 2 * 37);
  for (const [a, b, lag] of [[x, padded, 37], [padded, x, -37]]) {
    const check = lagTolerance => diagnoseAudio(a, b, {maxLag: 96, lagTolerance});
    const exact = check(0), tight = check(2), loose = check(5), untested = check(200);
    assert.equal(loose.result.lag, lag);
    assert.deepEqual(loose.result, exact.result);
    assert.deepEqual(loose.stats, exact.stats);
    assert.equal(exact.timing.confident, false);
    assert.equal(exact.timing.outsideGap, exact.stats.lagGap);
    assert.equal(tight.timing.confident, false);
    assert.ok(tight.warnings.includes('ambiguous-outside-tolerance'));
    assert.equal(loose.timing.confident, true);
    assert.equal(Math.abs(loose.timing.outsideLag - lag), 6);
    assert.equal(untested.timing.outsideGap, null);
    assert.equal(untested.timing.confident, false);
    assert.ok(untested.warnings.includes('tolerance-untested'));
  }
  for (const lagTolerance of [-1, 1.5, NaN, Infinity, 2 ** 53, '20', null]) {
    assert.throws(() => diagnoseAudio(x, x, {lagTolerance}), RangeError);
  }
});

test('a distant periodic replica can hide behind multiple stronger adjacent candidates', () => {
  const period = 256;
  for (const residual of [0, 0.04]) {
    const x = new Float32Array(2 * 64 * period);
    for (let i = 0; i < x.length / 2; i++) {
      const phase = 2 * Math.PI * i / period;
      x[2 * i] = 0.5 * (Math.cos(phase) + residual * Math.cos(phase / 2));
      x[2 * i + 1] = 0.5 * (Math.sin(phase) + residual * Math.sin(phase / 2));
    }
    const report = diagnoseAudio(x, x, {maxLag: 300, lagTolerance: 32});
    const {stats, timing} = report;
    assert.equal(report.result.lag, 0);
    if (residual) {
      assert.equal(Math.abs(stats.alternativeLag), 1);
      assert.ok(timing.outsideGap > stats.lagGap);
    } else {
      close(timing.outsideGap, 0);
    }
    assert.ok(Math.abs(Math.abs(timing.outsideLag) - period) <= 1);
    assert.ok(timing.outsideGap < 0.01);
    assert.equal(timing.confident, false);
    assert.ok(report.warnings.includes('ambiguous-outside-tolerance'));
    assert.deepEqual(report.confidence, {lag: false, swapped: false, gainDb: false});
  }
});

test('a tie at the inclusive tolerance edge can still contradict order and gain', () => {
  const step = 48, cycle = noise(step), x = new Float32Array(100 * cycle.length);
  for (let block = 0; block < 100; block++) {
    const scale = 0.9 ** block;
    for (let i = 0; i < cycle.length; i++) {
      x[block * cycle.length + i] = scale * cycle[i ^ (block % 2)];
    }
  }
  const report = diagnoseAudio(x, x, {maxLag: 64, lagTolerance: step});
  assert.equal(report.result.lag, 0);
  assert.equal(Math.abs(report.stats.alternativeLag), step);
  assert.equal(report.timing.confident, true);
  assert.ok(report.stats.swapGap > 0.01);
  assert.ok(report.timing.swapGap < 0.01);
  assert.ok(report.timing.gainSpreadDb > 1);
  assert.deepEqual(report.confidence, {lag: false, swapped: false, gainDb: false});
  assert.ok(report.warnings.includes('ambiguous-channels'));
  assert.ok(report.warnings.includes('ambiguous-gain'));
});

test('30 s at 48 kHz: delay, swap, level change and independent noise', t => {
  const reference = noise(30 * 48000), actual = noise(30 * 48000, 42);
  const lag = 1024;
  for (let i = 2 * lag; i < actual.length; i++) {
    actual[i] = 0.75 * reference[(i - 2 * lag) ^ 1] + 0.01 * actual[i];
  }
  const start = performance.now();
  // Exercise the full report without running a second long comparison.
  const {result, confidence, warnings} = diagnoseAudio(reference, actual);
  t.diagnostic(`diagnoseAudio, 30 s stereo: ${(performance.now() - start).toFixed(1)} ms`);
  assert.deepEqual(confidence, {lag: true, swapped: true, gainDb: true});
  assert.deepEqual(warnings, []);
  assert.equal(result.lag, lag);
  assert.equal(result.swapped, true);
  assert.ok(result.similarity > 0.999 && result.similarity < 1);
  close(result.gainDb, 20 * Math.log10(0.75), 0.01);
});
