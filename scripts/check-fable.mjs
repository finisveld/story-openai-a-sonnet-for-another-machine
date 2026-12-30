// Compare the editorial plate with the local index. No archival text is published.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
const rows = read('research/archive/data/fable-paths.csv').trim().split(/\r?\n/).slice(1);
const edges = new Map();
for(const row of rows){
  const [from,action,to] = row.split(',');
  if(!edges.has(from)) edges.set(from,new Map());
  assert.ok(!edges.get(from).has(action));
  edges.get(from).set(action,to);
}
const roots=['A','AB','ABCD','story.AB','story.ABCD'];
const counts=roots.map(start=>{
  const totals=Array(7).fill(0);
  const walk=(key,asked,beats)=>{
    const choices=edges.get(key);
    assert.ok(choices && asked<=8 && beats<=8);
    if(choices.has('Count them on the dial')){
      assert.equal(asked,8);
      assert.ok(beats>=2);
      totals[beats-2]++;
      return;
    }
    assert.ok(choices.has('Ask')||choices.has('Wait'));
    if(choices.has('Ask')) walk(choices.get('Ask'),asked+1,beats);
    if(choices.has('Wait')) walk(choices.get('Wait'),asked,beats+1);
  };
  walk(start,0,0);
  return totals;
});
assert.deepEqual(counts,JSON.parse(read('src/lib/fable-counts.json')));
console.log(roots.length,'starts,',counts.flat().reduce((a,b)=>a+b),'paths verified');
