import {optionalCaptions} from './optional-captions.mjs';
// The web cut is continuous. Only the film carries the 1.6 s series ident.
import {readFileSync,writeFileSync,existsSync,openSync,writeSync,closeSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,basename} from 'node:path';
import {editionFrames} from '../src/lib/edition-audit.mjs';
import {spliceFrames} from '../src/lib/film-splice.mjs';
import {scoreSampler} from './score-sampler.mjs';
import {chapterSheet} from '../src/lib/film-sheet.mjs';
import {asVtt} from '../src/lib/caption-press.mjs';

const ident='../story-intro/motion/finisveld-story-1.6s.mp4';
const ff=(...args)=>execFileSync('ffmpeg',['-loglevel','error','-y',...args],{windowsHide:true,maxBuffer:64*1024*1024});
const pcm=file=>{
  const b=ff('-i',file,'-vn','-ar','48000','-ac','2','-f','f32le','pipe:1');
  return new Float32Array(b.buffer,b.byteOffset,b.length/4);
};
const sting=pcm(ident);
function mix(path,duration,insert,epoch,marks){
 const bed=scoreSampler(marks,{short:true,durationMs:duration});
 const fd=openSync(path,'w');
 const samples=Math.round(duration*48);
 try{
  for(let block=0;block<samples;block+=48000){
   const count=Math.min(48000,samples-block);
   const data=bed(block,count);
   for(let n=0;n<count;n++){
    const art=block+n-Math.round(insert*48);
    if(art>=0&&art<76800)for(let ch=0;ch<2;ch++)data[n*2+ch]=.29*(sting[art*2+ch]??0);
   }
   if(data.some(v=>!Number.isFinite(v)||Math.abs(v)>1))throw Error('Invalid audio at sample '+block);
   writeSync(fd,Buffer.from(data.buffer));
  }
 }finally{closeSync(fd)}
}
for(const lang of ['zh','en']){
 const file='sonnet-short'+(lang==='en'?'-en':'');
 const {fps,scale=1,paths,marks,durationMs,epoch,events,titles,holds}=JSON.parse(readFileSync('.renders/'+file+'.reels.json'));
 const dir=dirname(paths[0]),out='.renders/'+file+'-film',track=dir+'/mix.f32';
 const cut=Math.floor(holds[1].end*fps/1000);
 const insert=cut*1000/fps;
 const original=Math.ceil(durationMs*fps/1000);
 const edit=spliceFrames(original,cut,48);
 const length=edit.length*1000/fps;
 const finalMarks=editionFrames({marks,durationMs},fps).map(({id,start})=>({id,ms:Math.ceil(edit.output(start)*1000/fps)}));
 const split=finalMarks.findIndex(m=>m.id==='report-title');
 finalMarks.splice(split,0,{id:'ident',ms:insert});
 titles.ident='Finisveld Story';
 const chapters=chapterSheet(finalMarks.map(m=>({...m,id:titles[m.id]||m.id})),Math.floor(length),fps);
 if(chapters.frames!==edit.length)throw Error('Frame count mismatch');
 writeFileSync(out+'.ffmetadata',chapters.metadata);
 const cues=events.map(({second,text},i)=>{
   const start=Math.ceil(epoch+1600+second*1000);
   const next=events[i+1]?.second??218;
   return {start,end:start+Math.min(6500,(next-second)*1000-150),text};
 });
 writeFileSync(out+'.vtt',asVtt(cues));
 writeFileSync(out+'.json',JSON.stringify({fps,scale,frames:edit.length,identFrame:cut,epoch:epoch+1600,marks:finalMarks},null,2));
 mix(track,length,insert,epoch+1600,finalMarks);
 if(!paths.every(existsSync)){console.log(file,'audio prepared, awaiting reels');continue}
 const filter='[0:v]split=2[a][b];[a]trim=end_frame='+cut+',setpts=PTS-STARTPTS[pre];[b]trim=start_frame='+cut+',setpts=PTS-STARTPTS[post];[1:v]fps=30,scale='+1280*scale+':'+720*scale+':out_range=tv,format=yuv420p,setsar=1,trim=end_frame=48,setpts=PTS-STARTPTS[id];[pre][id][post]concat=n=3:v=1:a=0[v]';
 ff('-i',paths[0],'-i',ident,'-filter_complex',filter,'-map','[v]','-c:v','libx264','-threads','5','-preset','veryfast','-crf','16','-r','30','-pix_fmt','yuv420p','-video_track_timescale','90000',dir+'/front.mp4');
 writeFileSync(dir+'/files.txt',['front.mp4',...paths.slice(1).map(p=>basename(p))].map(p=>"file '"+p+"'").join('\n')+'\n');
 const iso=lang==='en'?'eng':'zho';
 ff('-f','concat','-safe','1','-i',dir+'/files.txt','-f','f32le','-ar','48000','-ac','2','-i',track,
    '-f','ffmetadata','-i',out+'.ffmetadata','-i',out+'.vtt','-map','0:v:0','-map','1:a:0','-map','3:s:0',
    '-map_chapters','2','-c:v','copy','-c:a','aac','-b:a','192k','-c:s','mov_text','-disposition:s:0','0',
    '-metadata:s:s:0','language='+iso,'-metadata:s:v:0','language='+iso,'-metadata:s:s:0','handler_name='+(lang==='en'?'Nine messages':'九条留言'),
    '-metadata','title='+(lang==='en'?'Year Seventy-Seven':'第七十七年')+' · Finisveld Story','-movie_timescale','48000','-use_editlist','1','-movflags','+faststart',out+'.mp4');
 optionalCaptions(out+'.mp4');
 console.log(out+'.mp4',edit.length,'frames',chapters.chapters.length,'chapters');
}
