import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readingPose} from '../src/lib/wait-cut.mjs';

const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
const component=read('../src/components/WaitReading.astro');
const dispatch=read('../src/components/Dispatch.astro');
const timeline=JSON.parse(component.match(/const threads=(.+);/)[1]);
const entries=[...dispatch.matchAll(/^ \[(\d+),(\d+),.+?,(\d+)\],?$/gm)].map(m=>m.slice(1).map(Number));
const closeups=[...component.matchAll(/^  \[(\d+),'(16:1[5-9]:\d\d)',/gm)].slice(0,7);
test('three threads place all nine messages on the same second as Dispatch',()=>{
  assert.equal(entries.length,9);
  assert.deepEqual(timeline,[0,1,2].map(lane=>entries.filter(row=>row[1]===lane).map(row=>row[0])));
  assert.deepEqual(closeups.map(m=>Number(m[1])),[0,6,41,71,127,179,213]);
  for(const [,position,stamp] of closeups){
    assert.equal(Date.parse('2026-12-18T'+stamp+'-08:00')-Date.parse('2026-12-18T16:15:39-08:00'),1000*Number(position));
  }
});
test('an exact selected moment survives rewind and out-of-order studio seeks',()=>{
  const points=closeups.map(m=>Number(m[1]));
  for(let index of [6,1,0,3,2,4,5,0]){
    const time=(index+.5)/points.length;
    assert.deepEqual(readingPose(time,points),{index,position:points[index],ink:1});
  }
  const frames=Array.from({length:721},(_,i)=>readingPose(i/720,points));
  for(let i=1;i<frames.length;i++){
    assert.ok(frames[i].position>=frames[i-1].position);
    assert.ok(frames[i].position-frames[i-1].position<1.25);
    assert.deepEqual(readingPose((720-i)/720,points),frames[720-i]);
  }
});
const archive=new URL('../research/archive/data/blocks.json',import.meta.url);
test('local report times, lead request, replies, restoration and citation count', {skip:!existsSync(archive)},()=>{
  const rows=JSON.parse(readFileSync(archive,'utf8')).entries;
  const at=id=>Date.parse(rows[id-1].quote.time);
  for(const [offset,,id] of entries)assert.equal(at(id)-at(188),offset*1000);
  for(const [first,last,seconds] of [[175,177,12],[301,313,16],[305,188,44],[199,189,35],[189,191,9],[199,200,65],[189,200,30],[201,670,31],[670,671,21],[671,311,34],[301,311,733],[311,193,17]]){
    assert.equal(at(last)-at(first),seconds*1000,first+' to '+last);
  }
  for(const id of [175,179,180,184,186]){
    assert.ok(component.includes(rows[id-1].quote.time.slice(11,19)),String(id));
  }
  assert.match(rows[191].text,/13 of the 16 active subagents/);
  assert.match(rows[309].text,/conversation history intact/);
  assert.match(rows[312].text,/Need preserve original ID/);
});
