// Record a passage from the same automatic camera as the actual reader.
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const en=process.argv[2]==='en';
const tag=en?'-en':'';
const path=resolve('.renders/sonnet-album'+tag+'.mp4');
const fps=30;
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(resolve('.renders/sonnet-reader'+tag+'.html')).href+'?studio');
  const [start,end]=await page.evaluate(async()=>{
    await Promise.all([...document.querySelectorAll('.lake-prints img')].map(img=>{img.loading='eager';return img.decode()}));
    await window.sonnetDirectorFrame(0);
    const marks=window.sonnetChapters();
    const at=id=>marks.find(m=>m.id===id).ms;
    return [at('five-stitches'),at('wedding-rings')+5667];
  });
  const frames=Math.ceil(fps*(end-start)/1000);
  const duration=frames/fps;
  const ff=spawn('ffmpeg',['-nostdin','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0',
    '-stream_loop','-1','-i','public/openai-a-sonnet-for-another-machine/score/reading.mp3','-t',duration.toFixed(5),
    '-af','volume=0.8,afade=t=in:d=0.5,afade=t=out:st='+(duration-1.4)+':d=1.4',
    '-metadata','comment=Images: OpenAI · https://openai.com/index/surprising-agent-behavior-in-eim1/ · Direction: Finisveld Story',
    '-metadata:s:v:0','language='+(en?'eng':'zho'),'-c:a','aac','-b:a','160k','-c:v','libx264','-threads','4','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',path],
    {stdio:['pipe','ignore','inherit'],windowsHide:true});
  const done=once(ff,'close');
  const names=new Set();
  let previous;
  try{
    for(let n=0;n<frames;n++){
      const ms=start+n*1000/fps;
      const changed=await page.evaluate(async t=>{
        const state=window.sonnetShot(t);
        const key=state.holding&&t<window.sonnetChapters().find(m=>m.id==='wedding-rings').ms?state.index:null;
        if(key!==null&&window.lastHeld===key)return false;
        window.lastHeld=key;
        await window.sonnetDirectorFrame(t);
        return {name:document.querySelector('#guest-name').textContent};
      },ms);
      if(changed||!previous){
        if(changed.name)names.add(changed.name);
        previous=await page.screenshot({type:'jpeg',quality:96});
      }
      if(errors.length)throw Error(errors.join('\n'));
      if(!ff.stdin.write(previous))await once(ff.stdin,'drain');
    }
  }finally{ff.stdin.end()}
  if((await done)[0]!==0)throw Error('ffmpeg failed');
  if(names.size!==17)throw Error('Expected all seventeen guests, saw '+names.size);
  console.log(path,frames,'frames',duration,'seconds',names.size,'guests');
}finally{await browser.close()}
