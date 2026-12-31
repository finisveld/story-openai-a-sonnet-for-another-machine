// ffprobe v:0 packets, 1/90000 time base at 30 fps. DTS is signed and may
// change during muxing; it is checked for validity, not used for alignment.
const TICKS = 90_000 / 30;
const CSV = /^(\d+),(-?\d+),(\d+),SHA256:([0-9a-f]{64})\r?\n?$/;

function parsePacket(line, source) {
  const fields = typeof line === 'string' && CSV.exec(line);
  if (!fields) throw new Error(`malformed ${source} packet: expected pts,dts,duration,SHA256:<64 lowercase hex>`);
  const [, pts, dts, duration, hash] = fields;
  const ticks = Number(pts);
  if (!Number.isSafeInteger(ticks) || ticks % TICKS !== 0) {
    throw new Error(`invalid ${source} PTS: expected a safe multiple of ${TICKS}`);
  }
  if (!Number.isSafeInteger(Number(dts))) throw new Error(`invalid ${source} DTS`);
  if (Number(duration) !== TICKS) throw new Error(`invalid ${source} duration: expected ${TICKS}`);
  return { frame: ticks / TICKS, hash };
}

// Successful consumers always read through EOF. On failure, including a rejected
// next(), explicitly close the iterator without masking the verification error.
async function withReader(lines, source, consume) {
  const open = lines?.[Symbol.asyncIterator] ?? (source === 'part' && lines?.[Symbol.iterator]);
  if (typeof open !== 'function' || typeof lines === 'string') {
    throw new TypeError(`${source} must supply an ${source === 'full' ? 'async ' : ''}iterable of lines`);
  }
  const iterator = open.call(lines);
  async function read(expectEnd = false) {
    for (;;) {
      const { value, done } = await iterator.next();
      if (done) {
        if (expectEnd) return;
        throw new Error(`missing ${source} packet`);
      }
      if (value === '' || value === '\r' || value === '\n' || value === '\r\n') continue;
      if (expectEnd) throw new Error(`extra ${source} packet`);
      return parsePacket(value, source);
    }
  }
  try {
    return await consume(read);
  } catch (error) {
    try { await iterator.return?.(); } catch { /* Preserve the original failure. */ }
    throw error;
  }
}

async function comparePart(part, index, offset, readFull, last) {
  let packet = 0;
  try {
    const { file, frames, lines } = part;
    if (typeof file !== 'string' || !file.trim()) throw new TypeError('expected a non-blank file name');
    if (!Number.isSafeInteger(frames) || frames <= 0) {
      throw new RangeError('frames must be a positive safe integer');
    }
    if (!Number.isSafeInteger((offset + frames - 1) * TICKS)) {
      throw new RangeError('full PTS exceeds the safe integer range');
    }
    await withReader(lines, 'part', async readPart => {
      // Exactly frames distinct positions in [0, frames) proves complete coverage.
      const seen = new Uint8Array(Math.ceil(frames / 8));
      for (; packet < frames; packet++) {
        const { frame, hash } = await readPart();
        if (frame >= frames) throw new Error(`part PTS frame ${frame} outside [0, ${frames})`);
        const byte = Math.floor(frame / 8);
        const bit = 1 << (frame % 8);
        if (seen[byte] & bit) throw new Error(`duplicate part PTS frame ${frame}`);
        seen[byte] |= bit;

        const full = await readFull();
        if (full.frame !== offset + frame) {
          throw new Error(`PTS mismatch: expected frame ${offset + frame}, got ${full.frame}`);
        }
        if (full.hash !== hash) throw new Error('SHA256 hash mismatch');
      }
      await readPart(true);
      if (last) await readFull(true);
    });
    return offset + frames;
  } catch (cause) {
    const file = typeof part?.file === 'string' ? ` (${part.file})` : '';
    const where = `parts[${index}]${file} packet ${packet} (full packet ${offset + packet})`;
    throw new Error(`${where}: ${cause?.message ?? String(cause)}`, { cause });
  }
}

/** Compare encoded packets in demux order. All diagnostic indices are zero-based. */
export async function comparePackets(parts, full) {
  if (!Array.isArray(parts) || parts.length === 0) throw new TypeError('parts must be a non-empty array');
  const count = parts.length;
  return withReader(full, 'full', async readFull => {
    let frames = 0;
    for (let i = 0; i < count; i++) {
      frames = await comparePart(parts[i], i, frames, readFull, i === count - 1);
    }
    return { frames, parts: count };
  });
}
