// Render the uninterrupted reader timeline. The reader and film already include the same mark.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync, writeFileSync, mkdirSync, renameSync} from 'node:fs';
import {scoreSampler} from './score-sampler.mjs';
import {createScoreMeter} from '../src/lib/score-meter.mjs';
import {cuesFor} from '../src/lib/score.mjs';
import {scorePath} from '../src/lib/score-path.mjs';

const cuts=['sonnet-short','sonnet-short-en','sonnet-reader','sonnet-reader-en'];
const jobs=process.argv.slice(2);
mkdirSync('.renders/score',{recursive:true});
for(const file of jobs.length?jobs:cuts){
  if(!cuts.includes(file))throw Error('Choose a reader or short edition');
  const {durationMs,marks}=JSON.parse(readFileSync('.renders/'+file+'.chapters.json'));
  const short=file.includes('short');
  const sample=scoreSampler(marks,{durationMs,short});
  const score=scorePath(marks.map(({id,ms})=>({id,y:ms})),cuesFor(short));
  const meter=createScoreMeter();
  const total=Math.ceil(durationMs*48);
  const target='.renders/score/'+file;
  const temp=target+'.'+process.pid+'.m4a';
  const enc=spawn('ffmpeg',['-nostdin','-v','error','-f','f32le','-ar','48000','-ac','2','-i','pipe:0','-c:a','aac','-b:a','192k','-movflags','+faststart','-n',temp],{windowsHide:true,stdio:['pipe','ignore','inherit']});
  const end=once(enc,'close');
  let failure;
  enc.stdin.on('error',error=>{failure=error});
  try{
    for(let i=0;i<total;i+=96000){
      const pcm=sample(i,Math.min(total-i,96000));
      meter.push(pcm);
      if(failure)throw failure;
      if(!enc.stdin.write(Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength)))await once(enc.stdin,'drain');
    }
  }finally{enc.stdin.end()}
  if((await end)[0]!==0||failure)throw failure||Error('Audio encoding failed');
  const stats=meter.finish();
  if(stats.clipped||stats.frames!==total||!stats.peak)throw Error('Invalid master '+file);
  const silences=stats.silences.map(s=>({...s,at:score.at((s.startMs+s.endMs)/2)?.id}));
  writeFileSync(target+'.json',JSON.stringify({durationMs,...stats,silences,stops:score.stops},null,2));
  renameSync(temp,target+'.m4a');
  console.log(file,Math.round(durationMs/1000)+'s',stats.peak.toFixed(4),'peak',silences.map(s=>s.at+' '+((s.endMs-s.startMs)/1000).toFixed(1)).join(', '));
}
