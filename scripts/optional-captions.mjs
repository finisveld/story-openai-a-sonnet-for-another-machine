import fs from 'node:fs';
import {dirname} from 'node:path';

// lstat of the leaf alone would still follow a parent symlink or junction.
function regularFile(path) {
  const parents = [];
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    parents.push(dir);
    if (dirname(dir) === dir) break;
  }
  for (const dir of parents.reverse()) {
    const stat = fs.lstatSync(dir);
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error('Unsafe MP4 directory');
  }
  const stat = fs.lstatSync(path, {bigint: true});
  if (stat.isSymbolicLink() || !stat.isFile()) throw Error('Expected a regular MP4 file, not a symlink');
  return stat;
}

function checkFile(fd, expected) {
  const stat = fs.fstatSync(fd, {bigint: true});
  if (!stat.isFile() || stat.dev !== expected.dev || stat.ino !== expected.ino ||
      stat.size !== expected.size || stat.mtimeNs !== expected.mtimeNs) {
    throw Error('MP4 changed during inspection');
  }
}

function subtitleFlag(fd, fileEnd) {
  // Only box headers, the handler type and the track flags are ever read.
  // In particular, never allocate a buffer proportional to moov or mdat.
  const bytes = Buffer.alloc(12);
  function read(pos, length, end) {
    if (end - pos < length || fs.readSync(fd, bytes, 0, length, pos) !== length) {
      throw Error(`Truncated MP4 field at ${pos}`);
    }
  }

  function* children({start, end}) {
    for (let pos = start; pos < end;) {
      read(pos, 8, end);
      const type = bytes.toString('latin1', 4, 8);
      let size = bytes.readUInt32BE(0);
      let header = 8;
      if (size === 1) {
        read(pos + 8, 8, end);
        const large = bytes.readBigUInt64BE(0);
        if (large > BigInt(end - pos)) throw Error(`Oversized MP4 box at ${pos}`);
        size = Number(large);
        header = 16;
      } else if (size === 0) {
        // A zero-sized final box extends to EOF, never past its parent.
        size = fileEnd - pos;
      }
      if (type === 'uuid') header += 16;
      if (size < header || size > end - pos) throw Error(`Invalid MP4 box at ${pos}`);
      yield {type, start: pos + header, end: pos + size};
      pos += size;
    }
  }

  // Scan all siblings even after finding a match. A second header, another
  // candidate, or a malformed trailing box must prevent the write entirely.
  function required(parent, ...types) {
    const found = Object.create(null);
    for (const box of children(parent)) {
      if (!types.includes(box.type)) continue;
      if (found[box.type]) throw Error(`Ambiguous MP4 ${box.type}`);
      found[box.type] = box;
    }
    for (const type of types) {
      if (!found[type]) throw Error(`Missing MP4 ${type}`);
    }
    return found;
  }

  const {moov} = required({start: 0, end: fileEnd}, 'moov');
  let flag;
  for (const track of children(moov)) {
    if (track.type !== 'trak') continue;
    const {mdia, tkhd} = required(track, 'mdia', 'tkhd');
    const {hdlr} = required(mdia, 'hdlr');
    read(hdlr.start, 12, hdlr.end);
    if (bytes[0] !== 0) throw Error('Unsupported MP4 hdlr version');
    const kind = bytes.toString('latin1', 8, 12);
    read(tkhd.start, 4, tkhd.end);
    if (bytes[0] > 1) throw Error('Unsupported MP4 tkhd version');
    if (kind === 'subt' || kind === 'clcp' || kind === 'subp') throw Error('Unexpected additional caption type');
    if (kind !== 'sbtl') continue;
    if (flag) throw Error('Multiple MP4 subtitle tracks');
    flag = {pos: tkhd.start + 3, value: bytes[3]};
  }
  if (!flag) throw Error('Expected one optional caption track');
  return flag;
}

// FFmpeg's MOV muxer enables a sole subtitle track even with -disposition:s 0.
// Clear only track_enabled for our sbtl track. Leave the chapter text track alone.
export function optionalCaptions(path) {
  const stat = regularFile(path);
  if (stat.size > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('Unsafe MP4 file offset');
  const fd = fs.openSync(path, fs.constants.O_RDWR | (fs.constants.O_NOFOLLOW ?? 0));
  try {
    checkFile(fd, stat);
    const {pos, value} = subtitleFlag(fd, Number(stat.size));
    if (!(value & 1)) return;
    checkFile(fd, stat);
    const byte = Buffer.alloc(1);
    if (fs.readSync(fd, byte, 0, 1, pos) !== 1 || byte[0] !== value) throw Error('MP4 track flags changed');
    byte[0] &= 0xfe;
    if (fs.writeSync(fd, byte, 0, 1, pos) !== 1) throw Error('Incomplete MP4 flag write');
  } finally {
    fs.closeSync(fd);
  }
}
