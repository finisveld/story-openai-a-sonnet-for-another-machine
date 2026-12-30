// Inspect the actual encoded picture, stereo channels and optional subtitle track.
// Local production only. Review pages live beside their movies in .renders.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {readFileSync,writeFileSync,renameSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {localFile} from './chapter-files.mjs';
import {scanPicture,unplannedHolds} from '../src/lib/pixel-watch.mjs';
import {createStereoDecoder} from '../src/lib/stereo-print.mjs';
import {compareVtt} from '../src/lib/text-roundtrip.mjs';
import {projectionSheet} from '../src/lib/projection-sheet.mjs';
import {asVtt,chapterCues} from '../src/lib/caption-press.mjs';
import {cutTimeline} from '../src/lib/chapter-finish.mjs';
import {cutChapters,selectChapter} from '../src/lib/film-splice.mjs';

const root=join(import.meta.dirname,'..');
const input=name=>localFile(root,'.renders/'+name);
const source=name=>readFileSync(input(name),'utf8');
const json=name=>JSON.parse(source(name+'.json'));
const options={windowsHide:true,maxBuffer:144*1024*1024};
const calls=['-nostdin','-v','error','-xerror','-protocol_whitelist','file','-threads','2'];
const slug='/openai-a-sonnet-for-another-machine/';

async function stereo(file,frames) {
  const meter=createStereoDecoder(frames*1600);
  const child=spawn('ffmpeg',[...calls,'-i',file,'-map','0:a:0','-f','f32le','pipe:1'],{windowsHide:true,stdio:['ignore','pipe','inherit']});
  const done=new Promise(resolve=>{
    child.on('error',()=>resolve(-1));
    child.on('close',resolve);
  });
  try {
    for await(const chunk of child.stdout)meter.push(chunk);
    assert.equal(await done,0,'AAC decode failed');
    return meter.finish();
  }finally{
    if(child.exitCode===null)child.kill();
    await done;
  }
}

function structure(stem,movie){
  const short=/^sonnet-short(-en)?-film$/.test(stem);
  const full=/^sonnet-reader(-en)?-film$/.test(stem);
  const english=stem.startsWith('cut-en-')||stem.endsWith('-en-film');
  const edition=short?'sonnet-short':'sonnet-reader';
  const reader=edition+(english?'-en':'');
  const route=slug+(english?'en/':'')+(short?'short/':'');
  const listed=movie.chapters;
  const master=short||full||stem.endsWith('-sonnet-reader-facing-pages');
  let ids,holds,expected,frames,identFrame,rests;

  if(master){
    const data=json(stem+(short?'':'.master'));
    ({frames,identFrame}=data);
    expected=source(stem+'.vtt');
    ids=(short?data.marks:data.chapters).map(c=>c.id);
    const cut=identFrame*1000/30;
    const original=json(short?reader+'.reels':'cut-'+(english?'en':'zh')+'-sonnet-reader-facing-pages');
    // The reading score precedes insertion of the series ident. Full-length
    // masters also have the exact pre-encode meter from the final mix.
    rests=short?json('score/'+reader).silences.map(({startMs,endMs})=>({
      startMs:startMs+(startMs>=cut?1600:0),endMs:endMs+(endMs>cut?1600:0)
    })):data.mix.silences;
    holds=original.holds.map(({start,end})=>({
      startMs:start+(start>=cut?1600:0),endMs:end+(end>cut?1600:0)
    }));
  }else{
    const data=json(stem);
    const all=cutChapters(data.marks,data.durationMs,30);
    const span=selectChapter(all,data.from,data.to);
    const edit=cutTimeline(data,all,span);
    frames=edit.frames;
    ids=edit.local.map(c=>c.id);
    expected=asVtt(chapterCues(edit.local,data.titles,4000));
    const offset=data.startFrame*1000/30;
    rests=json('score/'+reader).silences.map(s=>({startMs:s.startMs-offset,endMs:s.endMs-offset}));
    holds=data.holds.map(({start,end})=>({startMs:start-offset,endMs:end-offset}));
  }

  const durationMs=frames*1000/30;
  const trim=rows=>rows.map(h=>({startMs:Math.max(0,h.startMs),endMs:Math.min(h.endMs,durationMs)})).filter(h=>h.startMs<h.endMs);
  holds=trim(holds);
  rests=trim(rests);
  assert.equal(listed.length,ids.length);
  const chapters=listed.map(({start_time,end_time,tags},n)=>{
    const id=ids[n];
    const anchor=id==='reply-resume'?'reply':id==='ident'?'report-title':id;
    return {start:Math.round(start_time*30),end:Math.round(end_time*30),title:tags.title,id,page:route+'#'+anchor};
  });
  const excludedRanges=master?[{startMs:identFrame*1000/30,endMs:(identFrame+48)*1000/30}]:[];
  return {frames,durationMs,holds,rests,expected,chapters,excludedRanges,english};
}

function identity(file){
  const {size,mtimeNs}=statSync(file,{bigint:true});
  return {bytes:Number(size),mtimeNs:String(mtimeNs)};
}
async function inspect(stem){
  assert.match(stem,/^(?:sonnet-(?:reader|short)(?:-en)?-film|cut-(?:zh|en)-[a-z0-9-]+)$/);
  const film=stem+'.mp4';
  const file=input(film);
  const print=identity(file);
  const movie=JSON.parse(execFileSync('ffprobe',['-v','error','-protocol_whitelist','file','-show_chapters','-show_streams','-of','json',file],options));
  const {frames,durationMs,holds,rests,expected,chapters,excludedRanges,english}=structure(stem,movie);
  const stream=type=>movie.streams.find(s=>s.codec_type===type);
  const video=stream('video');
  assert.equal(video.nb_frames, String(frames));
  assert.equal(video.tags.language,english?'eng':'zho');
  assert.equal(stream('video').avg_frame_rate,'30/1');
  assert.equal(+stream('audio').sample_rate,48000);
  assert.equal(stream('audio').channels,2);
  assert.equal(stream('audio').time_base,'1/48000');
  assert.equal(stream('audio').duration_ts,frames*1600);
  assert.equal(stream('subtitle').tags.language,english?'eng':'zho');
  const decode=(...args)=>execFileSync('ffmpeg',[...calls,'-i',file,...args,'pipe:1'],options);
  const captions=compareVtt(expected,decode('-map','0:s:0','-f','webvtt').toString('utf8'),{durationMs,excludedRanges});
  const audio=await stereo(file,frames);
  const gray=decode('-map','0:v:0','-filter_threads','1','-vf',"select='not(mod(n,15))',scale=96:54:out_range=full,format=gray",'-fps_mode','passthrough','-threads','1','-f','rawvideo');
  const picture=scanPicture(gray,{durationMs});
  assert.equal(picture.frames,Math.ceil(frames/15));
  const observations=[];
  const unplannedSilence=unplannedHolds(audio.silences,rests,2000);
  for(const [kind,rows] of Object.entries({audio:unplannedSilence,hold:unplannedHolds(picture.still,holds),black:picture.black,white:picture.white,phase:audio.antiPhase,dropout:audio.dropouts})){
    for(const {startMs,endMs} of rows)observations.push({kind,startMs,endMs});
  }
  assert.deepEqual(identity(file),print,'Movie changed during inspection');
  const report=projectionSheet({title:stem,film,frames,chapters,observations,captionIssues:captions.issues});
  for(const [suffix,data] of [['json',JSON.stringify({film,print,frames,width:video.width,height:video.height,chapters,captions,audio,picture,observations},null,2)],['html',report]]){
    const path=join(root,'.renders',stem+'.review.'+suffix);
    const temp=path+'.'+process.pid+'.tmp';
    writeFileSync(temp,data,{flag:'wx'});
    renameSync(temp,path);
  }
  console.log(stem,frames,'frames,',captions.decodedCount,'cues,',captions.issues.length,'caption issues,',observations.length,'intervals to inspect');
  if(captions.issues.length){console.log(captions.issues.slice(0,5));process.exitCode=1}
}
const stems=process.argv.slice(2);
if(!stems.length)throw Error('Pass local master basenames without extensions.');
for(const stem of stems)await inspect(stem);
