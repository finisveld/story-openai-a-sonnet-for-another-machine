// Sample real rendered poses using the same route clock as the film.
import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const selected=process.argv.slice(2);
const tests=['spread','roster','post','pairs','panes','digits','years','closing'];
const probes=new Map();
for(const name of selected.length?selected:tests){
  assert.ok(tests.includes(name));
  probes.set(name,(await import('./probes/'+name+'.mjs')).probe);
}
const folder='.checks/geometry';
mkdirSync(folder,{recursive:true});
const source=process.env.SONNET_READERS||'.renders';
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const issues=new Set();
const rosters=[];
try{
 for(const [width,height] of [[1280,720],[320,568]])for(const file of ['sonnet-reader','sonnet-reader-en']){
  const key=file+'-'+width;
  const page=await browser.newPage({viewport:{width,height},offline:true,serviceWorkers:'block'});
  page.on('pageerror',e=>issues.add(key+' '+e.message.slice(0,150)));
  await page.goto(pathToFileURL(resolve(source,file+'.html')).href+'?studio',{timeout:90000});
  const plan=await page.evaluate(async()=>{
    await document.fonts.ready;
    const duration=await window.sonnetDirectorFrame(0);
    const result={};
    function target(name,start,travel,steps){
      result[name]=steps.map(t=>{
        let lo=0,hi=duration;
        const y=Math.max(0,start+travel*t);
        for(let i=0;i<32;i++){
          const mid=(lo+hi)/2;
          if(window.sonnetShot(mid).y<y)lo=mid;
          else hi=mid;
        }
        return {t,ms:Math.min(duration,Math.ceil(hi*30/1000)*1000/30)};
      });
    }
    const rect=sel=>document.querySelector(sel).getBoundingClientRect();
    for(const [name,s,sticky,points] of [
      ['spread','#sonnet-reader','.folio-stack',[0,.1,.19,.26,.34,.5,.75,.98]],
      ['closing','.return-trip','.last-leaf',[.18,.46,.72,.85,.99]],
      ['panes','[data-motion="windows"]','[data-motion="windows"] .class-stage',[0,.125,.25,.5,.75,1]]
    ]){
      const el=rect(s);
      target(name,el.top,Math.max(0,el.height-rect(sticky).height),points);
    }
    for(const [name,s,end,points] of [
      ['post','#envelope','#paper-letter',[0,.18,.34,.55,.75,.95,1]],
      ['years','.calendar-trip','#publication-year',[0,.25,.5,.55,.6,.65,.8,1]]
    ])target(name,rect(s).top,rect(end).top-rect(s).top,points);
    const a=rect('.letters-art'),b=rect('.translation-time');
    target('pairs',a.top-innerHeight*.92,innerHeight*.65+a.height*.33,[0,.36,.46,.51,.71581,.83581,1]);
    target('digits',b.top-innerHeight*.92,innerHeight*.61+b.height*.32,[0,.32,.5,.53,.74,.95,1]);
    target('roster',rect('#names').top,0,[0]);
    return result;
  });
  const results={};
  for(const [name,probe] of probes){
    const rows=results[name]=[];
    const points=plan[name];
    for(const {t,ms} of [...points,points[1]??points[0]]){
      await page.evaluate(ms=>window.sonnetDirectorFrame(ms),ms);
      const row=await page.evaluate(probe);
      rows.push({t,ms,...row});
      const problems=row.found?row.issues:['missing scene'];
      for(const issue of problems)issues.add(key+' '+name+' '+issue);
      if(problems.length&&rows.slice(0,-1).every(r=>!r.issues.length)){
        await page.screenshot({path:folder+'/'+key+'-'+name+'.jpg',quality:88});
      }
    }
    assert.deepEqual(rows.at(-1),rows[1],key+' '+name+' reverse seek');
    if(name==='roster'){
      const {order,ids}=rows[0].metrics;
      assert.equal(ids.length,17);
      assert.equal(order[0],file.endsWith('-en')?'Lead agent':'主智能体');
      rosters.push(order.slice(1));
    }
    if(name==='post'){
      assert.equal(rows[0].metrics.phase,'sealed');
      assert.equal(rows.at(-2).metrics.phase,'reading');
      const loaded=await page.evaluate(async()=>{
        const bg=getComputedStyle(document.querySelector('.wax')).backgroundImage;
        const image=new Image();
        image.src=bg.slice(5,-2);
        await image.decode();
        return image.naturalWidth>0;
      });
      assert.ok(loaded);
    }
  }
  writeFileSync(folder+'/'+key+'.json',JSON.stringify(results,null,2));
  console.log(key,Object.values(results).flat().length,'poses');
  await page.close();
 }
}finally{await browser.close()}
for(const order of rosters)assert.deepEqual(order,rosters[0]);
if(issues.size){
  console.log(issues.size,'issues, inspect',folder);
  for(const issue of [...issues].slice(0,24))console.log(issue.slice(0,180));
  process.exitCode=1;
}
