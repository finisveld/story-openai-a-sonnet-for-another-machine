// Exercise real reader input without a director clock or a scroll interceptor.
import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';

const folder=process.argv[2]||'.renders';
const out='.checks/passages';
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
const results=[];
try{
  const page=await browser.newPage({viewport:{width:1280,height:720},offline:true});
  page.setDefaultTimeout(18000);
  const issues=[];
  page.on('pageerror',e=>issues.push(e.message.slice(0,110)));
  await page.goto(pathToFileURL(folder+'/sonnet-reader.html').href,{timeout:120000});
  await page.evaluate(()=>document.fonts.ready);
  const move=(i,p)=>page.evaluate(async({i,p})=>{
    const el=document.querySelectorAll('[data-passage]')[i];
    const r=el.getBoundingClientRect(),figure=el.firstElementChild;
    window.scrollTo({top:r.top+scrollY+(r.height-figure.offsetHeight)*p,behavior:'instant'});
    for(let j=0;j<4;j++)await new Promise(requestAnimationFrame);
    const box=el.getBoundingClientRect();
    const actual=-box.top/(box.height-figure.offsetHeight);
    return {actual,alpha:Number(figure.querySelector('figcaption').style.opacity)};
  },{i,p});
  const waitFor=(i,done)=>page.waitForFunction(({i,done})=>{
    const a=+document.querySelectorAll('[data-passage] figcaption')[i].style.opacity;
    return done?a>.99:a<=.121;
  },{i,done});
  for(let i=0;i<8;i++){
    const first=await move(i,0);
    assert.ok(first.alpha<.13,'landing '+i);
    const entry=await move(i,.14);
    assert.ok(Math.abs(entry.actual-.14)<.002,'scroll intercepted '+i);
    await waitFor(i,true);
    const forward=await move(i,.14);
    assert.ok(forward.alpha>.99,'advance '+i);
    await move(i,.08);
    await waitFor(i,false);
    const back=await move(i,.08);
    assert.ok(back.alpha<.13,'return '+i);
    const fast=await move(i,.94),rewind=await move(i,.025);
    assert.ok(fast.alpha>.99&&rewind.alpha<.13,'skip '+i);
    results.push({i,first,entry,forward,back,fast,rewind});
    console.log('manual',i,'forward, reverse, rapid skip and return');
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>!document.documentElement.classList.contains('moving'));
  for(let i=0;i<8;i++){
    await page.locator('[data-passage]').nth(i).scrollIntoViewIfNeeded();
    await waitFor(i,true);
  }
  assert.deepEqual(issues,[]);
  writeFileSync(out+'/manual.json',JSON.stringify(results,null,2));
  console.log('8 static landings');
}finally{await browser.close()}
