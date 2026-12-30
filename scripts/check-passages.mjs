// Audit the master score through the last page of one chapter and the first of the next.
// Reader frames exclude the 48-frame series ident, which lands before every passage.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {scoreSampler} from './score-sampler.mjs';
import {diagnoseAudio} from '../src/lib/score-check.mjs';
import {passageSound} from '../src/lib/passage-sound.mjs';
import {scorePath} from '../src/lib/score-path.mjs';
import {scoreCues} from '../src/lib/score.mjs';

const input=process.argv[2]||'.renders';
const mode=process.argv[3]||'score';
assert.ok(['score','film'].includes(mode));
const rate=48000;
const json=path=>JSON.parse(readFileSync(path+'.json'));
const out='.checks/passages/';
const issues=[];
for(const name of ['sonnet-reader','sonnet-reader-en']){
  const {rows,hash}=json(out+name+'-1280');
  assert.equal(hash,createHash('sha256').update(readFileSync(input+'/'+name+'.html')).digest('hex'));
  const {marks,durationMs}=json('.renders/'+name+'.chapters');
  const file=mode==='film'?'.renders/'+name+'-film.mp4':'.renders/score/'+name+'.m4a';
  const sample=scoreSampler(marks,{durationMs});
  const path=scorePath(marks.map(({id,ms})=>({id,y:ms})),scoreCues);
  const report=[];
  for(const {id,start,end} of rows){
    const next=marks.find(mark=>mark.id===id).ms;
    const first=start*1600, last=end*1600, seam=Math.round(next*48);
    assert.ok(first<last&&last<=seam);
    // Use presentation timestamps after the coarse seek. AAC packets can\n    // start either side of that second, so start_sample would drift. Keep two
    // seconds either side of the passage, and the entire change of cue.
    const offset=mode==='film'?48*1600:0;
    const origin=Math.floor(first/rate)-4;
    const skip=first+offset-origin*rate-2*rate;
    const count=seam+6*rate-(first-2*rate);
    const data=execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-protocol_whitelist','file',
      '-ss',String(origin),'-i',file,'-map','0:a:0','-vn','-ss',String(skip/rate),'-t',String(count/rate),
      '-ar',String(rate),'-ac','2','-f','f32le','pipe:1'],{windowsHide:true,maxBuffer:64*1024*1024});
    assert.equal(data.length,count*8);
    const pcm=new Float32Array(data.buffer,data.byteOffset,data.length/4);
    const split=seam-first+2*rate;
    const span=passageSound(pcm,rate,2*rate,last-first+2*rate);
    const join=passageSound(pcm,rate,split,split+4*rate);
    const anchor=seam-2*rate;
    const {result,timing,warnings}=diagnoseAudio(sample(anchor,8*rate),pcm.subarray((split-2*rate)*2));
    const from=path.at(first/48),to=path.at(seam/48);
    if(!result||result.similarity<.985||result.swapped||Math.abs(result.lag)>=800||Math.abs(result.gainDb)>.6)
      issues.push([name,id,'audio alignment',result]);
    const clicks=[...span.joins,join.joins[0]].filter(s=>s.possibleClick);
    console.log(name,id,from.key,'>',to.key,'RMS',span.during.rms.toFixed(4),
      'lag',result?.lag,'corr',result?.similarity.toFixed(5),'listen',clicks.length);
    report.push({id,start,end,next,from,to,span,join,result,timing,warnings});
  }
  writeFileSync(out+name+'-'+mode+'.json',JSON.stringify({hash,file,report},null,2));
}
assert.deepEqual(issues,[]);
