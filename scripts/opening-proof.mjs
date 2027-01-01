// node scripts/opening-proof.mjs .web-film/editions .checks/openings zh [--seconds=22] [--workers=2]
// End at the first frame of the investigation (exclusive), or a reader time in seconds.
// This uses the reader's actual studio frames without touching the production queue.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {picture} from '../src/lib/film-format.mjs';
import {frameAt} from '@finisveld/web-film';
import {capture as renderPicture,prepared} from './film-picture.mjs';
import {editionFrames} from '../src/lib/edition-audit.mjs';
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
const fps=30;
const controller=new AbortController();
const job={signal:controller.signal,stop:error=>controller.abort(error)};
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>job.stop(Error('Proof interrupted')));

function plan(timing) {
  const end=seconds===null?timing.marks.find(m=>m.id==='after-the-fact')?.ms:seconds*1000;
  if (!(end>timing.marks.find(m=>m.id==='textbook')?.ms && end<=timing.durationMs)) {
    throw Error('End the proof after the title and inside the reader schedule');
  }
  const frames=frameAt(end,fps);
  const chapters=editionFrames(timing).filter(c=>c.start<frames)
    .map(c=>({...c,end:Math.min(c.end,frames),title:timing.titles[c.id]}));
  const edit=masterTimeline([{file:'opening.mp4',frames,chapters}],timing,[]);
  return {edit,end};
}

async function capture(work) {
  const variant=lang+'-full';
  const folder=resolve(source);
  const {timing,key}=prepared(variant,folder);
  const {edit,end}=plan(timing);
  const result=await renderPicture({variant,folder,workers,to:edit.frames,signal:job.signal,output:join(work,'reel-0.mp4')});
  assert.equal(prepared(variant,folder).key,key,'Reader changed while recording');
  return {edit,timing,end,poses:result.outputFrames-result.repeatedFrames,reelCount:1};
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
