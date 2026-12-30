// Finish chapter one or join all nine from original silent reels. Encode AAC once.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {localFile} from './chapter-files.mjs';
import {stageReel} from './stage-reel.mjs';
import {scoreSampler} from './score-sampler.mjs';
import {muxChapter} from './chapter-mux.mjs';
import {masterTimeline} from '../src/lib/master-timeline.mjs';
import {createScoreMeter} from '../src/lib/score-meter.mjs';
import {editionFrames} from '../src/lib/edition-audit.mjs';

const root=join(import.meta.dirname,'..');
const folder=join(root,'.renders');
const read=name=>JSON.parse(readFileSync(localFile(root,'.renders/'+name)));
const [lang,mode]=process.argv.slice(2);
if(!['zh','en'].includes(lang)||!['opening','all'].includes(mode))throw Error('Use zh|en opening|all');
const {parts,proof,file}=read('preflight.json').editions[lang];
const edition=read(file+'.chapters.json');
assert.equal(parts.length,9);
const first=mode==='opening';
const selected=first?parts.slice(0,1):parts;
const frames=editionFrames(edition);
const reels=[];
let index;
for(const part of selected){
  const from=part.chapters[0].id,to=part.chapters.at(-1).id;
  assert.equal(part.file,'cut-'+lang+'-'+from+'-'+to+'.mp4');
  const data=read(part.file.replace(/\.mp4$/,'.json'));
  assert.equal(data.lang,lang);
  assert.equal(data.from,from);
  assert.equal(data.to,to);
  assert.equal(data.fps,30);
  // A retime inside another reel does not invalidate this chapter's pixels.
  // Require exact local sample boundaries and an unchanged start and end.
  assert.deepEqual(data.marks.map(m=>m.id),edition.marks.map(m=>m.id));
  const recorded=editionFrames(data);
  assert.deepEqual(recorded.filter(s=>s.start>=data.startFrame&&s.start<data.endFrame),
    frames.filter(s=>s.start>=data.startFrame&&s.start<data.endFrame));
  assert.equal(recorded.at(-1).end,edition.frames);
  assert.equal(data.startFrame,frames.find(s=>s.id===from).start);
  assert.equal(data.endFrame,frames.find(s=>s.id===to).end);
  assert.equal(data.endFrame-data.startFrame,part.frames);
  index??=data;
  assert.ok(Math.abs(data.epoch-index.epoch)<.001,'Journal clock changed');
  assert.deepEqual(data.events,index.events);
  assert.deepEqual(data.titles,index.titles);
  let cache;
  for(const [i,path] of data.paths.entries()){
    const match=/^\.renders\/(chapter-[a-f0-9]{64})\/(\d{7})-[a-f0-9]{32}\.mp4$/.exec(path.replaceAll('\\','/'));
    assert.ok(match,'Unexpected recorder path');
    cache??=match[1];
    assert.equal(match[1],cache);
    assert.equal(Number(match[2]),i);
    reels.push(path.replaceAll('\\','/'));
  }
}
const {at,count,sheet,captions,frames:total,chapters,samples}=masterTimeline(selected,index,proof);
const ident=join(root,'../story-intro/motion/finisveld-story-1.6s.mp4');
const run=args=>execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-n',...args],{windowsHide:true,maxBuffer:4000000});
const sting=run(['-i',ident,'-vn','-ar','48000','-ac','2','-f','f32le','pipe:1']);
assert.ok(sting.length>=count*1600*8);
const logo=new Float32Array(sting.buffer,sting.byteOffset,sting.length/4);
const meter=createScoreMeter();
function* track(){
  const length=(total-count)*1600;
  const score=scoreSampler(edition.marks,{durationMs:length/48});
  const cut=at*1600;
  for(let i=0;i<length;){
    if(i===cut){
      const insert=logo.slice(0,count*3200);
      for(let k=0;k<insert.length;k++)insert[k]*=.29;
      meter.push(insert);
      yield Buffer.from(insert.buffer);
    }
    const n=Math.min(48000,(i<cut?cut:length)-i);
    const pcm=score(i,n);
    for(let k=0;k<n;k++){
      const gain=Math.min(1,Math.abs(i+k-cut)/4800);
      pcm[2*k]*=gain;pcm[2*k+1]*=gain;
    }
    meter.push(pcm);
    yield Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength);
    i+=n;
  }
}
const stem=first?parts[0].file.slice(0,-4):file+'-film';
const work=mkdtempSync(join(folder,'master-'));
try{
  stageReel(work,reels[0],'source');
  const input=join(work,'reel-source.mp4');
  const filter='[0:v]split=2[a][b];[a]trim=end_frame='+at+',setpts=PTS-STARTPTS[pre];[b]trim=start_frame='+at+',setpts=PTS-STARTPTS[post];[1:v]fps=30,scale=1920:1080:out_range=tv,format=yuv420p,setsar=1,trim=end_frame=48,setpts=PTS-STARTPTS[id];[pre][id][post]concat=n=3:v=1:a=0[v]';
  run(['-i',input,'-i',ident,'-filter_complex',filter,'-map','[v]','-an','-c:v','libx264','-crf','16','-threads','4','-preset','veryfast','-r','30','-pix_fmt','yuv420p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-video_track_timescale','90000',join(work,'reel-0.mp4')]);
  for(let i=1;i<reels.length;i++)stageReel(work,reels[i],i);
  const {movie}=await muxChapter(work,{request:{iso:lang==='en'?'eng':'zho',lang},reelCount:reels.length,sheet,captions,pcm:track()});
  const mix=meter.finish();
  assert.equal(mix.frames,total*1600);
  assert.equal(mix.clipped,0);
  writeFileSync(join(folder,stem+'.vtt'),captions);
  writeFileSync(join(folder,stem+'.master.json'),JSON.stringify({fps:30,frames:total,identFrame:at,chapters,samples,mix},null,2));
  renameSync(movie,join(folder,stem+'.mp4'));
  console.log(stem,total,'frames',chapters.length,'sections',mix.peak.toFixed(3),'peak');
}finally{rmSync(work,{recursive:true,force:true,maxRetries:3})}
