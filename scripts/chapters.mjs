import {chromium} from 'playwright-core';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {editionFrames} from '../src/lib/edition-audit.mjs';
import {chapterSheet} from '../src/lib/film-sheet.mjs';
import {layout} from '../src/lib/film-format.mjs';
import {studioClock} from './studio-clock.mjs';
const copies=process.argv.slice(2).find(arg=>arg!=='--studio')||'.renders';
const capture=process.argv.includes('--studio');
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try {
 for(const file of ['sonnet-reader','sonnet-reader-en','sonnet-short','sonnet-short-en']){
  const page=await browser.newPage({viewport:layout,deviceScaleFactor:1,offline:true});
  const path=resolve(copies,file);
  const {durationMs,marks,studio}=await studioClock(page,path+'.html',capture);
  const timeline=editionFrames({marks,durationMs});
  // chapterSheet takes whole milliseconds inside the chosen frame.
  const cut=chapterSheet(timeline.map(({id,start})=>({id,ms:Math.ceil(start*1000/30)})),Math.floor(timeline.at(-1).end*1000/30),30);
  if(cut.frames!==timeline.at(-1).end)throw Error('Frame grid mismatch');
  writeFileSync(path+'.ffmetadata',cut.metadata);
  writeFileSync(path+'.chapters.json',JSON.stringify({durationMs,marks,frames:cut.frames,studio},null,2));
  console.log(file,cut.chapters.length,'sections',Math.round(durationMs/1000),'seconds');
  await page.close();
 }
}finally{await browser.close()}
