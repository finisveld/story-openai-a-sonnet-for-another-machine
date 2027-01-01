// Produce an editorial sheet from the local render and the recorder's actual sample grid.
import { chromium } from 'playwright-core';
import { rename, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { paceBreakdown } from '../src/lib/reading-pace.mjs';
import { readingSchedule } from '../src/lib/film-sheet.mjs';
import assert from 'node:assert/strict';

const escape = value => value.replace(/[\r\n]+/g,' ').replace(/[\\|`*_<>\[\]]/g, c=>'\\'+c);
const folder=resolve(process.env.SONNET_READERS||'.renders');
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const lines=['# Reading schedule','','30 fps · All end frames are exclusive. Timecodes are HH:MM:SS:FF.',''];
import { compareSheets } from '../src/lib/compare-sheets.mjs';
const sheets=[];
let order;
try {
  for (const [file,lang] of [['sonnet-reader','中文'],['sonnet-reader-en','English']]) {
    const page=await browser.newPage({viewport:{width:1280,height:720},offline:true,serviceWorkers:'block'});
    try {
      const source=pathToFileURL(resolve(folder,file+'.html'));
      source.search='studio';
      await page.route('**/*',route=>route.request().url()===source.href?route.continue():route.abort());
      await page.goto(source.href);
      await page.waitForFunction(()=>window.sonnetDirectorFrame && window.sonnetChapters,null,{timeout:8000});
      const data=await page.evaluate(async()=>{
        await document.fonts.ready;
        const duration=await window.sonnetDirectorFrame(0);
        const index=document.querySelector('#register');
        return {duration,marks:window.sonnetChapters(),language:document.documentElement.lang,
          copy:[...document.querySelectorAll('.copy > p')].map(p=>[p.closest('section[id]')?.id,p.innerText.trim()]),chapters:JSON.parse(index.dataset.chapters),
          sections:Array.from(index.querySelectorAll('nav a'),a=>[a.hash.slice(1),a.querySelector('span').textContent.trim()])};
      });
      const chapterIds=data.chapters.map(([id])=>id);
      const ids=data.sections.map(([id])=>id);
      assert.deepEqual(ids,data.marks.map(m=>m.id),'Register and recording order differ');
      if(order)assert.deepEqual([chapterIds,ids],order,'Language editions have different chapters');
      order=[chapterIds,ids];
      const sheet=readingSchedule(data.marks,Object.fromEntries(data.sections),chapterIds,data.duration,30);
      sheets.push(sheet);
      lines.push('## '+lang+' · '+sheet.frames+' frames · '+sheet.groups.at(-1).endTime,'');
      sheet.groups.forEach((g,i)=>{
        lines.push('### '+(i+1)+' · '+escape(data.chapters[i][1]),'',g.startTime+' – '+g.endTime+' · `'+g.from+'` – `'+g.to+'`','',
          '| Section | Start | End | Length (s) |','| --- | ---: | ---: | ---: |');
        for(const s of g.sections) lines.push('| '+escape(s.title)+' | '+s.startFrame+' | '+s.endFrame+' | '+((s.endFrame-s.startFrame)/30).toFixed(2)+' |');
        lines.push('');
      });
      const paragraphs=data.copy.map(([id,text],index)=>{
        const {readMs,dwellMs,lines:rows}=paceBreakdown(text,data.language);
        return {id,index,readMs,dwellMs,clocks:rows.reduce((sum,row)=>sum+row.clocks,0)};
      }).filter(p=>p.id).sort((a,b)=>b.readMs-a.readMs);
      const over=paragraphs.filter(p=>p.readMs>p.dwellMs);
      lines.push('### Longest paragraphs','',over.length+' above the static hold limit. Flowing paragraphs can continue during travel.','',
        '| Anchor | Paragraph | Estimated (s) | Clock tokens |','| --- | ---: | ---: | ---: |',
        ...paragraphs.slice(0,Math.max(5,over.length)).map(p=>'| '+escape(p.id)+' | '+(p.index+1)+' | '+(p.readMs/1000).toFixed(1)+' | '+p.clocks+' |'),'');
      console.log(lang,ids.length,'sections',sheet.frames,'frames',sheet.groups.at(-1).endTime);
    } finally { await page.close(); }
  }
} finally { await browser.close(); }

const comparison=compareSheets(sheets[0],sheets[1],30);
const minutes=n=>Math.floor(n/1800)+':'+String(Math.floor(n/30)%60).padStart(2,'0');
lines.splice(4,0,'## Chapters','','| Chapter | Sections | 中文 (m:ss) | English (m:ss) | EN − ZH (s) |','| --- | ---: | ---: | ---: | ---: |',
  ...comparison.groups.map(({id,left,right,delta,sections},i)=>
    '| '+(i+1)+' · '+id+' | '+sections.length+' | '+minutes(left)+' | '+minutes(right)+' | '+(delta/30).toFixed(1)+' |'),'');
const output=resolve(folder,'schedule.md');
const tmp=output+'.'+process.pid+'.tmp';
await writeFile(tmp,lines.join('\n'),{flag:'wx'});
try { await rename(tmp,output); }
catch(error) { await unlink(tmp); throw error; }
