import assert from 'node:assert/strict';
import test from 'node:test';
import {placeOpening} from './camera-plan.mjs';
import {createReadingCut} from './cut-list.mjs';

function finish(marks){
  return createReadingCut(marks.map(m=>({...m,travelMs:m.travelMs??0})));
}

for(const en of [false,true])for(const short of [false,true]){
  const label=(en?'English':'Chinese')+' '+(short?'short':'full');
  test(label+' gives the interval its own exposure and leaves the full title on screen until the cut',()=>{
    const opening=placeOpening(en,0,1764,1836);
    const shift=[{y:2484,holdMs:3000}];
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
  });
}
