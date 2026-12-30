import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {localFile} from '../scripts/chapter-files.mjs';
import {cutRequest, checkIndex, cutTimeline, bedPlan, pcmBlocks} from '../src/lib/chapter-finish.mjs';
import {concatReels, checkMovie} from '../src/lib/chapter-media.mjs';

const request = cutRequest(['zh', 'schoolhouse', 'teacher']);
const cache = 'ab19'.repeat(16);
const suffix = 'c0fe'.repeat(8);
const reel = (i, dir = cache, tag = suffix) =>
  `.renders/chapter-${dir}/${String(i).padStart(7, '0')}-${tag}.mp4`;
const marks = [
  {id: 'opening', ms: 0}, {id: 'schoolhouse', ms: 1001},
  {id: 'teacher', ms: 1040}, {id: 'after', ms: 2134},
];
const index = {
  lang: 'zh', from: 'schoolhouse', to: 'teacher', fps: 30, durationMs: 5001, epoch: 100,
  marks, titles: {schoolhouse: '校舍', teacher: '老师 #1;=A'}, events: [], holds: [],
  startFrame: 31, endFrame: 65, paths: [reel(0), reel(1, cache, '7'.repeat(32))],
};
// Fixed cutChapters/selectChapter results: the helpers can be tested even in
// a checkout without the recorder or the new media-library exports.
const chapters = [
  {id: 'opening', startMs: 0, endMs: 1001, startFrame: 0, endFrame: 31},
  {id: 'schoolhouse', startMs: 1001, endMs: 1040, startFrame: 31, endFrame: 32},
  {id: 'teacher', startMs: 1040, endMs: 2134, startFrame: 32, endFrame: 65},
  {id: 'after', startMs: 2134, endMs: 5001, startFrame: 65, endFrame: 151},
];
const span = {startMs: 1001, endMs: 2134, startFrame: 31, endFrame: 65};

test('request and matching JSON only; no first, unknown or reversed selection', () => {
  assert.equal(request.stem, 'cut-zh-schoolhouse-teacher');
  assert.equal(cutRequest(['en', 'year-77', 'year-77']).iso, 'eng');
  for (const args of [['fr', 'a', 'b'], ['en', 'a'], ['zh', 'a', 'b', '6'], ['en', '../a', 'b'], ['zh', 'a', 'b\n']]) {
    assert.throws(() => cutRequest(args));
  }
  for (const patch of [{lang: 'en'}, {fps: 24}, {marks: [...marks, marks[0]]}, {epoch: NaN}, {paths: []}]) {
    assert.throws(() => checkIndex({...index, ...patch}, request));
  }
  for (const from of ['opening', 'after', 'unknown']) {
    assert.throws(() => checkIndex({...index, from}, cutRequest(['zh', from, 'teacher'])),
      from === 'opening' ? /ident/ : /selection/);
  }
});

test('only one recorder cache and contiguous zero-based sequence numbers in the supplied order', () => {
  const check = paths => checkIndex({...index, paths}, request);
  assert.deepEqual(check(index.paths), index.paths);
  assert.deepEqual(check(index.paths.map(p => p.replaceAll('/', '\\'))), index.paths);
  for (const paths of [[reel(1)], [reel(0), reel(2)], [reel(0), reel(2), reel(1)],
    [reel(0), reel(0)], [reel(0), reel(0, cache, 'a'.repeat(32))]]) {
    assert.throws(() => check(paths), /sequence/);
  }
  assert.throws(() => check([reel(0), reel(1, 'f'.repeat(64))]), /Mixed chapter caches/);
});

test('reject noncanonical directories, filenames, traversal, aliases and concat directives', () => {
  for (const path of [null, '.renders/ch/0.mp4', reel(0, cache.slice(1)), reel(0, cache + '0'),
    reel(0, cache.toUpperCase()), reel(0, 'g'.repeat(64)), reel(0, cache, suffix.toUpperCase()),
    reel(0, cache, suffix.slice(1)), reel(0, cache, suffix + '1'), reel(0, cache, 'z'.repeat(32)),
    reel(0).replace('0000000-', '0-'), reel(0).replace('0000000-', '00000000-'),
    reel(0).replace('mp4', 'MP4'), reel(0).replace('/', '/./'), reel(0) + '\n']) {
    assert.throws(() => checkIndex({...index, paths: [path]}, request), /recorder path/);
  }
  for (const path of ['c:\\x.mp4', '\\\\host\\x.mp4', '/x.mp4', '.renders-else/x.mp4', '.renders/../x.mp4',
    '.renders/a\\..\\x.mp4', '.renders/a.\\x.mp4', '.renders/COM1.mp4', '.renders/foo:bar.mp4',
    ".renders/a'\nfile x.mp4", '.renders/file.m3u8', '.renders/CH/2.MP4', `.renders/${request.stem}.mp4`]) {
    assert.throws(() => checkIndex({...index, paths: [index.paths[0], path]}, request));
  }
});

function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'finish-chapter-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  return root;
}

test('inspect each directory before descending, including .renders and Windows cache junctions', t => {
  const root = project(t);
  const actual = join(root, reel(0));
  mkdirSync(dirname(actual), {recursive: true});
  writeFileSync(actual, 'fixture');
  assert.equal(localFile(root, reel(0)), actual);
  assert.throws(() => localFile(root, `.renders/../${reel(0)}`), /Unsafe project path/);
  for (const component of ['.renders', `.renders/chapter-${cache}`]) {
    const other = project(t);
    const alias = join(other, component);
    mkdirSync(dirname(alias), {recursive: true});
    symlinkSync(join(root, component), alias, process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(() => localFile(other, reel(0)), /Unsafe project directory/);
  }
});

test('reject file links even to a sibling and do not resolve dangling links', t => {
  const root = project(t);
  mkdirSync(dirname(join(root, reel(0))), {recursive: true});
  writeFileSync(join(root, reel(0)), 'fixture');
  try {
    symlinkSync(join(root, reel(0)), join(root, reel(1)), 'file');
    symlinkSync(join(root, 'missing.mp4'), join(root, reel(2)), 'file');
  } catch (err) {
    if (process.platform === 'win32' && err.code === 'EPERM') return t.skip('File symlink privilege required');
    throw err;
  }
  for (const i of [1, 2]) assert.throws(() => localFile(root, reel(i)), /Unsafe project file/);
});

test('relative chapter sheet and VTT sampling retain the one-frame chapter and all of the last chapter', () => {
  const {frames, local, sheet} = cutTimeline(index, chapters, span);
  assert.equal(frames, 34);
  assert.deepEqual(local, [
    {id: 'schoolhouse', startMs: 0, endMs: 33}, {id: 'teacher', startMs: 33, endMs: 1133},
  ]);
  assert.deepEqual(sheet.chapters, [
    {ids: ['校舍'], start: 0, end: 1}, {ids: ['老师 #1;=A'], start: 1, end: 34},
  ]);
  assert.ok(sheet.metadata.includes('TIMEBASE=1/30\nSTART=1\nEND=34\ntitle=老师 \\#1\\;\\=A'));
  for (const patch of [{startFrame: 30}, {endFrame: 64}, {titles: {schoolhouse: '校舍'}}]) {
    assert.throws(() => cutTimeline({...index, ...patch}, chapters, span));
  }
  assert.throws(() => cutTimeline(index, chapters, {...span, endFrame: 32}));
  const early = structuredClone(chapters);
  early[1].startFrame = 30;
  assert.throws(() => cutTimeline({...index, startFrame: 30}, early, {...span, startFrame: 30}), /misaligned/);
  const single = {...index, lang: 'en', to: 'schoolhouse', endFrame: 32, titles: {schoolhouse: 'Schoolhouse'}};
  const one = cutTimeline(single, chapters, chapters[1]);
  assert.equal(one.sheet.frames, 1);
  assert.equal(one.sheet.chapters[0].ids[0], 'Schoolhouse');
});

test('absolute message silence and loop phase, separate local fades', () => {
  const plan = bedPlan({...index, durationMs: 15000, endFrame: 331,
    events: [{second: 2.5, text: 'a'}, {second: 6, text: 'b'}]});
  assert.deepEqual(plan.intervals, [{start: 2600, end: 6100}]);
  assert.equal(plan.start, 31 * 1600);
  assert.equal(plan.count, 480000);
  const start = 31 * 1000 / 30;
  assert.equal(plan.levelAt(start), 0);
  assert.ok(plan.levelAt(start + 100) < plan.levelAt(start + 5000));
  assert.ok(plan.levelAt(start + 9900) < plan.levelAt(start + 5000));
  assert.equal(plan.levelAt(start + 10001), 0);
  assert.deepEqual(bedPlan(index).intervals, []);
});

test('sample fades reach zero on the real endpoints, not the padded endpoint or a pipe boundary', () => {
  for (const [durationMs, missing] of [[2134, 1568], [2150, 800], [2166, 32], [5001, 0]]) {
    const plan = bedPlan({...index, durationMs});
    const last = plan.available - 1;
    const gain = i => plan.levelAt((plan.start + i) * 1000 / 48000);
    assert.equal(plan.available, 34 * 1600 - missing);
    assert.equal(gain(0), 0);
    assert.equal(gain(last), 0);
    assert.ok(gain(2) > gain(1) && gain(1) > 0);
    assert.ok(gain(last - 2) > gain(last - 1) && gain(last - 1) > 0);
    assert.ok(gain(47999) > 0 && gain(48000) > 0);
    const blocks = [...pcmBlocks((start, count) => {
      assert.ok(start + count <= plan.start + plan.available);
      return new Float32Array(count * 2).fill(0.5);
    }, plan)];
    assert.equal(blocks.reduce((n, b) => n + b.length / 2, 0), 34 * 1600);
    const tail = blocks.at(-1);
    const boundary = tail.length - 2 * missing;
    assert.equal(tail[boundary - 1], 0.5);
    assert.ok(tail.subarray(boundary).every(x => x === 0));
  }
});

test('pipe produces exact stereo sample counts in bounded blocks; pad only the partial film tail', () => {
  const plan = bedPlan({...index, durationMs: 2134});
  const calls = [];
  const blocks = [...pcmBlocks((start, count) => {
    calls.push([start, count]);
    return new Float32Array(count * 2).fill(0.5);
  }, plan)];
  assert.deepEqual(calls, [[49600, 48000], [97600, 4832]]);
  assert.deepEqual(blocks.map(b => b.length), [96000, 12800]);
  assert.equal(blocks[1][9663], 0.5);
  assert.ok(blocks[1].subarray(9664).every(n => n === 0));
  for (const value of [NaN, Infinity, -1.1]) {
    assert.throws(() => [...pcmBlocks((_, n) => new Float32Array(n * 2).fill(value), plan)], /PCM/);
  }
  assert.throws(() => [...pcmBlocks(() => new Float32Array(2), plan)], /PCM/);
});

const video = n => ({codec_type: 'video', codec_name: 'h264', width: 1280, height: 720, pix_fmt: 'yuv420p',
  start_pts: 0, time_base: '1/90000', duration_ts: 3000 * n, avg_frame_rate: '30/1',
  nb_read_packets: String(n), nb_read_frames: String(n), nb_frames: String(n)});

test('concat uses ordered generated names and cumulative microseconds; never trims surplus reels', () => {
  const probes = [1, 1, 1].map(n => ({streams: [video(n)]}));
  const {list} = concatReels(probes, 3);
  assert.equal(list, 'ffconcat version 1.0\nfile reel-0.mp4\nduration 0.033333\n' +
    'file reel-1.mp4\nduration 0.033334\nfile reel-2.mp4\nduration 0.033333\n');
  assert.throws(() => concatReels(probes, 2));
  probes[1].streams[0].codec_name = 'hevc';
  assert.throws(() => concatReels(probes, 3));
});

test('verify decoded video, AAC sync, optional language and chapter timing before publish', () => {
  const {sheet} = cutTimeline(index, chapters, span);
  const movie = {
    streams: [video(34), {codec_type: 'audio', codec_name: 'aac', channels: 2, sample_rate: '48000',
      start_pts: 0, time_base: '1/48000', duration_ts: 54400, nb_read_frames: '54'},
    {codec_type: 'subtitle', codec_name: 'mov_text', disposition: {default: 0}, tags: {language: 'zho'}}],
    chapters: [{time_base: '1/1000', start: 0, end: 33, tags: {title: '校舍'}},
      {time_base: '1/1000', start: 33, end: 1133, tags: {title: '老师 #1;=A'}}],
  };
  const verify = m => checkMovie(m, sheet, 'h264', 'zho');
  verify(movie);
  // The final 800 samples are inside the 34-frame movie, not a reason to
  // shorten it to the source bed or lengthen it to another AAC packet.
  const partial = bedPlan({...index, durationMs: 2150});
  assert.equal(movie.streams[1].duration_ts, partial.count);
  for (const duration of [partial.available, partial.count - 1, partial.count + 1, 54 * 1024]) {
    const wrong = structuredClone(movie);
    wrong.streams[1].duration_ts = duration;
    assert.throws(() => verify(wrong), /audio/);
  }
  for (const mutate of [m => m.streams[0].nb_read_frames = '33', m => m.streams[0].duration_ts += 3000,
    m => m.streams[1].duration_ts -= 1600,
    m => m.streams[2].disposition.default = 1, m => m.streams[2].tags.language = 'eng',
    m => m.chapters[1].start = 66, m => m.chapters[0].tags.title = 'wrong']) {
    const broken = structuredClone(movie);
    mutate(broken);
    assert.throws(() => verify(broken));
  }
});
