import test from 'node:test';
import assert from 'node:assert/strict';
import {seekForCapture} from '../scripts/chapter-media.mjs';

const good={camera:'set',controls:'set'};
const stale={camera:'old',controls:'set'};
function visit(first,last=first) {
  const calls=[];
  return {calls,async seek(n,checked=false){calls.push([n,checked]);return calls.length===1?first:last}};
}

test('an isolated stale pose must converge via the reference approach before capture',async()=>{
  const page=visit(stale,good);
  await seekForCapture(page,93526,good);
  assert.deepEqual(page.calls,[[93526,true],[93525,false],[93526,true]]);
  const bad=visit(stale);
  await assert.rejects(seekForCapture(bad,93526,good),/Camera mismatch at frame 93526/);
  assert.equal(bad.calls.length,3);
});

test('no retry for frame zero, changed controls, matches, or normal motion',async()=>{
  const zero=visit(stale,good);
  await assert.rejects(seekForCapture(zero,0,good),/Camera mismatch/);
  assert.deepEqual(zero.calls,[[0,true]]);
  const changed=visit({...good,controls:'new'},good);
  await assert.rejects(seekForCapture(changed,2,good),/Form mismatch/);
  assert.equal(changed.calls.length,1);
  const page=visit(good);
  await seekForCapture(page,8,good);
  await seekForCapture(page,9);
  assert.deepEqual(page.calls,[[8,true],[9,false]]);
});
