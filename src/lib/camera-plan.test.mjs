import assert from 'node:assert/strict';
import test from 'node:test';
import {placeOpening, shiftPlan, waitPlan, placeShots, secondAt} from './camera-plan.mjs';
import {focalPosition, readingPlan, setFor} from './takes.mjs';
import {createReadingCut} from './cut-list.mjs';

function finish(marks){
  return createReadingCut(marks.map(m=>({...m,travelMs:m.travelMs??0})));
}

for(const en of [false,true])for(const short of [false,true]){
  const label=(en?'English':'Chinese')+' '+(short?'short':'full');
  test(label+' gives the interval its own exposure and leaves the full title on screen until the cut',()=>{
    const opening=placeOpening(en,0,1764,1836);
    const shift=placeShots(shiftPlan(en,short),2484,3715.25);
    const route=finish([...opening,...shift]);
    const arrival=route.timeAt(shift[0].y);
    const ident=route.timeAt(opening.at(-1).y);
    assert.equal(ident,en?15010:15300);
    assert.equal(route.at(ident-2).y,opening.at(-2).y);
    assert.equal(arrival-ident,1600);
    assert.equal(route.at(arrival).y,shift[0].y);
    for(const dt of [1200,0,400,800]){
      const y=1836+(2484-1836)*dt/1600;
      assert.ok(Math.abs(route.at(ident+dt).y-y)<1e-6);
      assert.ok(Math.abs(route.timeAt(y)-(ident+dt))<.001);
    }
    const interval=opening.find(m=>m.action==='interval');
    assert.equal(interval.y,1323);
    assert.equal(route.at(route.timeAt(interval.y)+1430).y,interval.y);
    const post=shift[4],draft=shift[5];
    const start=route.timeAt(post.y)+post.holdMs;
    assert.equal(route.timeAt(draft.y)-start,3000);
    for(const dt of [2990,0,1950,1000,50,2000,3000]){
      const progress=(route.at(start+dt).y-post.y)/(draft.y-post.y);
      assert.equal(secondAt(progress),Math.floor(dt/1000));
    }
  });
  test(label+' keeps the two lake messages in order on reverse seek',()=>{
    const marks=placeShots(waitPlan(short),110,2476);
    const route=finish(marks);
    const reply=route.timeAt(marks[1].y);
    assert.equal(reply,short?7150:26000);
    assert.equal(route.at(reply).index,1);
    assert.equal(route.at(reply-1).index,0);
    assert.equal(route.at(route.durationMs).index,2);
    assert.equal(route.at(0).index,0);
  });
}

test('the plane keeps moving through a long read, then changes its subject once',()=>{
  const marks=placeShots(readingPlan([17100,3000,4000]),20,1250);
  const cut=finish(marks);
  assert.equal(cut.timeAt(marks[1].y),17100);
  assert.equal(cut.timeAt(marks[2].y),18290);
  assert.equal(focalPosition(.49,3),0);
  assert.equal(focalPosition(.75,3),.5);
  assert.equal(focalPosition(2.5,3),2);
  assert.equal(setFor('year-77'),'boat');
  assert.equal(setFor('sources'),undefined);
});
