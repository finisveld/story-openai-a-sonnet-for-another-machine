// Print from the selected takes. Keep the studio's reading hints out of the script.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFileSync,renameSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [cache,output] = process.argv.slice(2);
if(!output) throw Error('Pass a take cache and the root containing all four finished voice folders');
const read = (root,name) => JSON.parse(readFileSync(join(root,name+'.json')));
const source = file => readFileSync(new URL('../narration/'+file,import.meta.url),'utf8');
const copy = {en:JSON.parse(source('en/review.json')),zh:JSON.parse(source('zh-Hans/review.json'))};
const groups=[];
const keySet=new Set();
for (const lang of ['zh','en']) {
  for (const cut of ['short','full']) {
    const folder=join(output,lang+'-'+cut);
    const stamp=read(folder,'timing');
    const script=readFileSync(join(folder,'narration.txt'),'utf8').trim().split(/\r?\n\r?\n/);
    assert.equal(stamp.language,lang);
    assert.equal(stamp.takes.length,script.length);
    let i=0;
    const chapters=[];
    for(const name of cut==='short'?['short']:Array.from({length:9},(_,j)=>'0'+(j+1))) {
      const {title,number,scenes}=read(cache,lang+'-'+name);
      const lines=[];
      for(const cue of scenes.flatMap(scene=>scene.cues)){
        const {key,start,end,file}=stamp.takes[i];
        assert.deepEqual([key,file,script[i++]],[cue.key,cue.take,cue.text]);
        assert.ok(!keySet.has(key));
        keySet.add(key);
        lines.push({key,text:cue.text,start:Math.round(start/48),end:Math.round(end/48)});
      }
      chapters.push({title,number,lines});
    }
    assert.equal(i,stamp.takes.length);
    groups.push({lang,cut,duration:Math.round(stamp.frames*1000/stamp.fps),count:i,chapters});
  }
}
const file=resolve(output,'recorded-script');
const data=JSON.stringify({copy,groups}).replaceAll('<','\\u003c');
writeFileSync(file+'.html',source('print.html').replace('<!--DATA-->',()=>data));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage({offline:true});
  page.on('pageerror',e=>console.error(e.message));
  await page.emulateMedia({media:'print'});
  await page.goto(pathToFileURL(file+'.html').href);
  await page.waitForFunction(()=>document.body.dataset.complete==='yes');
  const report=await page.evaluate(()=>{
    const pages=[...document.querySelectorAll('.page')];
    return {
      keys:Array.from(document.querySelectorAll('.line'),e=>e.dataset.key),
      pages:pages.length,
      overflow:pages.filter(p=>p.scrollHeight>p.clientHeight+1||p.scrollWidth>p.clientWidth+1).map(p=>p.id),
      empty:pages.filter(p=>!p.querySelector('.line')&&!p.classList.contains('contents')).length,
    };
  });
  assert.deepEqual(report.keys,[...keySet]);
  assert.deepEqual(report.overflow,[]);
  assert.equal(report.empty,0);
  await page.pdf({path:file+'.part.pdf',preferCSSPageSize:true,printBackground:true,
    displayHeaderFooter:false,outline:true,tagged:true,timeout:120000});
  renameSync(file+'.part.pdf',file+'.pdf');
  console.log(report.pages,'pages,',report.keys.length,'lines in recorded order');
}finally{await browser.close()}
