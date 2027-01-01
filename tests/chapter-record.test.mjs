import test from 'node:test';
import assert from 'node:assert/strict';
import {picture} from '../src/lib/film-format.mjs';
import * as splice from '../src/lib/film-splice.mjs';
import * as cues from '../src/lib/press-cues.mjs';
import * as reels from '../src/lib/reel-queue.mjs';
import {cacheName, reelCapacity, shortHash, checkpoints, checkQueues, CutError, matchesProbe, parseArgs, planCut, timingOf}
  from '../src/lib/chapter-record.mjs';

const args = ['zh', 'schoolhouse', 'teacher', '6'];
const options = parseArgs(args);
const reader = {
  durationMs: 4000, epoch: 510,
  marks: [{id: 'intro', ms: 0}, {id: 'schoolhouse', ms: 1001}, {id: 'teacher', ms: 2000},
    {id: 'outro', ms: 3000}],
  titles: {intro: '序', schoolhouse: '学堂', teacher: '老师', outro: '尾声'},
  events: [{second: 0.2, text: '甲'}, {second: 3, text: '乙'}],
  holds: [{start: 970, end: 3100}],
};
const selected = {startMs: 1001, endMs: 3000, startFrame: 31, endFrame: 90};
const chunks = [{start: 31, end: 90, runs: [{frame: 31, repeat: 59}]}];

// Contract fixtures only: this test suite does not need new production exports to load.
const contract = {
  cutChapters(marks, duration, fps) {
    assert.deepEqual([marks, duration, fps], [reader.marks, 4000, 30]);
    return marks.map(({id}, i) => ({id, startFrame: [0, 31, 60, 90][i]}));
  },
  selectChapter(chapters, from, to) {
    assert.deepEqual([chapters[1].id, from, to], ['schoolhouse', 'schoolhouse', 'teacher']);
    return selected;
  },
  chapterFrames(...params) {
    assert.deepEqual(params, [4000, 30, reader.holds, 900, 1001, 3000]);
    return chunks;
  },
};

test('exact CLI, fixed file names and canonical bounded worker count', () => {
  assert.deepEqual(options, {lang: 'zh', from: 'schoolhouse', to: 'teacher', workers: 6,
    file: 'sonnet-reader.html', indexName: 'cut-zh-schoolhouse-teacher.json'});
  assert.equal(parseArgs(['en', 'part-1', 'part-1', '1']).file, 'sonnet-reader-en.html');
  for (const bad of [args.slice(0, 3), [...args, 'extra'], ['fr', ...args.slice(1)]]) {
    assert.throws(() => parseArgs(bad), CutError);
  }
  for (const id of ['../x', 'a/b', 'a\\b', 'a:stream', 'x.', 'x ', 'x\n', 'a&b', '-y', '', 'a'.repeat(65)]) {
    assert.throws(() => parseArgs(['zh', id, 'end', '2']), CutError);
    assert.throws(() => parseArgs(['zh', 'start', id, '2']), CutError);
  }
  for (const count of ['0', '06', ' 2', '2.0', '-1', '1e1', '+1', '33', '2;dir']) {
    assert.throws(() => parseArgs([...args.slice(0, 3), count]), CutError);
  }
});

test('full timing is projected without rebasing or copying unrelated page fields', () => {
  const timing = timingOf({...reader, debug: 'ignore', titles: {...reader.titles, unused: 'ignore'},
    events: reader.events.map(event => ({...event, extra: 1}))});
  assert.deepEqual(timing, reader);
  for (const changes of [{durationMs: Infinity}, {epoch: NaN}, {titles: {}},
    {marks: [reader.marks[0], reader.marks[0]]}, {marks: reader.marks.toReversed()},
    {events: [{second: '1', text: 'bad'}]}, {holds: [{start: 30, end: 40}, {start: 36, end: 50}]}]) {
    assert.throws(() => timingOf({...reader, ...changes}), CutError);
  }
});

test('inclusive chapter selection; absolute frames and holds crossing both boundaries', () => {
  const {index, transitions} = planCut(options, timingOf(reader), contract);
  assert.deepEqual(index, {lang: 'zh', from: 'schoolhouse', to: 'teacher', fps: 30,
    ...reader, startFrame: 31, endFrame: 90});
  assert.deepEqual(checkpoints(chunks[0], transitions), [{frame: 31, pose: 31}, {frame: 60, pose: 31}]);
  assert.deepEqual(checkpoints({start: 59, end: 70, runs: [{frame: 59, repeat: 1}, {frame: 60, repeat: 10}]},
    transitions), [{frame: 59, pose: 59}, {frame: 60, pose: 60}]);
  for (const to of ['intro', 'missing']) {
    assert.throws(() => planCut({...options, to}, reader, contract), CutError);
  }
  for (const endFrame of [89, 91]) {
    assert.throws(() => planCut(options, reader, {...contract, selectChapter: () => ({...selected, endFrame})}), CutError);
  }
  assert.throws(() => planCut(options, reader, {...contract, chapterFrames: () => [
    {...chunks[0], runs: [{frame: 0, repeat: 59}]},
  ]}), CutError);
});

test('one final chapter starting at an exact fractional sample', () => {
  const ms = 31 * 1000 / 30;
  const timing = timingOf({...reader, durationMs: 1100, marks: [reader.marks[0], {id: 'teacher', ms}]});
  const range = {startMs: ms, endMs: 1100, startFrame: 31, endFrame: 33};
  const cut = planCut({...options, from: 'teacher'}, timing, {
    cutChapters: () => [{id: 'intro', startFrame: 0}, {id: 'teacher', ...range}],
    selectChapter: () => range,
    chapterFrames: () => [{start: 31, end: 33, runs: [{frame: 31, repeat: 2}]}],
  });
  assert.deepEqual([cut.index.startFrame, cut.index.endFrame], [31, 33]);
});

test('resume assignments must partition original indices, not the filtered array', () => {
  const work = [0, 1, 2, 3, 4];
  const queues = [[4], [0, 2]];
  assert.equal(checkQueues(work, [1, 3], 2, queues), queues);
  assert.deepEqual(checkQueues(work, work, 2, []), []);
  for (const bad of [[[0, 1, 2]], [[0, 2]], [[0, 2], [2, 4]], [[0, 2, 5]], [[0], [2], [4]]]) {
    assert.throws(() => checkQueues(work, [1, 3], 2, bad), CutError);
  }
});

test('probe requires exact decoded count, dimensions and encoding, not just metadata', () => {
  const stream = {codec_name: 'h264', pix_fmt: 'yuv420p', color_range: 'tv', width: picture.width, height: picture.height,
    avg_frame_rate: '30/1', nb_frames: '59', nb_read_frames: '59'};
  const json = (...streams) => JSON.stringify({streams});
  assert.ok(matchesProbe(json(stream), 59));
  for (const bad of ['not json', 'null', json(), json(stream, stream), ...[
    {width: 1280}, {height: 719}, {nb_read_frames: undefined}, {nb_read_frames: '59x'},
    {pix_fmt: 'yuvj420p'}, {color_range: 'pc'}, {color_range: 'unknown'}, {color_range: undefined},
    {nb_read_frames: '58'}, {nb_frames: '60'}, {avg_frame_rate: '24/1'}, {codec_name: 'hevc'},
  ].map(change => json({...stream, ...change}))]) assert.equal(matchesProbe(bad, 59), false);
});

test('cache separation includes reader, scripts, Chrome, range, timing and plan, not workers', () => {
  const plan = planCut(options, reader, contract);
  const key = (value = plan, version = '1', files = ['ab', 'c']) => cacheName(value, version, files);
  assert.match(key(), /^chapter-[a-f0-9]{64}$/);
  assert.equal(key(), key(planCut({...options, workers: 1}, reader, contract)));
  assert.notEqual(key(), key(plan, '2'));
  for (const sources of [['a', 'bc'], ['xx', 'c'], ['ab', 'd']]) assert.notEqual(key(), key(plan, '1', sources));
  for (const diff of [{lang: 'en'}, {from: 'intro'}, {to: 'outro'}, {epoch: 511}, {events: []}, {holds: []}]) {
    assert.notEqual(key(), key({...plan, index: {...plan.index, ...diff}}));
  }
  assert.notEqual(key(), key({...plan, chunks: []}));
});

const api = {...splice, ...cues, ...reels};
const ready = ['cutChapters', 'selectChapter', 'chapterFrames', 'pendingReels'].every(k => typeof api[k] === 'function');
test('production chapter planner and queue contract', {skip: ready ? false : 'pending new library exports'}, () => {
  const plan = planCut(options, timingOf(reader), api);
  assert.deepEqual(plan.chunks, chunks);
  const queues = api.pendingReels(plan.chunks, [0], 2);
  checkQueues(plan.chunks, [0], 2, queues);
});

test('x264 reels keep a common decode delay across short final remainders', () => {
  for (const count of [1, 2, 900, 901, 902, 9000, 9001, 9002, 9003]) {
    const durationMs = Math.floor((count + 30) * 1000 / 30);
    const timing = {...reader, durationMs, marks: [reader.marks[0], {id: 'teacher', ms: 1000}],
      holds: [{start: 0, end: durationMs}]};
    const {chunks} = planCut({...options, from: 'teacher'}, timing, {...splice, ...cues});
    assert.equal(chunks[0].start, 30);
    assert.equal(chunks.at(-1).end, 30 + count);
    for (const {start, end, runs} of chunks) {
      assert.ok(end - start >= Math.min(count, 3));
      assert.deepEqual(runs, [{frame: start, repeat: end - start}]);
    }
  }
});

test('short reel sizes preserve the last frames and invalidate incompatible cached chunks', () => {
  for (const count of [900, 901, 902, 903, 24001, 25201, 25202, 27000]) {
    const size = reelCapacity(count);
    const chunks = cues.planFrames(Math.floor(count * 1000 / 30), 30, [], size);
    assert.equal(chunks.at(-1).end, count);
    assert.ok(chunks.every(c => c.end - c.start >= 3 && c.end - c.start <= 900));
    const key = shortHash(1.5, 'reader', 'capture', size);
    assert.match(key, /^[0-9a-f]{14}$/);
    assert.notEqual(key, shortHash(1.5, 'reader', 'capture', size - 1));
  }
  assert.throws(() => reelCapacity(0), CutError);
});
