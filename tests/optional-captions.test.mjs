import test from 'node:test';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {optionalCaptions} from '../scripts/optional-captions.mjs';

function folder(t) {
  const dir = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'caption-boxes-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true, maxRetries: 3}));
  return dir;
}

function header(type, size, wide = false) {
  const bytes = Buffer.alloc(wide ? 16 : 8);
  bytes.writeUInt32BE(wide ? 1 : size);
  bytes.write(type, 4, 4, 'latin1');
  if (wide) bytes.writeBigUInt64BE(BigInt(size), 8);
  return bytes;
}

function box(type, payload, mode = 'normal') {
  const wide = mode === 'wide';
  const size = mode === 'last' ? 0 : payload.length + (wide ? 16 : 8);
  return Buffer.concat([header(type, size, wide), payload]);
}

const group = (type, ...children) => box(type, Buffer.concat(children));
function tkhd(enabled = true, mode = 'normal', version = 0) {
  const bytes = Buffer.alloc(version === 1 ? 96 : 84, 0x53);
  bytes[0] = version;
  bytes.writeUIntBE(enabled ? 0x12abcd : 0x12abcc, 1, 3);
  return box('tkhd', bytes, mode);
}
function hdlr(kind) {
  const bytes = Buffer.alloc(25);
  bytes.write(kind, 8, 4, 'latin1');
  return box('hdlr', bytes);
}
const media = kind => group('mdia', hdlr(kind));
const track = (kind, enabled = true) => group('trak', tkhd(enabled), media(kind));
const movie = (...tracks) => group('moov', ...tracks);
const sub = track('sbtl');

test('only the sole sbtl track_enabled bit changes, not text, audio, video or opaque payloads', t => {
  const file = join(folder(t), 'fixture.mp4');
  const build = enabled => Buffer.concat([
    box('ftyp', Buffer.from('isom0000')),
    movie(track('vide'), track('text'), track('sbtl', enabled), track('soun')),
    box('mdat', movie(sub), 'last'), // decoy track inside a final size-zero mdat
  ]);
  fs.writeFileSync(file, build(true));
  const writes = t.mock.method(fs, 'writeSync');
  optionalCaptions(file);
  assert.deepEqual(fs.readFileSync(file), build(false));
  optionalCaptions(file);
  assert.equal(writes.mock.callCount(), 1);
  assert.equal(writes.mock.calls[0].arguments[3], 1);
  assert.deepEqual(fs.readFileSync(file), build(false));
});

test('nested extended headers, reversed track children, v1 tkhd and a final size-zero moov', t => {
  const file = join(folder(t), 'wide.mp4');
  const build = enabled => {
    const handler = box('hdlr', hdlr('sbtl').subarray(8), 'wide');
    const children = Buffer.concat([box('mdia', handler, 'wide'), tkhd(enabled, 'wide', 1)]);
    return box('moov', box('trak', children, 'wide'), 'last');
  };
  fs.writeFileSync(file, build(true));
  optionalCaptions(file);
  assert.deepEqual(fs.readFileSync(file), build(false));
});

// Windows does not guarantee that seeking past EOF creates a sparse file.
// Keep two extents in a tiny real file and translate only the hole in between.
// This also checks that even a huge moov is never read as a single buffer.
test('bounded I/O inside a sparse 64-bit moov with a track beyond 4 GiB', t => {
  const file = join(folder(t), 'sparse-moov.mp4');
  const hole = 2 ** 32 + 37;
  const prefix = Buffer.concat([
    header('moov', 32 + hole + sub.length, true), header('free', 16 + hole, true),
  ]);
  fs.writeFileSync(file, Buffer.concat([prefix, sub]));
  for (const method of ['lstatSync', 'fstatSync']) {
    const original = fs[method];
    t.mock.method(fs, method, (...args) => {
      const stat = original(...args);
      if (stat.isFile()) stat.size += BigInt(hole);
      return stat;
    });
  }
  for (const method of ['readSync', 'writeSync']) {
    const original = fs[method];
    t.mock.method(fs, method, (fd, bytes, offset, length, pos) => {
      assert.ok(length <= 16);
      assert.ok(pos + length <= prefix.length || pos >= prefix.length + hole);
      return original(fd, bytes, offset, length, pos < prefix.length ? pos : pos - hole);
    });
  }
  optionalCaptions(file);
  t.mock.reset();
  assert.deepEqual(fs.readFileSync(file), Buffer.concat([prefix, track('sbtl', false)]));
});

test('native sparse extended mdat followed by moov at a real 64-bit file offset', t => {
  const file = join(folder(t), 'sparse-mdat.mp4');
  const size = 2 ** 32 + 123;
  const head = header('mdat', size, true);
  const tail = movie(sub);
  const windows=process.platform==='win32';
  if(windows){
    fs.writeFileSync(file,'',{flag:'wx'});
    // Only flag this disposable file. Never allocate a physical 4 GiB fixture.
    try{
      execFileSync('fsutil.exe',['sparse','setflag',file],{windowsHide:true,stdio:'ignore'});
    }catch{return t.skip('This volume does not allow sparse files')}
  }
  const fd = fs.openSync(file, windows?'r+':'wx+');
  try {
    fs.writeSync(fd, head, 0, head.length, 0);
    // Probe hole support cheaply before seeking over 4 GiB.
    fs.writeSync(fd, Buffer.alloc(1), 0, 1, 1024 * 1024);
    const {blocks} = fs.fstatSync(fd);
    if (!windows && !(blocks * 512 < 128 * 1024)) return t.skip('No sparse file support');
    fs.writeSync(fd, tail, 0, tail.length, size);
    optionalCaptions(file);
    assert.equal(fs.fstatSync(fd).size, size + tail.length);
    const actual = Buffer.alloc(tail.length);
    assert.equal(fs.readSync(fd, actual, 0, actual.length, size), actual.length);
    assert.deepEqual(actual, movie(track('sbtl', false)));
    const prefix = Buffer.alloc(head.length);
    assert.equal(fs.readSync(fd, prefix, 0, prefix.length, 0), prefix.length);
    assert.deepEqual(prefix, head);
  } finally { fs.closeSync(fd); }
});

function rejectUnchanged(file, bytes) {
  fs.writeFileSync(file, bytes);
  assert.throws(() => optionalCaptions(file));
  assert.deepEqual(fs.readFileSync(file), bytes);
}

test('reject missing, duplicate or conflicting track paths, even after a valid candidate', t => {
  const file = join(folder(t), 'ambiguous.mp4');
  for (const bytes of [
    movie(track('text')), movie(sub, sub), movie(sub, track('sbtl', false)),
    movie(sub, track('subt')), movie(track('clcp'), sub),
    Buffer.concat([movie(sub), movie(track('vide'))]),
    movie(group('trak', media('sbtl'))), movie(sub, group('trak', tkhd())),
    movie(group('trak', tkhd(), tkhd(false), media('sbtl'))),
    movie(group('trak', tkhd(), media('sbtl'), media('text'))),
    movie(group('trak', tkhd(), group('mdia', hdlr('sbtl'), hdlr('text')))),
    movie(sub, group('trak', tkhd(), group('mdia'))),
  ]) rejectUnchanged(file, bytes);
});

test('never borrow bytes from a sibling or patch before finishing structural checks', t => {
  const file = join(folder(t), 'malformed.mp4');
  for (const bytes of [
    Buffer.alloc(0), header('moov', 7), header('moov', 16, true).subarray(0, 15),
    header('moov', 15, true), header('moov', 0xffffffffffffffffn, true),
    movie(group('trak', box('tkhd', Buffer.alloc(3)), media('sbtl'))),
    movie(group('trak', tkhd(), group('mdia', box('hdlr', Buffer.alloc(11))))),
    movie(group('trak', tkhd(true, 'normal', 2), media('sbtl'))),
    movie(sub, header('free', 9)), movie(sub, header('free', 17, true)),
    Buffer.concat([movie(sub), Buffer.alloc(7)]),
    Buffer.concat([movie(sub), header('mdat', 0x100000000n, true)]),
    Buffer.concat([movie(sub, header('free', 0)), box('mdat', Buffer.alloc(8))]),
  ]) rejectUnchanged(file, bytes);
});

test('reject parent directory symlinks and Windows junctions', t => {
  const dir = folder(t);
  const real = join(dir, 'real');
  const alias = join(dir, 'alias');
  fs.mkdirSync(real);
  const file = join(real, 'movie.mp4');
  fs.writeFileSync(file, movie(sub));
  fs.symlinkSync(real, alias, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => optionalCaptions(join(alias, 'movie.mp4')), /directory/);
  assert.deepEqual(fs.readFileSync(file), movie(sub));
});

test('reject a direct file symlink without changing the target', t => {
  const dir = folder(t);
  const file = join(dir, 'movie.mp4');
  const alias = join(dir, 'link.mp4');
  fs.writeFileSync(file, movie(sub));
  try {
    fs.symlinkSync(file, alias, 'file');
  } catch (err) {
    if (process.platform === 'win32' && err.code === 'EPERM') return t.skip('File symlink privilege required');
    throw err;
  }
  assert.throws(() => optionalCaptions(alias), /symlink/);
  assert.deepEqual(fs.readFileSync(file), movie(sub));
});
