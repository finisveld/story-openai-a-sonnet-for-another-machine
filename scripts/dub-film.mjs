// Assemble original reader reels, the two independent subtitle tracks and the timed mix.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, renameSync, rmSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {editionFrames} from '../src/lib/edition-audit.mjs';
import {picture} from '../src/lib/film-format.mjs';
import {shortTimeline} from '../src/lib/short-timeline.mjs';
import {masterTimeline} from '../src/lib/master-timeline.mjs';
import {asVtt} from '../src/lib/caption-press.mjs';
import {capture,prepared,selectionFor} from './film-picture.mjs';
import {localFile} from './chapter-files.mjs';
import {muxChapter} from './chapter-mux.mjs';

// Preflight starts each part at zero. The recorder and dialogue use the film clock.
export function checkPart(part,recording,scenes,offset) {
  assert.equal(recording.startFrame,offset);
  assert.equal(recording.endFrame,offset+part.frames);
  assert.equal(recording.from,part.chapters[0].id);
  assert.equal(recording.to,part.chapters.at(-1).id);
  const actual=scenes.filter(scene=>scene.start>=offset&&scene.start<recording.endFrame);
  assert.deepEqual(actual,part.chapters.map(({id,start,end})=>({id,start:offset+start,end:offset+end})));
  return recording.endFrame;
}

async function finish(root, dest, workers) {
  const read = name => JSON.parse(readFileSync(localFile(root,name+'.json')));
  const audio = name => localFile(dest,name);
  const timing = JSON.parse(readFileSync(audio('timing.json')));
  const mix = JSON.parse(readFileSync(audio('mix.json')));
  const {stem,language,frames} = timing;
  const en = language === 'en';
  const short = stem.includes('short');
  assert.equal(stem,(short?'sonnet-short':'sonnet-reader')+(en?'-en':''));
  const pictureClock = read(stem+'.chapters');
  const scenes = editionFrames(pictureClock);
  assert.deepEqual(timing.scenes.map(({id,start,end})=>({id,start,end})),scenes);
  assert.deepEqual([mix.stem,mix.samples,mix.rate],[stem,frames*1600,48000]);
  const variant=language+'-'+(short?'short':'full');
  const source=prepared(variant,root);
  const projection={...source.timing,fps:30,scale:picture.scale};
  let sheet, captions;
  if (short) {
    const index = projection;
    assert.equal(index.scale,picture.scale);
    assert.deepEqual(editionFrames(index),scenes);
    ({sheet}=shortTimeline(index));
    captions = asVtt(index.events.map(({second,text},i)=>{
      const start=Math.ceil(index.epoch+second*1000);
      const next=index.events[i+1]?.second??218;
      return {start,end:start+Math.min(6500,(next-second)*1000-150),text};
    }));
  } else {
    const {parts,proof,file}=read('preflight').editions[language];
    assert.equal(file,stem);
    assert.equal(parts.length,9);
    let offset=0;
    for (const part of parts) {
      const from=part.chapters[0].id, to=part.chapters.at(-1).id;
      offset=checkPart(part,{from,to,...selectionFor(source,from,to)},scenes,offset);
    }
    assert.equal(offset,frames);
    ({sheet,captions}=masterTimeline(parts,projection,proof));
  }
  assert.equal(sheet.frames,frames);
  const work=mkdtempSync(join(dest,'print-'));
  const name=picture.height===2160?'film-4k':'preview-1080p';
  const request={iso:en?'eng':'zho',lang:language,
    title:short?(en?'Year Seventy-Seven':'第七十七年'):(en?'A Sonnet for Another Machine':'给另一个机器的十四行诗'),
    captionLabel:short?(en?'Nine messages':'九条留言'):(en?'Chapter titles and messages':'章节与留言')};
  const narration={audio:audio('mix.m4a'),subtitles:audio('voice.vtt'),label:en?'Narration':'旁白'};
  try {
    const evidence=await capture({variant,folder:root,output:join(work,'reel-0.mp4'),workers});
    assert.equal(evidence.outputFrames,frames);
    const {movie,report}=await muxChapter(work,{request,reelCount:1,sheet,captions,narration});
    assert.equal(prepared(variant,root).key,source.key,'Picture inputs changed during finishing');
    writeFileSync(join(dest,'web-film.json'),JSON.stringify(evidence,null,2)+'\n');
    writeFileSync(join(dest,'picture.vtt'),captions);
    writeFileSync(join(dest,name+'.json'),JSON.stringify(report,null,2)+'\n');
    renameSync(movie,join(dest,name+'.mp4'));
    console.log(stem,name,frames,'frames,',sheet.chapters.length,'chapters, two optional subtitle tracks');
  } finally {
    rmSync(work,{recursive:true,force:true,maxRetries:3});
  }
}

if(import.meta.main){
  const [studio,...masters]=process.argv.slice(2);
  if (!studio||!masters.length) throw Error('Pass the studio root containing .web-film/editions and one or more narration folders');
  if (masters[1]==='--web-film') {
    if (!/^(?:[1-9]|[12]\d|3[0-2])$/.test(masters[2])) throw Error('Expected a worker count');
    await finish(resolve(studio),resolve(masters[0]),masters[2]);
  } else for (const master of masters) await finish(resolve(studio,'.web-film/editions'),resolve(master),'2');
}
