// Locate the real-time journal in a reviewed print. Check each transition
// against adjacent full-resolution frames rendered from the offline reader.
import {chromium} from 'playwright-core';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,statSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {localFile} from './chapter-files.mjs';
import {compareClock} from '../src/lib/clock-proof.mjs';
import {captureOptions,checkFormat,layout as viewport,picture,prepareCanvas,studioDensity} from '../src/lib/film-format.mjs';

const [lang,edition]=process.argv.slice(2);
assert.ok(['zh','en'].includes(lang)&&['short','chapter','feature'].includes(edition),
  'Supply zh or en followed by short, chapter or feature');
const root=resolve(import.meta.dirname,'..');
const input=name=>localFile(root,'.renders/'+name);
const read=name=>JSON.parse(readFileSync(input(name+'.json'),'utf8'));
const rows=read('screening-desk').rows;
const {stem,review,reader}=rows[{short:0,chapter:7,feature:1}[edition]][lang];
assert.ok(review,'Refresh the screening desk first');
const report=read(stem+'.review');
const movie=input(stem+'.mp4');
const {size,mtimeNs}=statSync(movie,{bigint:true});
assert.deepEqual(report.print,{bytes:Number(size),mtimeNs:String(mtimeNs)});
checkFormat(report);
const timing=read(edition==='short'?stem.replace(/-film$/,'.reels'):rows[7][lang].stem);
const offset=edition==='chapter'?-timing.startFrame:0;
const seconds=[0,6,41,50,71,127,158,179,213];
assert.deepEqual(timing.events.map(e=>e.second),seconds);
const shot=report.chapters.find(c=>c.id==='three-minutes');
const out=resolve(root,'.checks','clock');
mkdirSync(out,{recursive:true});
const run=(args,input)=>execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-threads','2',
  '-protocol_whitelist','file,pipe',...args],{windowsHide:true,input,maxBuffer:24*1024*1024});
const raw=['-map','0:v:0','-threads','1','-pix_fmt','gray','-f','rawvideo','pipe:1'];
const sizeY=picture.width*picture.height;
const factor=picture.width/1920;
function crop(frame,x,y,width,height){
  assert.equal(frame.length,sizeY);
  x*=factor;y*=factor;width*=factor;height*=factor;
  const result=Buffer.alloc(width*height);
  for(let i=0;i<height;i++) {
    const start=(y+i)*picture.width+x;
    frame.copy(result,i*width,start,start+width);
  }
  return result;
}
const browser=await chromium.launch({channel:'chrome',args:[studioDensity]});
const evidence=[];
try{
  const page=await browser.newPage({viewport,offline:true,serviceWorkers:'block'});
  await prepareCanvas(page);
  const cdp=await page.context().newCDPSession(page);
  await page.goto(pathToFileURL(input(reader.split('#')[0])).href+'?studio');
  const epoch=await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.images].map(i=>{i.loading='eager';return i.decode()}));
    await window.sonnetDirectorFrame(0);
    return window.sonnetTiming().epoch;
  });
  assert.equal(epoch,timing.epoch);
  async function sample(frame,expected){
    const {second,y,clock}=await page.evaluate(async f=>{
      await window.sonnetDirectorFrame(f*1000/30);
      await window.sonnetDirectorFrame(f*1000/30,true);
      return {second:Number(document.querySelector('.journal .current').dataset.sec),
        y:scrollY,clock:document.querySelector('#now').textContent};
    },frame);
    assert.equal(second,expected,'Reader event at frame '+frame);
    const {data}=await cdp.send('Page.captureScreenshot',captureOptions(y));
    const image=run(['-f','mjpeg','-i','pipe:0',...raw],Buffer.from(data,'base64'));
    return {clock,image};
  }
  const silence=report.audio.silences.find(s=>s.startMs<=epoch+offset*1000/30+3000&&s.endMs>=epoch+offset*1000/30+213000);
  assert.ok(silence,'Missing quiet interval after the outgoing cue fades');
  let opening;
  for(const [i,sec] of seconds.entries()){
    // Playback rounds elapsed milliseconds inside the timed hold. The first
    // frame is the first one in the hold, even if rounding would start earlier.
    let frame=Math.ceil((epoch+sec*1000)*30/1000);
    if(i&&Math.round((frame-1)*1000/30-epoch)>=sec*1000)frame--;
    const at=frame+offset;
    assert.ok(at>=shot.start&&at<shot.end);
    const start=at-(i?1:0);
    const count=i?2:1;
    const pair=run(['-ss',Math.floor(start*1e6/30)+'us','-i',movie,'-frames:v',String(count),...raw]);
    assert.equal(pair.length,sizeY*count);
    const before=i?await sample(frame-1,seconds[i-1]):undefined;
    const after=await sample(frame,sec);
    const expected=new Date((16*3600+15*60+39+sec)*1000).toISOString().slice(11,19);
    assert.equal(after.clock,expected);
    const current={reference:after.image,actual:pair.subarray(pair.length-sizeY)};
    const row={second:sec,frame:at,clock:expected};
    const compare=(a,b)=>{
      const images=[a.reference,b.reference,a.actual,b.actual];
      return {
        dial:compareClock(...images.map(image=>crop(image,346,430,408,200))),
        journal:compareClock(...images.map(image=>crop(image,978,140,886,816)))
      };
    };
    if(!i)opening=current;
    else{
      if(i===1)Object.assign(evidence[0],compare(opening,current));
      Object.assign(row,compare({reference:before.image,actual:pair.subarray(0,sizeY)},current));
    }
    evidence.push(row);
  }
  for(const {second,frame,clock,dial,journal} of evidence) console.log(stem,second,frame,clock,dial.status,journal.status);
  // Read across each row, left to right. Keep the original movie colors.
  const cards=evidence.map(({frame})=>run(['-ss',Math.floor(frame*1e6/30)+'us','-i',movie,
    '-map','0:v:0','-frames:v','1','-vf','crop='+[900,550,990,272].map(x=>x*factor).join(':')+',scale=414:254:flags=lanczos',
    '-threads','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']));
  const grid=resolve(out,stem+'.jpg');
  run(['-f','rawvideo','-video_size','414x254','-pix_fmt','rgb24','-i','pipe:0',
    '-vf','tile=3x3:padding=3:color=black','-frames:v','1','-q:v','2','-y',grid],Buffer.concat(cards));
  writeFileSync(resolve(out,stem+'.json'),JSON.stringify({stem,print:report.print,silence,evidence},null,2)+'\n');
  // The opening picture is already on screen at the epoch. Compare it
  // with the first subsequent arrival, then check each exact switch.
  assert.ok(evidence.every(e=>e.dial.status==='match'&&e.journal.status==='match'),'Inspect the clock evidence');
}finally{await browser.close()}
