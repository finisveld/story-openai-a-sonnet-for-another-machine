import {test} from 'node:test';
import assert from 'node:assert/strict';
import {timeLetter} from './reading-pace.mjs';
import {createReadingCut} from './cut-list.mjs';

for(const [name,holdMs,travelMs] of [['zh',14531.25,1446.111111111111],['en',14199.2,1440.833333333333]]) {
  test(name+' the letter is readable during its dwell and the next shot keeps its time',()=>{
    const source=[
      {y:0,holdMs:2000,travelMs:1903.33333333333},
      {y:580,holdMs,travelMs,action:'sealed-letter'},
      {y:854,holdMs:5400,travelMs:1100,action:'paper-letter'},
      {y:1340,holdMs:3400,travelMs:0,action:'postal-run'}
    ].map(Object.freeze);
    const adjusted=timeLetter(Object.freeze(source));
    const old=createReadingCut(source),cut=createReadingCut(adjusted);
    assert.equal(adjusted[1].holdMs,950);
    assert.equal(adjusted[1].travelMs,4650);
    assert.ok(adjusted[2].holdMs>15000);
    assert.ok(Math.abs(cut.durationMs-old.durationMs)<1e-6);
    assert.ok(Math.abs(cut.timeAt(1340)-old.timeAt(1340))<1e-6);
    const arrival=cut.timeAt(580);
    assert.equal(cut.at(arrival+700).y,580);
    assert.equal(cut.at(arrival+3200).holding,false);
    assert.equal(cut.at(arrival+12000).y,854);
    assert.equal(cut.resumeAt(854,arrival+12000),arrival+12000);
    assert.equal(timeLetter(adjusted),adjusted);
  });
}
test('leave reduced motion, other trips and intervening stops untouched',()=>{
  const first={action:'sealed-letter',holdMs:14000,travelMs:1350};
  const last={action:'paper-letter',holdMs:5400,travelMs:900};
  for(const stops of [[],[first],[{...first,action:''},last],[first,{...last,action:'journal'},last],[{...first,travelMs:0},last]]){
    assert.equal(timeLetter(stops),stops);
  }
});
