// Big-endian JPEG fields. Callers check the enclosing segment bounds first.
function u16(bytes, offset) {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function dimension(value) {
  return Number.isInteger(value) && value > 0 && value <= 0xffff;
}

// `start` points at Lf, which includes its own two bytes but not the marker.
function readFrame(bytes, start, length, width, height) {
  if (length < 11) throw new Error('Truncated JPEG SOF header');
  const count = bytes[start + 7];
  if (count < 1 || count > 4 || length !== 8 + 3 * count) {
    throw new Error('Invalid JPEG SOF component length');
  }
  if (bytes[start + 2] !== 8) throw new Error('Unsupported JPEG sample precision');

  const actualHeight = u16(bytes, start + 3);
  const actualWidth = u16(bytes, start + 5);
  if (!actualWidth || !actualHeight) throw new Error('Invalid JPEG frame dimensions');
  for (let i = start + 8; i < start + length; i += 3) {
    const h = bytes[i + 1] >> 4;
    const v = bytes[i + 1] & 15;
    if (h < 1 || h > 4 || v < 1 || v > 4 || bytes[i + 2] > 3) {
      throw new Error('Invalid JPEG SOF component');
    }
    for (let j = start + 8; j < i; j += 3) {
      if (bytes[j] === bytes[i]) throw new Error('Duplicate JPEG SOF component');
    }
  }
  if (actualWidth !== width || actualHeight !== height) {
    throw new RangeError(`JPEG size mismatch: expected ${width}x${height}, got ${actualWidth}x${actualHeight}`);
  }
  return {width: actualWidth, height: actualHeight};
}

/**
 * Check an 8-bit baseline/progressive browser JPEG (Uint8Array, including Buffer).
 * Skip opaque segments in place and stop at the first complete SOF0/SOF2.
 * This is a capture-size guard, not a decoder: tables, scans and EOI are not verified.
 */
export function checkJpeg(bytes, width, height) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Expected JPEG bytes in a Buffer or Uint8Array');
  if (!dimension(width) || !dimension(height)) {
    throw new RangeError('Expected JPEG width and height must be integers in 1..65535');
  }
  const end = bytes.length;
  if (end < 2 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('Missing JPEG SOI');

  let pos = 2;
  while (pos < end) {
    if (bytes[pos++] !== 0xff) throw new Error('Invalid JPEG marker prefix');
    while (pos < end && bytes[pos] === 0xff) pos++; // marker fill bytes
    if (pos === end) throw new Error('Truncated JPEG marker');
    const marker = bytes[pos++];
    const sof = marker === 0xc0 || marker === 0xc2;
    // Only APP0..15, COM, DQT, DHT and DRI may precede the browser's SOF.
    // In particular, never search inside a thumbnail, past SOS or into a second image.
    if (!sof && !(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe
      && marker !== 0xdb && marker !== 0xc4 && marker !== 0xdd) {
      throw new Error('Unexpected or unsupported JPEG marker before SOF');
    }
    if (end - pos < 2) throw new Error('Truncated JPEG segment length');
    const length = u16(bytes, pos);
    if (length < 2 || length > end - pos || (marker === 0xdd && length !== 4)) {
      throw new Error('Invalid JPEG segment length');
    }
    if (sof) return readFrame(bytes, pos, length, width, height);
    pos += length;
  }
  throw new Error('Missing JPEG SOF');
}
