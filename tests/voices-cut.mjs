// Run after portable.mjs. A single proof plate travels in both editions.
// The seven remaining shots and all their text belong to the long cut.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const archive=resolve('research/archive/data/blocks.json');
const report=existsSync(archive)?JSON.parse(readFileSync(archive,'utf8')).entries:null;
const parts='proofpan letterwords copytable samework echodoor soundname returnpath threevoices'.split(' ');
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try{
  for(const [edition,width,height] of [['short',320,568],['short-en',1280,720],['reader',1280,720],['reader-en',320,568]]){
    const page=await browser.newPage({offline:true,viewport:{width,height}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(pathToFileURL(resolve('.renders/sonnet-'+edition+'.html')).href+'?studio');
    await page.evaluate(()=>window.sonnetDirectorFrame(0));
    const {shots,marks,words,stamps}=await page.evaluate(()=>({
      shots:[...document.querySelectorAll('.voice-study')].map(el=>el.dataset.motion),
      marks:Object.fromEntries(window.sonnetChapters().map(({id,ms})=>[id,ms])),
      words:[...document.querySelectorAll('.vc-letter span')].map(el=>el.textContent),
      stamps:[...document.querySelectorAll('.vc-door time')].map(el=>el.textContent)
    }));
    const short=edition.startsWith('short');
    assert.deepEqual(shots,short?parts.slice(0,1):parts);
    if(report&&!short){
      const text=n=>report.find(r=>r.pos===n).text.replace(/\s+/g,' ');
      assert.equal(words.length,4);
      for(const word of words)assert.ok(text(47).includes(word));
      assert.equal(stamps.length,4);
      for(const stamp of stamps)assert.ok(text(87).includes(stamp));
      assert.match(text(360),/delay alone/);
    }
    for(const part of shots){
      const sample=async t=>page.evaluate(async([part,t])=>{
        const el=document.querySelector('[data-motion="'+part+'"]');
        const stage=el.firstElementChild,rect=el.getBoundingClientRect();
        scrollBy({top:rect.top+t*(rect.height-stage.offsetHeight),behavior:'instant'});
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))));
        const shown=[...el.querySelectorAll('.voice-comment p')].filter(p=>p.getClientRects().length>0);
        return {
          captions:shown.map(p=>p.textContent),
          height:stage.scrollHeight,
          width:stage.scrollWidth,
          pose:[stage,...stage.querySelectorAll('img,[data-vc-item]')].map(p=>p.style.cssText)
        };
      },[part,t]);
      const start=await sample(.03),middle=await sample(.5),end=await sample(.99);
      for(const sample of [start,middle,end]){
        assert.equal(sample.captions.length,1,part);
        assert.equal(sample.height,height,part+' vertical fit');
        assert.equal(sample.width,width,part+' horizontal fit');
      }
      assert.notDeepEqual(start.captions,end.captions,part);
      assert.notDeepEqual(start.pose,end.pose,part);
      assert.deepEqual(await sample(.5),middle,part+' returns to the same frame');
    }
    assert.deepEqual(errors,[]);
    console.log(edition,width,shots.length,'reversible shots, chapter seconds',short?
      Math.round((marks['paper-letter']-marks.proofs)/1000):
      [marks['two-voices']-marks.proofs,marks['two-letters']-marks['two-voices']].map(ms=>Math.round(ms/1000)));
    await page.close();
  }
}finally{await browser.close()}
