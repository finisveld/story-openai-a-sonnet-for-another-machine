import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import test from 'node:test';
import {createScoreMeter} from './score-meter.mjs';
import {createStereoDecoder, createStereoPrint} from './stereo-print.mjs';

function constant(frames, left, right) {
  const pcm = new Float32Array(frames * 2);
  for (let i = 0; i < pcm.length; i += 2) {
    pcm[i] = left;
    pcm[i + 1] = right;
  }
  return pcm;
}

function analyze(rate, ...blocks) {
  const meter = createStereoPrint(rate);
  for (const block of blocks) meter.push(block);
  return meter.finish();
}

test('empty input, idempotent finish and closed meter', () => {
  const {push, finish} = createStereoPrint();
  push(new Float32Array());
  const report = finish();
  assert.deepEqual(report, {frames: 0, leftRms: 0, rightRms: 0, dropouts: [], antiPhase: []});
  assert.strictEqual(finish(), report);
  assert.throws(() => push(new Float32Array()), /finished/);
});

test('RMS is per channel over all frames, including silence and unclamped peaks', () => {
  const meter = createStereoPrint();
  const pcm = new Float32Array([0.5, -2, -1, 0]);
  meter.push(pcm);
  pcm.fill(0);
  meter.push(pcm);
  assert.deepEqual(meter.finish(), {
    frames: 4, leftRms: Math.sqrt(1.25 / 4), rightRms: 1, dropouts: [], antiPhase: []
  });
});

test('invalid rates and blocks, including late nonfinite samples, commit nothing', () => {
  for (const rate of [0, -1, 1.5, NaN, Infinity, 2 ** 53, '48000']) {
    assert.throws(() => createStereoPrint(rate), RangeError);
  }
  const meter = createStereoPrint(1000);
  const prefix = constant(1009, 0.5, 0);
  const suffix = constant(1112, -0.25, 0.25);
  meter.push(prefix);
  assert.throws(() => meter.push([]), TypeError);
  assert.throws(() => meter.push(new Float64Array(2)), TypeError);
  assert.throws(() => meter.push(new Float32Array(3)), RangeError);
  for (const bad of [NaN, Infinity, -Infinity]) {
    // A partial commit would close the pending dropout and start another.
    const pcm = constant(1221, 0, 0.5);
    pcm[pcm.length - (bad === Infinity ? 2 : 1)] = bad;
    assert.throws(() => meter.push(pcm), {name: 'RangeError', message: /frame 2229/});
  }
  meter.push(suffix);
  assert.deepEqual(meter.finish(), analyze(1000, prefix, suffix));
});

test('one-second faults at unaligned cuts, adjacent side changes and a partial last window', () => {
  const rate = 1001;
  const ms = frame => frame * 1000 / rate;
  const report = analyze(rate,
    constant(7, 0, 0),
    constant(rate, 0.5, 0),
    constant(rate, 0, -0.25),
    constant(rate, -0.5, 0.5)
  );
  assert.equal(report.frames, 3010);
  assert.deepEqual(report.dropouts, [
    {startMs: ms(7), endMs: ms(1008), channel: 'right'},
    {startMs: ms(1008), endMs: ms(2009), channel: 'left'}
  ]);
  assert.deepEqual(report.antiPhase, [{startMs: ms(2009), endMs: ms(3010)}]);
});

test('a frame short does not qualify; quiet rests separate, not extend, faults', () => {
  const report = analyze(1000,
    constant(999, 0.5, 0), constant(200, 0, 0), constant(600, 0.5, 0),
    constant(300, 0.0005, 0),
    constant(999, 0.25, -0.25), constant(200, 0, 0), constant(600, 0.25, -0.25)
  );
  assert.deepEqual(report.dropouts, []);
  assert.deepEqual(report.antiPhase, []);
});

test('quiet material, center, decorative panning and opposite but unbalanced signals', () => {
  const report = analyze(1000,
    constant(1500, 0, 0), constant(1500, 0.001, -0.001), constant(1500, 0.001, 0),
    constant(1500, -0.5, -0.5),
    constant(1500, 0.5, 0.002),  // large ratio but quieter channel not dead
    constant(1500, 0.0005, 0.01), // low absolute level but ratio too small
    constant(1500, 0.5, -0.125), // opposite polarity, little cancellation
    constant(700, 0, 0.5), constant(700, 0.5, 0), constant(700, 0, 0.5)
  );
  assert.deepEqual(report.dropouts, []);
  assert.deepEqual(report.antiPhase, []);
});

// One second at the default rate. Each window includes many zero crossings.
function tone(right) {
  const pcm = new Float32Array(48000 * 2);
  for (let i = 0; i < 48000; i++) {
    const angle = 2 * Math.PI * (i % 48) / 48;
    const x = 0.5 * Math.sin(angle), y = 0.5 * Math.cos(angle);
    pcm[2 * i] = x;
    pcm[2 * i + 1] = right(x, y);
  }
  return pcm;
}

test('window power distinguishes quadrature, residual bleed and imperfect cancellation', () => {
  const report = analyze(undefined,
    tone((x, y) => y),
    tone((x, y) => 0.001 * y),
    tone((x, y) => -0.9 * x + 0.2 * y),
    tone(x => x)
  );
  assert.deepEqual(report.dropouts, [{startMs: 1000, endMs: 2000, channel: 'right'}]);
  assert.deepEqual(report.antiPhase, [{startMs: 2000, endMs: 3000}]);
});

test('single-frame and irregular pushes give exactly the same times and RMS as one push', () => {
  const rate = 8000;
  const pcm = new Float32Array(2 * (3 * rate + 13));
  for (let i = 0; i < pcm.length / 2; i++) {
    const x = 0.4 + 0.2 * Math.sin(i * 0.23);
    pcm[2 * i] = x;
    pcm[2 * i + 1] = i < 17 ? x : i < 10003 ? 0 : i < 22007 ? -x : 0.25;
  }
  const expected = analyze(rate, pcm);
  assert.deepEqual(expected.dropouts, [{startMs: 17 / 8, endMs: 10003 / 8, channel: 'right'}]);
  assert.deepEqual(expected.antiPhase, [{startMs: 10003 / 8, endMs: 22007 / 8}]);
  for (const sizes of [[1], [17, 0, 159, 1, 160, 161, 997, 4096]]) {
    const meter = createStereoPrint(rate);
    let offset = 0, index = 0;
    while (offset < pcm.length) {
      const end = offset + 2 * sizes[index++ % sizes.length];
      meter.push(pcm.subarray(offset, end));
      offset = end;
    }
    assert.deepEqual(meter.finish(), expected);
    assert.strictEqual(meter.finish(), meter.finish());
  }
});

function f32le(pcm) {
  const bytes = new Uint8Array(pcm.length * 4);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < pcm.length; i++) view.setFloat32(i * 4, pcm[i], true);
  return bytes;
}

// Compare the decoder with both standalone meters on the nominal PCM only.
function expectedDecoded(rate, pcm) {
  const score = createScoreMeter(rate);
  score.push(pcm);
  return {...analyze(rate, pcm), silences: score.finish().silences};
}

test('decoder validates counts, rate, bytes and lifecycle', () => {
  for (const count of [undefined, -1, 0.5, NaN, Infinity, 2 ** 53, '1']) {
    assert.throws(() => createStereoDecoder(count), RangeError);
  }
  assert.throws(() => createStereoDecoder(0, 0), RangeError);
  const {push, finish} = createStereoDecoder(0);
  for (const bad of [[], new ArrayBuffer(8), new Uint16Array(4), new Float32Array(2)]) {
    assert.throws(() => push(bad), TypeError);
  }
  push(new Uint8Array());
  const report = finish();
  assert.deepEqual(report, {...createStereoPrint().finish(), silences: []});
  assert.strictEqual(finish(), report);
  assert.throws(() => push(new Uint8Array()), /finished/);
});

test('decoder reads explicit f32le at every byte split and owns the partial frame', () => {
  const bytes = Uint8Array.of(0, 0, 128, 63, 0, 0, 0, 192); // 1, -2
  const expected = expectedDecoded(48000, new Float32Array([1, -2]));
  for (let cut = 0; cut <= bytes.length; cut++) {
    const decoder = createStereoDecoder(1);
    const first = bytes.slice(0, cut);
    decoder.push(first);
    first.fill(255);
    decoder.push(new Uint8Array());
    decoder.push(bytes.subarray(cut));
    assert.deepEqual(decoder.finish(), expected);
  }
});

test('aligned and unaligned Buffer slices, single bytes and irregular chunks match PCM', () => {
  const pcm = constant(2014, 0.375, 0);
  pcm.set(constant(1003, 0.25, -0.25), 1011 * 2);
  const expected = expectedDecoded(1000, pcm);
  const bytes = f32le(pcm);
  for (const [offset, widths] of [[4, [bytes.length]], [3, [bytes.length]], [1, [1]], [5, [7, 3, 65, 4096]]]) {
    const storage = Buffer.alloc(offset + bytes.length + 8, 255); // poison outside the slice
    storage.set(bytes, offset);
    const input = storage.subarray(offset, offset + bytes.length);
    const decoder = createStereoDecoder(pcm.length / 2, 1000);
    let pos = 0, index = 0;
    while (pos < input.length) {
      const end = pos + widths[index++ % widths.length];
      decoder.push(input.subarray(pos, end));
      pos = end;
    }
    assert.deepEqual(decoder.finish(), expected);
  }
});

test('nonfinite PCM in a split frame or later in the same push rejects the entire push', () => {
  const pcm = new Float32Array([0.5, 0, 0, 0.5, -1, 0.75, 0.25, 0.25]);
  const bytes = f32le(pcm);
  for (const [cut, sample, bad] of [[0, 0, NaN], [11, 3, -Infinity], [13, 6, Infinity]]) {
    const decoder = createStereoDecoder(4);
    decoder.push(bytes.subarray(0, cut));
    const invalid = pcm.slice();
    invalid[sample] = bad;
    const chunk = f32le(invalid).slice(cut);
    assert.throws(() => decoder.push(chunk), {
      name: 'RangeError', message: `Nonfinite PCM at frame ${Math.floor(sample / 2)}`
    });
    decoder.push(bytes.subarray(cut));
    assert.deepEqual(decoder.finish(), expectedDecoded(48000, pcm));
  }
});

test('EOF rejects short streams, incomplete audio or padding frames, and 1024 extra frames', () => {
  const short = createStereoDecoder(2);
  short.push(new Uint8Array(8));
  assert.throws(() => short.finish(), /short/i);
  for (let remainder = 1; remainder < 8; remainder++) {
    for (const whole of [0, 1, 2]) {
      const decoder = createStereoDecoder(1);
      decoder.push(new Uint8Array(whole * 8 + remainder));
      assert.throws(() => decoder.finish(), /incomplete stereo frame/i);
    }
  }
  const long = createStereoDecoder(1);
  long.push(new Uint8Array(1024 * 8 + 7));
  long.push(Uint8Array.of(0));
  assert.throws(() => long.finish(), /padding/i);
});

test('default 48 kHz decoder closes an open interval at nominal EOF, not padded EOF', () => {
  const decoder = createStereoDecoder(48000);
  decoder.push(f32le(constant(48000 + 1023, 0.5, -0.5)));
  assert.deepEqual(decoder.finish(), {
    frames: 48000, leftRms: 0.5, rightRms: 0.5, dropouts: [],
    antiPhase: [{startMs: 0, endMs: 1000}], silences: []
  });
});

test('up to 1023 extra frames never affect RMS, duration or the one-second gate', () => {
  const nominal = constant(999, 0.25, 0);
  const expected = expectedDecoded(1000, nominal);
  for (const padding of [1, 1023]) {
    const padded = constant(999 + padding, 0.875, 0);
    padded.set(nominal);
    const bytes = f32le(padded);
    for (const cut of [0, nominal.byteLength - 1, nominal.byteLength, nominal.byteLength + 3]) {
      const decoder = createStereoDecoder(999, 1000);
      decoder.push(bytes.subarray(0, cut));
      decoder.push(bytes.subarray(cut));
      assert.deepEqual(decoder.finish(), expected);
    }
  }
});

test('decoder distinguishes authored rests from long left-only and right-only passages', () => {
  const pcm = new Float32Array(8006 * 2); // opens with 2003 frames of digital silence
  pcm.set(constant(2000, -0.5, 0), 2003 * 2);
  pcm.set(constant(2000, -0.0003, 0.0003), 4003 * 2);
  pcm.set(constant(2003, 0, 0.25), 6003 * 2);
  const expected = expectedDecoded(1000, pcm);
  assert.equal('silences' in analyze(1000, pcm), false);
  assert.deepEqual(expected.silences, [
    {startMs: 0, endMs: 2003}, {startMs: 4003, endMs: 6003}
  ]);
  assert.deepEqual(expected.dropouts, [
    {startMs: 2003, endMs: 4003, channel: 'right'},
    {startMs: 6003, endMs: 8006, channel: 'left'}
  ]);
  const bytes = Buffer.alloc(pcm.byteLength + 1).subarray(1);
  bytes.set(f32le(pcm));
  for (const width of [bytes.length, 67]) {
    const decoder = createStereoDecoder(pcm.length / 2, 1000);
    for (let i = 0; i < bytes.length; i += width) decoder.push(bytes.subarray(i, i + width));
    assert.deepEqual(decoder.finish(), expected);
  }
});

test('one sample above -70 dBFS on either side breaks a rest, including across byte splits', () => {
  const rate = 1001, span = 2 * rate;
  const pcm = constant(3 * span, 0.000316, -0.000316);
  // Only the middle run lasts two seconds. Each outer run is one frame short.
  pcm[2 * (span - 1) + 1] = -0.000317;
  pcm[2 * (2 * span)] = 0.000317;
  const bytes = f32le(pcm);
  const decoder = createStereoDecoder(3 * span, rate);
  decoder.push(bytes.subarray(0, span * 8 - 2));
  decoder.push(bytes.subarray(span * 8 - 2, 2 * span * 8 + 1));
  decoder.push(bytes.subarray(2 * span * 8 + 1));
  decoder.push(new Uint8Array(1023 * 8)); // padding must not qualify the final run
  const report = decoder.finish();
  assert.deepEqual(report.silences, [{startMs: 2000, endMs: 4000}]);
  assert.deepEqual(report, expectedDecoded(rate, pcm));
});

test('a rejected push cannot close a rest; a split last frame closes it once at nominal EOF', () => {
  const rate = 1001, frames = 2 * rate + 3;
  const padded = constant(frames + 1023, 0, 0);
  padded[0] = 0.5;
  const bytes = f32le(padded);
  const decoder = createStereoDecoder(frames, rate);
  const cut = (frames - 2) * 8 + 1;
  decoder.push(bytes.subarray(0, cut));
  const invalid = f32le(new Float32Array([0.5, 0, NaN, 0]));
  assert.throws(() => decoder.push(invalid.subarray(1)), /Nonfinite/);
  decoder.push(bytes.subarray(cut, frames * 8 - 1));
  decoder.push(bytes.subarray(frames * 8 - 1));
  const report = decoder.finish();
  assert.strictEqual(decoder.finish(), report);
  assert.deepEqual(report.silences, [{startMs: 1000 / rate, endMs: frames * 1000 / rate}]);
  assert.deepEqual(report, expectedDecoded(rate, padded.subarray(0, frames * 2)));
});
