import {test} from 'node:test';
import assert from 'node:assert/strict';
import {masterTimeline} from './master-timeline.mjs';

const parts=[
  {file:'one.mp4',frames:480,chapters:[{id:'a',title:'a',start:0,end:112},{id:'b',title:'b',start:112,end:236},{id:'c',title:'c',start:236,end:480}]},
  {file:'two.mp4',frames:560,chapters:[{id:'d',title:'d',start:0,end:560}]},
];
const index={holds:[{end:2100},{end:6220}],titles:{a:'问',b:'回答',c:'题名',d:'留言'},epoch:16000,
  events:[{second:0,text:'第一封'},{second:6,text:'第二封'}]};
const proof=[{id:'b',frame:185,reason:'middle'},{id:'b',frame:186,reason:'motion'},{id:'d',frame:480,reason:'start'}];

test('join the series mark once, keep the remaining page turn, let messages override titles',()=>{
  const {frames,sheet,chapters,captions,samples}=masterTimeline(parts,index,proof);
  assert.equal(frames,1088);
  assert.deepEqual(chapters.map(c=>c.start),[0,112,186,234,284,528]);
  assert.deepEqual(sheet.chapters.map(c=>c.start),chapters.map(c=>c.start));
  assert.equal(chapters[2].title,'Finisveld Story');
  assert.equal(chapters[3].title,'回答');
  assert.deepEqual(samples.mapped.map(p=>p.frame),[185,234,528]);
  assert.deepEqual(samples.inserted.map(p=>p.frame),[186,233]);
  assert.match(captions,/00:00:17\.600 --> 00:00:23\.433\n第一封/);
  assert.match(captions,/00:00:23\.600 .*\n第二封/);
  assert.doesNotMatch(captions,/留言/);
});

test('solo chapter one does not inherit samples or subtitles from the following chapter',()=>{
  const {samples,frames,captions}=masterTimeline(parts.slice(0,1),index,proof);
  assert.equal(frames,528);
  assert.equal(samples.mapped.length,2);
  assert.doesNotMatch(captions,/第一封/);
  assert.match(captions,/题名/);
  assert.throws(()=>masterTimeline(parts,{...index,holds:[{}, {end:31000}]},proof),/first reel/);
});
