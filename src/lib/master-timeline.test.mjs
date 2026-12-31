import {test} from 'node:test';
import assert from 'node:assert/strict';
import {masterTimeline} from './master-timeline.mjs';

const parts=[
  {file:'one.mp4',frames:528,chapters:[
    {id:'sonnet-reader',title:'Question',start:0,end:112},
    {id:'reply',title:'Reply',start:112,end:236},
    {id:'report-title',title:'Title',start:236,end:349},
    {id:'ident',title:'Finisveld Story',start:349,end:397},
    {id:'textbook',title:'Assignment',start:397,end:528},
  ]},
  {file:'two.mp4',frames:560,chapters:[{id:'journal',title:'Messages',start:0,end:560}]},
];
const index={holds:[{end:2100},{end:6220}],
  titles:{'sonnet-reader':'问',reply:'回答','report-title':'题名',ident:'Finisveld Story',textbook:'教科书',journal:'留言'},
  epoch:17600,events:[{second:0,text:'第一封'},{second:6,text:'第二封'}]};
const proof=[
  {id:'report-title',frame:348,reason:'end'},
  {id:'ident',frame:349,reason:'start'},
  {id:'ident',frame:396,reason:'end'},
  {id:'textbook',frame:397,reason:'start'},
  {id:'journal',frame:528,reason:'start'},
];

test('title remains intact through its last frame, then the series mark leads directly into work',()=>{
  const {frames,at,sheet,chapters,captions,samples}=masterTimeline(parts,index,proof);
  assert.equal(frames,1088);
  assert.equal(at,349);
  assert.deepEqual(chapters.map(c=>c.id),['sonnet-reader','reply','report-title','ident','textbook','journal']);
  assert.deepEqual(chapters.map(c=>c.start),[0,112,236,349,397,528]);
  assert.deepEqual(sheet.chapters.map(c=>c.start),chapters.map(c=>c.start));
  assert.equal(chapters[3].title,'Finisveld Story');
  assert.equal(chapters[4].title,'教科书');
  assert.deepEqual(samples.mapped.map(p=>p.frame),[348,349,396,397,528]);
  assert.deepEqual(samples.inserted,[]);
  assert.match(captions,/00:00:17\.600 --> 00:00:23\.433\n第一封/);
  assert.match(captions,/00:00:23\.600 .*\n第二封/);
  assert.doesNotMatch(captions,/留言/);
});

test('solo chapter one uses the same cut even without holds and cannot borrow later captions',()=>{
  const {samples,frames,captions,chapters}=masterTimeline(parts.slice(0,1),{...index,holds:[]},proof);
  assert.equal(frames,528);
  assert.deepEqual(chapters,masterTimeline(parts,index,proof).chapters.slice(0,-1));
  assert.equal(samples.mapped.length,4);
  assert.doesNotMatch(captions,/第一封/);
  assert.match(captions,/00:00:13\.233 --> .*\n教科书/);
});
