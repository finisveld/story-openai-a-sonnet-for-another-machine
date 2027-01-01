import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionFor} from '../scripts/film-picture.mjs';
import {CutError, parseArgs, timingOf}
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

test('inclusive chapter selection preserves absolute frames and rejects missing or reversed endpoints', () => {
  const source = {shots:reader.marks.map(({id},i)=>({id,start:[0,31,60,90][i],end:[31,60,90,120][i]}))};
  assert.deepEqual(selectionFor(source),{startFrame:0,endFrame:120});
  assert.deepEqual(selectionFor(source,'schoolhouse','teacher'),{startFrame:31,endFrame:90});
  assert.deepEqual(selectionFor(source,'outro','outro'),{startFrame:90,endFrame:120});
  assert.throws(()=>selectionFor(source,'teacher','schoolhouse'));
  assert.throws(()=>selectionFor(source,'missing','teacher'));
  assert.throws(()=>selectionFor(source,'teacher'));
});
