import test from 'node:test';
import assert from 'node:assert/strict';
import {checkJpeg} from './reel-size.mjs';

const soi = Buffer.from([0xff, 0xd8]);
const baseline = Buffer.from('ffc00011080438078003012200021101031101', 'hex'); // 1920 x 1080
const progressive = Buffer.from('ffc2000b0802d0050001011100', 'hex'); // 1280 x 720, grayscale
const jpeg = (...parts) => Buffer.concat([soi, ...parts]);
const fullHD = bytes => checkJpeg(bytes, 1920, 1080);

function segment(marker, payload) {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

test('SOF0 checks capture pixels, not CSS size; no scan or EOI is needed', () => {
  const bytes = jpeg(baseline);
  assert.deepEqual(fullHD(bytes), {width: 1920, height: 1080});
  assert.throws(() => checkJpeg(bytes, 1280, 720), /expected 1280x720, got 1920x1080/);
  assert.throws(() => checkJpeg(bytes, 1920, 1081), /size mismatch/);
  assert.throws(() => checkJpeg(bytes, 1919, 1080), /size mismatch/);
  assert.throws(() => fullHD(jpeg(progressive, baseline)), /size mismatch/);
});

test('SOF2 skips APP metadata including a nested JPEG, comments, tables and marker fill', () => {
  const bytes = jpeg(
    segment(0xe0, Buffer.from('4a46494600010100000100010000', 'hex')),
    segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), jpeg(baseline)])),
    segment(0xe2, Buffer.from('ICC_PROFILE\0\x01\x01')),
    Buffer.alloc(7, 0xff), segment(0xef, Buffer.alloc(65533, 0xff)),
    segment(0xfe, Buffer.from([0xff, 0x00, 0xff, 0xd9])), segment(0xfe, Buffer.alloc(0)),
    segment(0xdb, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 1)])),
    segment(0xc4, Buffer.concat([Buffer.from([0, 1]), Buffer.alloc(16)])),
    segment(0xdd, Buffer.from([0, 8])), Buffer.alloc(2, 0xff), progressive,
    Buffer.from([0xff]), // the guard must not attempt to parse anything after SOF
  );
  const view = Buffer.concat([Buffer.alloc(5), bytes, baseline]).subarray(5, 5 + bytes.length);
  assert.deepEqual(checkJpeg(view, 1280, 720), {width: 1280, height: 720});
});

test('every truncation before the end of SOF fails, even with bytes beyond the view', () => {
  const bytes = jpeg(segment(0xe1, Buffer.from([1, 2, 3])), Buffer.from([0xff]), baseline);
  for (let end = 0; end < bytes.length; end++) {
    assert.throws(() => fullHD(bytes.subarray(0, end)), /JPEG/, `prefix length ${end}`);
  }
  assert.deepEqual(fullHD(bytes), {width: 1920, height: 1080});
});

test('rejects unknown formats, missing prefixes and markers not legal before browser SOF', () => {
  for (const bytes of [Buffer.from('89504e470d0a1a0a', 'hex'), baseline, jpeg(Buffer.from([0]), baseline)]) {
    assert.throws(() => fullHD(bytes), /JPEG/);
  }
  for (const code of [0x00, 0x01, 0x42, 0xc1, 0xc3, 0xc9, 0xca, 0xd0, 0xd7, 0xd8, 0xd9, 0xda, 0xf0]) {
    assert.throws(() => fullHD(jpeg(segment(code, Buffer.alloc(0)), baseline)), /marker/);
  }
});

test('rejects zero, undersized, overrun and inconsistent segment lengths', () => {
  for (const hex of ['ffe00000', 'fffe0001', 'ffdbffff', 'ffdd000300', 'ffc00002', 'ffc2000a0804380780']) {
    assert.throws(() => fullHD(jpeg(Buffer.from(hex, 'hex'), baseline)), /JPEG/);
  }
  for (const length of [0, 1, 10, 11, 16, 18, 65535]) {
    const broken = Buffer.from(baseline);
    broken.writeUInt16BE(length, 2);
    assert.throws(() => fullHD(jpeg(broken, Buffer.from([0]))), /JPEG/);
  }
});

test('validates precision, nonzero dimensions and the complete component list', () => {
  for (const [offset, value] of [[4, 12], [9, 0], [9, 2], [9, 255], [11, 0], [11, 0x51], [12, 4], [13, 1]]) {
    const broken = Buffer.from(baseline);
    broken[offset] = value;
    assert.throws(() => fullHD(jpeg(broken)), /JPEG/);
  }
  for (const offset of [5, 7]) {
    const broken = Buffer.from(baseline);
    broken.writeUInt16BE(0, offset);
    assert.throws(() => fullHD(jpeg(broken)), /frame dimensions/);
  }
});

test('requires a byte view and integer JPEG dimensions, with no coercion', () => {
  const bytes = jpeg(baseline);
  for (const bad of [null, 'jpeg', [...bytes], bytes.buffer, new Uint16Array(4)]) {
    assert.throws(() => fullHD(bad), TypeError);
  }
  for (const bad of ['1920', 0, -1, 1.5, NaN, Infinity, 65536, undefined]) {
    assert.throws(() => checkJpeg(bytes, bad, 1080), /integers/);
    assert.throws(() => checkJpeg(bytes, 1920, bad), /integers/);
  }
  const boundary = new Uint8Array(jpeg(progressive));
  boundary.set([0, 1, 0xff, 0xff], 7);
  assert.deepEqual(checkJpeg(boundary, 65535, 1), {width: 65535, height: 1});
});
