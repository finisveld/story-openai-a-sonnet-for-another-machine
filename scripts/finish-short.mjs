// Finish both short films directly from the reader schedules.
import {readFileSync, writeFileSync, mkdtempSync, renameSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {shortTimeline} from '../src/lib/short-timeline.mjs';
import {createScoreMeter} from '../src/lib/score-meter.mjs';
import {asVtt} from '../src/lib/caption-press.mjs';
import {localFile} from './chapter-files.mjs';
import {muxChapter} from './chapter-mux.mjs';
import {scoreSampler} from './score-sampler.mjs';
import {scoreBlocks,stageCapture} from './series-opening.mjs';
import {verifyPicture} from './film-picture.mjs';
import {picture} from '../src/lib/film-format.mjs';

const root=join(import.meta.dirname,'..');
const folder=join(root,'.renders');
for (const lang of ['zh','en']) {
  const en=lang==='en';
  const file=en?'sonnet-short-en':'sonnet-short';
  const index=JSON.parse(readFileSync(localFile(root,'.renders/'+file+'.reels.json')));
  const paths=verifyPicture(index,lang+'-short');
  const {fps,scale,marks,epoch,events}=index;
  assert.equal(scale,picture.scale,'Record the short at the requested resolution first');
  const {cut,frames,finalMarks,sheet}=shortTimeline(index);
  const cues=events.map(({second,text},i)=>{
    const start=Math.ceil(epoch+second*1000);
    const next=events[i+1]?.second??218;
    return {start,end:start+Math.min(6500,(next-second)*1000-150),text};
  });
  const captions=asVtt(cues);
  const request={
    iso:en?'eng':'zho',lang,captionLabel:en?'Nine messages':'九条留言',
    title:(en?'Year Seventy-Seven':'第七十七年')+' · Finisveld Story',
  };
  const out=join(folder,file+'-film');
  const work=mkdtempSync(join(folder,'short-'));
  try {
    stageCapture(work,paths);
    const meter=createScoreMeter();
    const score=scoreSampler(marks,{short:true,durationMs:frames*1000/fps});
    const pcm=scoreBlocks({frames,score,meter});
    const {movie,subtitle}=await muxChapter(work,{request,reelCount:paths.length,sheet,captions,pcm});
    const mix=meter.finish();
    assert.equal(mix.frames,frames*1600);
    assert.equal(mix.clipped,0);
    verifyPicture(index,lang+'-short');
    const manifest={fps,scale,frames,identFrame:cut,epoch,marks:finalMarks,mix,webFilm:index.webFilm};
    writeFileSync(out+'.ffmetadata',sheet.metadata);
    writeFileSync(out+'.json',JSON.stringify(manifest,null,2));
    renameSync(subtitle,out+'.vtt');
    renameSync(movie,out+'.mp4');
    console.log(out+'.mp4',frames,'frames',sheet.chapters.length,'chapters');
  } finally {
    rmSync(work,{recursive:true,force:true,maxRetries:3});
  }
}
