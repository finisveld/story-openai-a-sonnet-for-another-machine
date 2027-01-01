// Capture real director poses in independent resumable reels. No external requests.
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {reelCapacity,shortHash} from '../src/lib/chapter-record.mjs';
import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {checkJpeg} from '../src/lib/reel-size.mjs';
import {planFrames} from '../src/lib/press-cues.mjs';
import {reelQueue} from '../src/lib/reel-queue.mjs';
import {captureOptions,layout as viewport,picture,pictureEncoder,prepareCanvas,shortSource,studioDensity} from '../src/lib/film-format.mjs';

const workers=Number(process.argv[2]||6);
const files=process.argv.slice(3);
if(!files.length)files.push('sonnet-short','sonnet-short-en');
const fps=30;
const {scale}=picture;
const browser=await chromium.launch({
  ...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'}),
  args:[studioDensity,'--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']
});
const start=Date.now();
async function visit(page,file){
  await page.goto(pathToFileURL(resolve('.renders/'+file+'.html')).href+'?studio');
  return page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all(Array.from(document.images,img=>{img.loading='eager';return img.decode()}));
    await window.sonnetDirectorFrame(0);
    const titles=Object.fromEntries(Array.from(document.querySelectorAll('#register nav a'),a=>[a.hash.slice(1),a.querySelector('span').textContent]));
    return {...window.sonnetTiming(),marks:window.sonnetChapters(),titles};
  });
}
try{
 const plan=[],reels=[];
 const setup=await browser.newPage({viewport,deviceScaleFactor:1,offline:true});
 await prepareCanvas(setup);
 for(const file of files){
  if(!/^sonnet-short(-en)?$/.test(file))throw Error('Unknown cut');
  const timing=await visit(setup,file);
  const size=reelCapacity(Math.ceil(timing.durationMs*fps/1000));
  const source=shortSource(readFileSync(new URL(import.meta.url)),browser.version());
  const hash=shortHash(scale,readFileSync('.renders/'+file+'.html'),source,size);
  const folder='.renders/'+file+'-'+hash;
  mkdirSync(folder,{recursive:true});
  const chunks=planFrames(timing.durationMs,fps,timing.holds,size);
  const paths=chunks.map((chunk,i)=>{
    const path=folder+'/'+String(i).padStart(3,'0')+'.mp4';
    if(!existsSync(path)){
      const offset=(plan.at(-1)?.end??0)-chunk.start;
      plan.push({start:chunk.start+offset,end:chunk.end+offset,runs:chunk.runs.map(r=>({...r,frame:r.frame+offset}))});
      reels.push({path,file,timing,chunk});
    }
    return path;
  });
  writeFileSync('.renders/'+file+'.reels.json',JSON.stringify({...timing,paths,fps,scale},null,2));
  console.log(file,Math.round(timing.durationMs/1000),'seconds',chunks.length,'reels',chunks.reduce((n,c)=>n+c.runs.length,0),'poses');
 }
 await setup.close();
 const queues=reelQueue(plan,workers);
 let finished=0;
 await Promise.all(queues.map(async(queue,worker)=>{
   const page=await browser.newPage({viewport,deviceScaleFactor:1,offline:true});
   await prepareCanvas(page);
   page.on('pageerror',error=>console.error(error.message.slice(0,180)));
   const cdp=await page.context().newCDPSession(page);
   let current;
   for(const id of queue){
     const {file,path,chunk,timing}=reels[id];
     if(current!==file){
       const own=await visit(page,file);
       if(own.durationMs!==timing.durationMs||own.epoch!==timing.epoch)throw Error('Unstable layout '+file);
       current=file;
     }
     const temp=path+'.part.mp4';
     const ff=spawn('ffmpeg',['-loglevel','error','-y','-threads','1','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0','-an',...pictureEncoder,temp],{windowsHide:true,stdio:['pipe','ignore','inherit']});
     const end=once(ff,'close');
     try{
       for(const {frame,repeat} of chunk.runs){
         const y=await page.evaluate(async ms=>{await window.sonnetDirectorFrame(ms,true);return scrollY},frame*1000/fps);
         const {data}=await cdp.send('Page.captureScreenshot',captureOptions(y));
         const bytes=Buffer.from(data,'base64');
         checkJpeg(bytes,picture.width,picture.height);
         for(let i=0;i<repeat;i++)if(!ff.stdin.write(bytes))await once(ff.stdin,'drain');
       }
     }finally{ff.stdin.end()}
     if((await end)[0]!==0)throw Error('Encoder failed '+path);
     renameSync(temp,path);
     console.log(++finished+'/'+reels.length,'worker',worker,file,chunk.start,Math.round((Date.now()-start)/1000)+'s');
   }
   await page.close();
 }));
}finally{await browser.close()}
