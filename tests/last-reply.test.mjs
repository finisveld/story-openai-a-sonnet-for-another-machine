import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lastReplyFrame,replyPlan} from '../src/lib/last-reply.mjs';
import {catalogue,studyFrame} from '../src/studies/catalogue.mjs';
import {paintStudy} from '../src/studies/illustrations.mjs';

test('the unsent passage leads directly to the private question',()=>{
  const frame=key=>lastReplyFrame(replyPlan.find(mark=>mark[3]===key)[0]);
  const notes=frame('unsent-lines');
  assert.equal(notes.notes,1);
  const index=replyPlan.findIndex(mark=>mark[3]==='unsent-lines');
  assert.equal(replyPlan[index+1][3],'private-question');
  assert.equal(frame('private-question').wish,1);
  assert.equal(frame('forever').answer,0);
  assert.equal(frame('forever').quote,1);
  assert.equal(frame('well-not').answer,1);
  assert.equal(frame('well-not').sound,0);
  assert.equal(frame('last-comma').sound,0);
  assert.equal(frame('sent-line').sound,1);
  assert.deepEqual(notes,frame('unsent-lines'));
  for(let i=0;i<=100;i++){
    const pose=lastReplyFrame(i/100);
    for(const v of Object.values(pose))assert.ok(v>=0&&v<=1);
    assert.ok(Math.abs(pose.work+pose.inbox+pose.notes+pose.wish+pose.quote-1)<1e-9);
  }
});

test('all independent studies have two readings, report locations and seekable entry and exit points',()=>{
  const copies=['en','zh-Hans'].map(locale=>JSON.parse(readFileSync(new URL('../src/studies/text.'+locale+'.json',import.meta.url))));
  assert.equal(new Set(catalogue.map(item=>item.id)).size,13);
  for(const shot of catalogue){
    assert.ok(shot.first<=shot.last&&shot.first>0);
    assert.match(shot.source,/^https:\/\/openai\.com\/index\/surprising-agent-behavior-in-eim1\/#(41|51|52)-/);
    assert.ok(shot.entry&&shot.exit);
    for(const copy of copies){
      const {title,lines}=copy[shot.id];
      assert.ok(title&&lines.length===4&&lines.every(line=>line.trim()));
    }
    const active=new Set();
    for(let i=0;i<=100;i++){
      const {ink,x}=studyFrame(shot,i*shot.duration/100);
      assert.ok(Math.abs(ink.reduce((a,b)=>a+b)-1)<1e-10);
      assert.ok(Math.abs(x-i/100)<1e-10);
      if(ink.includes(1))active.add(ink.indexOf(1));
      assert.ok(Math.abs(studyFrame(shot,100-i,{duration:100,from:1,to:0}).x-x)<1e-10);
    }
    assert.equal(active.size,4);
  }
  assert.equal(typeof paintStudy,'function');
});
