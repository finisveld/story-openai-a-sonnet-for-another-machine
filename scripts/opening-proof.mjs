// node scripts/opening-proof.mjs .checks/camera-preview .checks/openings zh [--seconds=22] [--workers=2]
// End at the first frame of the investigation (exclusive), or a reader time in seconds.
// This uses the reader's actual studio frames without touching the production queue.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {chapterFrames} from '../src/lib/press-cues.mjs';
import {editionFrames} from '../src/lib/edition-audit.mjs';
import {reelQueue} from '../src/lib/reel-queue.mjs';
import {masterTimeline} from '../src/lib/master-timeline.mjs';
import {createScoreMeter} from '../src/lib/score-meter.mjs';
import {scoreBlocks} from './series-opening.mjs';
import {muxChapter} from './chapter-mux.mjs';
import {scoreSampler} from './score-sampler.mjs';

const {positionals,values}=parseArgs({allowPositionals:true,options:{
  seconds:{type:'string'},workers:{type:'string',default:'2'}
}});
const [source,output,lang]=positionals;
const seconds=values.seconds===undefined?null:Number(values.seconds);
const workers=Number(values.workers);
if (positionals.length!==3 || !['zh','en'].includes(lang) || ![1,2,3].includes(workers) ||
    seconds!==null && !(Number.isFinite(seconds)&&seconds>0)) {
  throw Error('Usage: node scripts/opening-proof.mjs <reader-folder> <proof-folder> zh|en [--seconds=22] [--workers=1..3]');
}

const out=resolve(output);
for (let dir=out;dir!==dirname(dir);dir=dirname(dir)) {
  const entry=lstatSync(dir,{throwIfNoEntry:false});
  if (/[\\/]\.renders$/i.test(dir) || entry?.isSymbolicLink()) throw Error('Use a separate local proof folder');
}
const file=lang==='en'?'sonnet-reader-en.html':'sonnet-reader.html';
const html=readFileSync(resolve(source,file));
const sha256=createHash('sha256').update(html).digest('hex');
import {picture} from '../src/lib/film-format.mjs';
const {checkpoints,fps,reelCapacity}=await import('../src/lib/chapter-record.mjs');
const {checkState,openStudio}=await import('./chapter-studio.mjs');
const {encode}=await import('./chapter-media.mjs');

const controller=new AbortController();
const job={signal:controller.signal,stop:error=>controller.abort(error)};
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>job.stop(Error('Proof interrupted')));

function plan(timing) {
  const end=seconds===null?timing.marks.find(m=>m.id==='after-the-fact')?.ms:seconds*1000;
  if (!(end>timing.marks.find(m=>m.id==='textbook')?.ms && end<=timing.durationMs)) {
    throw Error('End the proof after the title and inside the reader schedule');
  }
  const size=reelCapacity(Math.ceil(end*fps/1000));
  const chunks=chapterFrames(timing.durationMs,fps,timing.holds,size,0,end);
  const frames=chunks.at(-1).end;
  const chapters=editionFrames(timing).filter(c=>c.start<frames)
    .map(c=>({...c,end:Math.min(c.end,frames),title:timing.titles[c.id]}));
  const edit=masterTimeline([{file:'opening.mp4',frames,chapters}],timing,[]);
  return {chunks,edit,transitions:chapters.map(c=>c.start),end};
}

async function capture(work) {
  const studio=await openStudio(file,html,job.signal,job.stop);
  try {
    const setup=await studio.visit('reference');
    const {timing}=setup;
    const {chunks,edit,transitions,end}=plan(timing);
    const poses=chunks.reduce((n,c)=>n+c.runs.length,0);
    console.log(file,poses,'poses,',edit.frames,'output frames, ident at',edit.at);
    const targets=new Map();
    for (const chunk of chunks) for (const {frame,pose} of checkpoints(chunk,transitions)) {
      if (frame) await setup.seek(frame-1);
      const state=await setup.seek(frame,true);
      if (targets.has(pose)) checkState(targets.get(pose),state,frame);
      else targets.set(pose,state);
    }
    async function worker(queue,id) {
      const page=id===0?setup:await studio.visit('worker '+id);
      assert.deepEqual(page.timing,timing,'Reader timing differs across workers');
      for (const i of queue) {
        const path=join(work,'reel-'+i+'.mp4');
        await encode(path,chunks[i],page,targets,job);
        console.log(file,'reel',i+1,'of',chunks.length,'ready');
      }
      await page.close();
    }
    await Promise.all(reelQueue(chunks,workers).map((q,id)=>worker(q,id).catch(job.stop)));
    job.signal.throwIfAborted();
    return {edit,timing,end,poses,reelCount:chunks.length};
  } finally {
    await studio.close();
  }
}

mkdirSync(out,{recursive:true});
const work=mkdtempSync(join(out,'.proof-'));
try {
  const {edit,timing,end,poses,reelCount}=await capture(work);
  const {at,frames,sheet,captions,chapters}=edit;
  const meter=createScoreMeter();
  const score=scoreSampler(timing.marks.filter(m=>m.ms<end),{durationMs:frames*1000/fps});
  const pcm=scoreBlocks({frames,score,meter});
  const request={lang,iso:lang==='en'?'eng':'zho'};
  const {movie,subtitle,report}=await muxChapter(work,{request,sheet,captions,pcm,reelCount});
  const video=report.streams.find(s=>s.codec_type==='video');
  assert.deepEqual([video.width,video.height],[picture.width,picture.height]);
  const mix=meter.finish();
  assert.equal(mix.frames,frames*1600);
  assert.equal(mix.clipped,0);
  const metadata=join(work,'proof.json');
  writeFileSync(metadata,JSON.stringify({file,sha256,endMs:end,poses,fps,frames,identFrame:at,chapters,mix},null,2));
  const stem=join(out,'sonnet-opening-'+lang);
  renameSync(metadata,stem+'.json');
  renameSync(subtitle,stem+'.vtt');
  renameSync(movie,stem+'.mp4');
  console.log(stem+'.mp4', (frames/fps).toFixed(3)+' s');
} finally {
  rmSync(work,{recursive:true,force:true,maxRetries:3});
}
