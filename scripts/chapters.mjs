import {chromium} from 'playwright-core';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {editionFrames} from '../src/lib/edition-audit.mjs';
import {chapterSheet} from '../src/lib/film-sheet.mjs';
const copies=process.argv[2]||'.renders';
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try {
 for(const file of ['sonnet-reader','sonnet-reader-en','sonnet-short','sonnet-short-en']){
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.on('pageerror',e=>console.error(e.message));
  const path=resolve(copies,file);
  await page.goto(pathToFileURL(path+'.html').href+'?studio');
  await page.waitForFunction(()=>!!window.sonnetDirectorFrame,null,{timeout:5000});
  const durationMs=await page.evaluate(()=>window.sonnetDirectorFrame(0));
  const marks=await page.evaluate(()=>window.sonnetChapters());
  const timeline=editionFrames({marks,durationMs});
  // chapterSheet takes whole milliseconds inside the chosen frame.
  const cut=chapterSheet(timeline.map(({id,start})=>({id,ms:Math.ceil(start*1000/30)})),Math.floor(timeline.at(-1).end*1000/30),30);
  if(cut.frames!==timeline.at(-1).end)throw Error('Frame grid mismatch');
  writeFileSync(path+'.ffmetadata',cut.metadata);
  writeFileSync(path+'.chapters.json',JSON.stringify({durationMs,marks,frames:cut.frames},null,2));
  console.log(file,cut.chapters.length,'sections',Math.round(durationMs/1000),'seconds');
  await page.close();
 }
}finally{await browser.close()}
