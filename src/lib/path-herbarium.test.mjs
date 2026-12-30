import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { herbariumPlates, engravedBoughs } from './path-herbarium.mjs';

const counts = JSON.parse(readFileSync(new URL('./fable-counts.json', import.meta.url)));

test('one leaf per unique choice sequence, grouped by number of beats', () => {
  const plates=herbariumPlates(counts);
  assert.deepEqual(plates.map(p=>p.total),[1,8,8,34,108]);
  assert.equal(plates.reduce((acc,p)=>acc+p.total,0),159);
  assert.equal(engravedBoughs().length,7);
  for (const [i,plate] of plates.entries()){
    assert.deepEqual(plate.sprays.map(marks=>marks.filter(m=>!m.twig).length),counts[i]);
    assert.equal(counts[i][plate.primary],Math.max(...counts[i]));
    assert.doesNotMatch(JSON.stringify(plate),/NaN|Infinity/);
  }
});

test('no missing plates, missing beats or partial leaves', () => {
  for(const value of [-1,NaN,0.25,'3']){
    const copy=structuredClone(counts);
    copy[1][2]=value;
    assert.throws(()=>herbariumPlates(copy),TypeError);
  }
  assert.throws(()=>herbariumPlates(counts.slice(1)),TypeError);
  assert.throws(()=>herbariumPlates(counts.map(row=>row.slice(1))),TypeError);
});
