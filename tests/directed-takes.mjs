// Run against the exact local edition selected for review. Requires Chrome.
import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const folder=process.argv[2]||'.renders';
const file=stem=>pathToFileURL(resolve(folder,'sonnet-'+stem+'.html')).href;
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const errors=[];
async function open(stem,studio,phone=false){
  const viewport=phone?{width:390,height:844}:{width:1280,height:720};
  const p=await browser.newPage({viewport,offline:true});
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(file(stem)+(studio?'?studio':''));
  await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
  if(studio)await p.evaluate(()=>sonnetDirectorFrame(0));
  return p;
}
const seek=(p,ms)=>p.evaluate(t=>sonnetDirectorFrame(t),ms);
const alpha=(p,selector)=>p.locator(selector).evaluate(el=>Number(getComputedStyle(el).opacity));

try{
  for(const stem of ['reader','reader-en','short','short-en']){
    const short=stem.startsWith('short'), en=stem.endsWith('en');
    const p=await open(stem,true,short);
    const {marks,holds,water,groups}=await p.evaluate(()=>({
      marks:sonnetChapters(),holds:sonnetTiming().holds,
      water:Math.round(document.querySelector('.return-water').getBoundingClientRect().top+scrollY),
      groups:document.querySelectorAll('.reading-take.has-focus').length
    }));
    assert.ok(groups>(short?0:80));
    assert.deepEqual(marks.slice(0,5).map(m=>m.id),['sonnet-reader','reply','report-title','ident','textbook']);
    assert.equal(marks[3].ms,en?15010:15300);
    assert.equal(await p.locator('.reader-turn').count(),0);
    assert.equal(await p.locator('.english #given').count(),1);
    await seek(p,holds[2].start+500);
    assert.equal(await alpha(p,'.decades'),1);
    assert.equal(await alpha(p,'.letter'),0);
    await seek(p,marks[3].ms-2);
    assert.equal(await alpha(p,'.title-leaf'),1);
    assert.equal(marks[4].ms-marks[3].ms,1600);
    for(const dt of [0,680,1590,680]){
      await seek(p,marks[3].ms+dt);
      assert.equal(await p.locator('.series-picture').isVisible(),true);
    }
    await seek(p,marks[4].ms);
    assert.equal(await alpha(p,'.shift-words > div:first-child'),1);
    assert.equal(await p.locator('.folio-stack').evaluate(el=>getComputedStyle(el).visibility),'hidden');
    const start=holds[8].end;
    assert.equal(holds[9].start-start,3000);
    for(const dt of [3000,2999,2070,1998,1000,999]){
      await seek(p,start+dt);
      assert.equal(await p.locator('.shift-clock b').textContent(),String(19+Math.floor(dt/1000)));
      assert.equal(await p.locator('.shift-words > div:nth-child(6)').evaluate(el=>getComputedStyle(el).visibility),dt<3000?'hidden':'visible');
    }
    await seek(p,marks[5].ms-650);
    const overlap=await p.evaluate(()=>[...document.querySelectorAll('[data-join]')].map(el=>[el.dataset.join,el.firstElementChild.getBoundingClientRect().top]));
    assert.deepEqual(overlap.map(x=>x[0]),['out','in']);
    assert.ok(overlap.every(x=>Math.abs(x[1])<1));
    if(!short){
      // Both sides of the same rounded scroll coordinate must preserve the
      // extra word's author. Seek backwards as well as forwards.
      const heading=marks.find(m=>m.id==='fourth-answer');
      const turn=holds.filter(h=>h.start>=heading.ms)[2].start;
      const answer='[data-waiting="answer"] [data-print="lead"]';
      for(const dt of [0,-1,-9000,1]){
        await seek(p,turn+dt);
        assert.equal(await alpha(p,answer),dt<0?0:1,stem+' added word '+dt);
        assert.equal(await alpha(p,'.waiting-answer'),1);
      }
      // The eye can stay on the type even when the lens moves.
      const entry=await p.evaluate(holds=>{
        const take=document.querySelector('[data-takes="life-voice"]');
        const y=Math.round(take.getBoundingClientRect().top+scrollY);
        return holds.find(h=>sonnetShot(h.start).y===y);
      },holds);
      assert.ok(entry,'The close reading follows the original poem');
      const register=async ms=>{
        await seek(p,ms);
        return p.locator('[data-takes="life-voice"] .copy p').first().evaluate(el=>el.getBoundingClientRect().top);
      };
      const first=await register(entry.start+100);
      const last=await register(entry.end+430);
      assert.ok(Math.abs(first-last)<1,stem+' keep the first line on register');
      assert.ok(first>0&&first<720);
      assert.ok(await p.locator('[data-takes="life-voice"] canvas').first().evaluate(canvas=>canvas.width>=400));
      const end=marks.find(m=>m.id==='return-work');
      await seek(p,end.ms+100);
      assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.reading-action canvas')].filter(c=>c.width>1).length<=5));
    }else{
      for(const name of ['watercolour','annotation']){
        assert.equal(await p.locator('[data-reveal="'+name+'"] .original img').count(),1);
      }
    }
    const question=await p.evaluate(({holds,water})=>holds.find(h=>Math.abs(sonnetShot(h.start).y-water)<1),{holds,water});
    assert.ok(question,'The lake has an authored stop');
    const time=question.start+(short?7150:26000);
    for(const delta of [0,-1,-700,1]){
      await seek(p,time+delta);
      assert.equal(await alpha(p,'.return-horizon .vow-pair p:last-child'),delta<0?0:1,stem+' answer '+delta);
    }
    await seek(p,time+7350);
    assert.equal(await alpha(p,'.return-horizon .year-imprint'),1);
    await seek(p,start+2850);
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.waitForFunction(()=>!document.documentElement.classList.contains('moving'));
    assert.equal(await p.locator('.reading-take.has-focus').count(),0);
    assert.ok(await p.evaluate(()=>{
      const y=selector=>document.querySelector(selector).getBoundingClientRect().top;
      return y('.letter')<y('.decades')&&y('.decades')<y('.title-leaf');
    }),'The static leaves preserve the order of the performed edit');
    const allRead=await p.locator('.shift-words > div,.return-water .vow-pair p').evaluateAll(els=>els.every(el=>!el.inert&&el.offsetHeight>0&&getComputedStyle(el).visibility==='visible'&&Number(getComputedStyle(el).opacity)===1));
    assert.ok(allRead,'Static reading retains every message');
    console.log(stem,groups,'guided readings, title, clock, join, reply, return and reduced motion checked');
    await p.close();
  }
  const p=await open('short',false);
  const [reply,title,task]=await p.evaluate(()=>['reply','report-title','textbook'].map(id=>Math.round(document.getElementById(id).getBoundingClientRect().top+scrollY)));
  for(const [hash,y] of [['#reply',reply],['#report-title',title],['#textbook',task]]){
    await p.locator('#sonnet-reader a[href="'+hash+'"]').click({timeout:8000});
    if(hash==='#report-title'){
      await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.decades')).opacity)>.99,null,{timeout:4000});
    }
    await p.waitForFunction(h=>location.hash===h,hash,{timeout:6000});
    assert.equal(await p.evaluate(()=>scrollY),y);
  }
  await p.evaluate(()=>{history.replaceState(null,'',location.pathname);scrollTo(0,0)});
  await p.waitForTimeout(200);
  const step=async(delta,to)=>{
    await p.mouse.wheel(0,delta);
    await p.waitForFunction(y=>Math.abs(scrollY-y)<1,to,{timeout:4500});
    await p.waitForTimeout(110);
    assert.equal(await p.evaluate(()=>scrollY),to);
  };
  await step(90,reply);
  await step(90,Math.round(title*.75));
  await step(90,title);
  await step(90,task);
  await step(-90,title);
  await p.evaluate(()=>document.querySelector('#director').click());
  await p.waitForFunction(()=>document.documentElement.classList.contains('directing'));
  assert.equal(await p.evaluate(()=>scrollY),title);
  await p.mouse.wheel(0,490);
  await p.waitForTimeout(900);
  assert.equal(await p.evaluate(()=>document.documentElement.classList.contains('directing')),false);
  assert.equal(await p.evaluate(()=>scrollY),title+490);
  await p.close();
  assert.deepEqual(errors,[]);
  console.log('Page links, Chrome wheel detents, reversal, director handoff and uncaptured fast scroll checked');
}finally{await browser.close()}
