// Render the same HTML used by the reader. No online dependencies during capture.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compileCut } from '../src/lib/cut-list.mjs';

import { setEnglish } from './english.mjs';
const language=process.argv[2]??'zh-Hans';
if(!['zh-Hans','en'].includes(language)) throw Error('Expected zh-Hans or en');
const fps=30;
const shots=[
  {id:'letter',frames:21,to:0},
  {id:'letter',frames:58,ease:'smooth'},
  {id:'letter',frames:116,from:1},
  {id:'voices',frames:32,to:0},
  {id:'voices',frames:65,ease:'smooth'},
  {id:'voices',frames:53,from:1},
  {id:'dusk',frames:33,to:0},
  {id:'dusk',frames:68,ease:'smooth'},
  {id:'year',frames:206,ease:'smooth'},
  {id:'year',frames:22,from:1},
  {id:'shore',frames:110,ease:'smooth'},
  {id:'roll',frames:170},
  {id:'memory',frames:110,ease:'smooth'},
  {id:'memory',frames:148,from:1},
  {id:'promise',frames:104,ease:'smooth'},
  {id:'promise',frames:141,from:1},
  {id:'paper',frames:104,ease:'smooth'},
  {id:'paper',frames:37,from:1},
  {id:'calendar',frames:94},
  {id:'calendar',frames:37,from:1},
  {id:'echo',frames:84,ease:'smooth'},
  {id:'echo',frames:144,from:1}
];
const cut = compileCut(shots,fps);
const file=resolve('.renders/sonnet-movement'+(language==='en'?'-en':'')+'.mp4');
const browser=await chromium.launch(process.env.BROWSER_PATH
  ? {executablePath:process.env.BROWSER_PATH} : {channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(pathToFileURL(resolve('.renders/sonnet-reader.html')).href+'?studio');
  await page.waitForFunction(()=>typeof window.sonnetFrame==='function',null,{timeout:5000});
  if(language==='en')await page.evaluate(setEnglish);
  await page.evaluate(()=>document.fonts.ready);
  const ff=spawn('ffmpeg',['-nostdin','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),
    '-vcodec','png','-i','pipe:0','-an','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',file],
    {stdio:['pipe','ignore','inherit'],windowsHide:true});
  const done=once(ff,'close');
  try{
    for(const range of cut.ranges()){
      await page.evaluate(args=>window.sonnetFrame(args),range);
      const buffer=await page.screenshot({type:'png'});
      if(errors.length)throw Error(errors.join('\n'));
      for(let n=0;n<range.frames;n++){
        if(!ff.stdin.write(buffer))await once(ff.stdin,'drain');
      }
    }
  }finally{ff.stdin.end()}
  const [status]=await done;
  if(status!==0)throw Error('Encoder failed: '+status);
  console.log(file,cut.frames,'frames',cut.duration,'seconds');
}finally{await browser.close()}
