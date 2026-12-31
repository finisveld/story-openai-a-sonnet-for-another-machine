// AB checks compare local lossless sampler output with the decoded publication cut.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {scoreSampler} from './score-sampler.mjs';
import {diagnoseAudio} from '../src/lib/score-check.mjs';
import {inspectLoop,edgeSilence} from '../src/lib/cue-envelope.mjs';
import {scoreCues} from '../src/lib/score.mjs';
const decode=args=>{
  const b=execFileSync('ffmpeg',['-nostdin','-v','error','-xerror',...args,'-vn','-ar','48000','-ac','2','-f','f32le','pipe:1'],{windowsHide:true,maxBuffer:64000000});
  return new Float32Array(b.buffer,b.byteOffset,b.length/4);
};
const loops={},reviews={};
for(const key of new Set(scoreCues.map(c=>c.key).filter(Boolean))){
  const file=key==='reading'?'public/press/reading.mp3':'public/openai-a-sonnet-for-another-machine/score/'+key+'.mp3';
  const pcm=decode(['-i',file]);
  const loop=inspectLoop(pcm,48000);
  const silence=edgeSilence(pcm,48000);
  assert.ok(!silence.allSilent&&loop.jump<.001,'Bad loop: '+key);
  loops[key]={jump:loop.jump,headMs:silence.headMs,tailMs:silence.tailMs};
}
for(const edition of ['sonnet-short','sonnet-short-en','sonnet-reader','sonnet-reader-en']){
  const short=edition.includes('short');
  const base='.renders/score/'+edition;
  const read=path=>JSON.parse(readFileSync(path+'.json'));
  const {marks,durationMs}=read('.renders/'+edition+'.chapters');
  const stats=read(base);
  assert.equal(stats.clipped,0);
  assert.equal(stats.frames,Math.ceil(durationMs*48));
  const checks=[];
  const check=(file,startSec,sample)=>{
    const start=Math.floor(startSec);
    const source=sample(start*48000,480000);
    // Decode through the preceding AAC packet before trimming to the sample.
    const target=decode(['-ss',String(start-2),'-i',file,'-ss','2','-t','10']);
    const {result,timing,warnings}=diagnoseAudio(source,target);
    assert.ok(result&&result.similarity>.985&&Math.abs(result.lag)<800&&!result.swapped&&Math.abs(result.gainDb)<.6,
      file+' @ '+start+' '+JSON.stringify(result));
    checks.push({start,file,...result,videoFrameConfidence:timing.confident,warnings});
  };
  const music=scoreSampler(marks,{short,durationMs});
  for(const id of short?['textbook','heard','lake-year']:['textbook','pear-blossom','schoolhouse','moon-shadow','echo-on-the-lake','another-reader']){
    check(base+'.m4a',marks.find(m=>m.id===id).ms/1000+1,music);
  }
  if(short){
    const film='.renders/'+edition+'-film';
    const {marks:filmMarks,frames}=read(film);
    const sample=scoreSampler(marks,{short:true,durationMs:frames*1000/30});
    for(const id of ['textbook','heard','lake-year'])check(film+'.mp4',filmMarks.find(m=>m.id===id).ms/1000+2,sample);
  }
  reviews[edition]=checks;
  console.log(edition,checks.length,'checks',Math.min(...checks.map(c=>c.similarity)).toFixed(5),'minimum similarity',Math.max(...checks.map(c=>Math.abs(c.lag))),'max offset (samples)',checks.filter(c=>!c.videoFrameConfidence).length,'ambiguous');
}
writeFileSync('.renders/score/audit.json',JSON.stringify({loops,reviews},null,2));
