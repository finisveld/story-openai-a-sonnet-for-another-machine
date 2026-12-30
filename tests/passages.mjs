import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {probe,reviewPan} from './probes/passage.mjs';

const input=process.argv[2]||'.renders';
const out='.checks/passages';
mkdirSync(out,{recursive:true});
const clock='data:text/javascript;base64,'+readFileSync('src/lib/passage-clock.mjs').toString('base64');
const failures=[];
// Measured from the artwork, independent of the camera implementation.
const details={0:[[.35,.42],[.665,.39]],1:[[.32,.29],[.74,.12]],7:[[.345,.21],[.73,.43]]};
async function controls(page,i){
  // Prove the check can actually catch faults, even on a letterboxed phone.
  const samples=i===0?[['img','scale:1.1 1.2'],['img','translate:200vw'],['figcaption i','translate:150vw']]:
    [['path:nth-child(3)','transform:translateY(140vh)']];
  for(const [selector,rule] of samples){
    const style=await page.addStyleTag({content:'[data-passage="'+i+'"] '+selector+'{'+rule+'!important}'});
    try{
      const bad=await page.evaluate(probe,i);
      assert.ok(bad.metrics.fullViewport&&bad.issues.length,'undetected '+selector+' '+rule);
    }finally{await style.evaluate(el=>el.remove())}
  }
}
const names=['sonnet-reader','sonnet-reader-en'];
const browser=await chromium.launch({channel:'chrome'});
try {
  for(const [width,height] of [[1280,720],[320,568]])for(const name of names){
    const key=name+'-'+width;
    const page=await browser.newPage({viewport:{width,height},offline:true});
    page.on('pageerror',e=>failures.push([key,e.name,e.message.slice(0,100)]));
    const edition=input+'/'+name+'.html';
    const hash=createHash('sha256').update(readFileSync(edition)).digest('hex');
    await page.goto(pathToFileURL(edition).href+'?studio',{timeout:120000});
    const {cuts,marks,durationMs}=await page.evaluate(async clock=>{
      const {passageFrames}=await import(clock);
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('[data-passage] img')].map(img=>{
        img.loading='eager';
        return img.decode();
      }));
      const durationMs=await window.sonnetDirectorFrame(0);
      const spans=[...document.querySelectorAll('[data-passage]')].map(el=>{
        const box=el.getBoundingClientRect(),start=box.top+scrollY;
        // The edge frame can straddle a half pixel. Sample the nearest pinned pixel.
        return {id:el.nextElementSibling.id,startY:Math.round(start),
          endY:Math.round(start+box.height-el.firstElementChild.getBoundingClientRect().height)};
      });
      return {cuts:passageFrames(window.sonnetShot,durationMs,spans),durationMs,marks:window.sonnetChapters()};
    },clock);
    assert.equal(cuts.length,8);
    if(width===1280){
      const film=JSON.parse(readFileSync('.renders/'+name+'.chapters.json'));
      assert.deepEqual(marks,film.marks);
      assert.ok(Math.abs(durationMs-film.durationMs)<.01);
    }
    const rows=[];
    for(const [i,cut] of cuts.entries()){
      assert.ok(cut.picks.every(Number.isInteger));
      const poses=[];
      for(const j of [0,1,2,3,4,2]){
        const f=cut.picks[j];
        await page.evaluate(async f=>{
          await window.sonnetDirectorFrame(f*1000/30);
          await window.sonnetDirectorFrame(f*1000/30,true);
        },f);
        const {found,issues,metrics:m}=await page.evaluate(probe,i);
        if(!found||!m.fullViewport||issues.length)
          failures.push([key,i,j,issues,m.stage?.top,m.stage?.bottom]);
        const progress=m.track&&m.stage?Math.max(0,Math.min(1,-m.track.top/(m.track.height-m.stage.height))):NaN;
        const pose={frame:f,f:progress,alpha:m.captionOpacity,dot:m.dot,crop:m.image?.crop,matrix:m.image?.matrix};
        poses.push(pose);
      }
      if(JSON.stringify(poses[5])!==JSON.stringify(poses[2]))failures.push([key,i,'reverse seek differs']);
      if(poses[0].alpha>.2||poses[4].alpha<.99)failures.push([key,i,'caption timing']);
      if(details[i]){
        const issues=reviewPan(poses,details[i]);
        if(issues.length)failures.push([key,i,...issues]);
        const still=poses.map(p=>({...p,crop:poses[0].crop}));
        assert.ok(reviewPan(still,details[i]).some(s=>s.includes('insufficient')));
        const drift=structuredClone(poses);
        drift[5].matrix[4]+=10;
        assert.ok(reviewPan(drift,details[i]).includes('replay: matrix drift'));
      }
      if(i===0||i===2)await controls(page,i);
      rows.push({...cut,poses});
    }
    writeFileSync(out+'/'+key+'.json',JSON.stringify({hash,durationMs,rows},null,2));
    console.log(key,rows.length*6,'samples',failures.length,'issues so far');
    await page.close();
  }
}finally{await browser.close()}
writeFileSync(out+'/issues.json',JSON.stringify(failures));
if(failures.length)throw Error(JSON.stringify(failures.slice(0,5)));