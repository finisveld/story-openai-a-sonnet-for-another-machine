import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {createScoreBed} from '../src/lib/score-bed.mjs';
import {scorePath} from '../src/lib/score-path.mjs';
import {cuesFor,crossfadeMs} from '../src/lib/score.mjs';
import {localFile} from './chapter-files.mjs';
const library = new Map();
function read(key){
  if(!library.has(key)){
    const path=key==='reading'?'public/press/reading.mp3':'public/openai-a-sonnet-for-another-machine/score/'+key+'.mp3';
    const data=execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-protocol_whitelist','file','-f','mp3','-i',localFile(join(import.meta.dirname,'..'),path),'-map','0:a:0','-ar','48000','-ac','2','-f','f32le','pipe:1'],{windowsHide:true,maxBuffer:96*1024*1024});
    if(!data.length||data.length%8)throw Error('Bad audio: '+key);
    library.set(key,new Float32Array(data.buffer,data.byteOffset,data.length/4));
  }
  return library.get(key);
}
export function scoreSampler(marks,{durationMs,short=false,levelAt}){
  const cues=scorePath(marks.map(({id,ms})=>({id,y:ms})),cuesFor(short)).stops;
  const tracks=Object.fromEntries([...new Set(cues.map(c=>c.key).filter(Boolean))].map(k=>[k,read(k)]));
  const bed=createScoreBed({tracks,cues,fadeMs:crossfadeMs});
  return (start,count)=>{
    const data=bed(start,count);
    for(let i=0;i<count;i++){
      const ms=(start+i)/48;
      const scale=(levelAt?levelAt(ms):1)*Math.min(1,Math.max(0,(durationMs-ms)/3000));
      data[2*i]*=scale;
      data[2*i+1]*=scale;
    }
    return data;
  }
}
