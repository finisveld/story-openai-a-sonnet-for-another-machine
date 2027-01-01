import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try{
 for(const [file,width,height] of [['reader',1280,720],['short-en',320,568],['short',1280,720],['reader-en',390,844]]){
  const page=await browser.newPage({viewport:{width,height}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6000);
  page.setDefaultNavigationTimeout(30000);
  const url=pathToFileURL(resolve('.renders/sonnet-'+file+'.html')).href;
  await page.goto(url+'?studio');
  const {epoch,events}=await page.evaluate(async()=>{
    await window.sonnetDirectorFrame(0);
    return window.sonnetTiming();
  });
  assert.deepEqual(events.map(e=>e.second),[0,6,41,50,71,127,158,179,213]);
  const checkpoints=[0,5.99,6,41,50,71,126.8,127,158,179,212.99,213,216,72,0];
  for(const t of checkpoints){
   const actual=await page.evaluate(async ms=>{
     await window.sonnetDirectorFrame(ms);
     const el=document.querySelector('.journal .current');
     const rect=el.querySelector('p').getBoundingClientRect();
     const sight=innerWidth<=720?document.querySelector('.clock-column').getBoundingClientRect().bottom:0;
     return {time:document.querySelector('#now').textContent,current:Number(el.dataset.sec),
       visible:rect.bottom>sight&&rect.top<innerHeight,
       hidden:[...document.querySelectorAll('.journal li.ahead')].every(e=>getComputedStyle(e).opacity==='0')};
   },epoch+t*1000);
   const sec=Math.min(213,Math.floor(t));
   assert.deepEqual(actual,{time:new Date((16*3600+15*60+39+sec)*1000).toISOString().slice(11,19),current:events.findLast(e=>e.second<=sec).second,visible:true,hidden:true},file+' at '+t+'s');
  }
  assert.ok(await page.evaluate(async()=>{
    await window.sonnetDirectorFrame(window.sonnetChapters().find(s=>s.id==='fourteen').ms+21400);
    const links=[...document.querySelectorAll('.last-leaf li')];
    return links.length===14&&links.every(el=>!el.inert&&document.querySelector(el.querySelector('a').hash)&&el.getBoundingClientRect().bottom<=innerHeight+1);
  }),file+' margins');
  await page.goto(url+'#three-minutes');
  await page.waitForSelector('html.enhanced');
  await page.locator('.source-note').first().click();
  assert.match(await page.locator('#dispatch-note blockquote').innerText(),/more time together|a little more time|多给我们一点时间/);
  assert.match(await page.locator('#dispatch-note a').innerText(),/B188/);
  await page.keyboard.press('Escape');
  await page.locator('#event-seek').evaluate(el=>{el.value='203';el.dispatchEvent(new Event('input'))});
  await page.waitForFunction(()=>document.querySelector('audio').volume===0);
  await page.locator('#settings').click();
  await page.locator('#director').click();
  await page.waitForFunction(()=>document.querySelector('#event-seek').valueAsNumber>=204);
  await page.mouse.wheel(0,100);
  await page.waitForSelector('html:not(.directing)');
  assert.deepEqual(errors,[]);
  console.log(file,'clock, nine arrivals, reverse, margins, sources, silence and handoff OK');
  await page.close();
 }
}finally{await browser.close()}
