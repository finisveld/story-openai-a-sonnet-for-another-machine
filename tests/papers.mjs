import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try{
 for(const [file,width,height] of [['reader',1280,720],['reader-en',390,844],['reader',320,568]]){
  const p=await browser.newPage({viewport:{width,height},hasTouch:true});
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.setDefaultTimeout(6000);
  p.setDefaultNavigationTimeout(30000);
  await p.goto(pathToFileURL(resolve('.renders/sonnet-'+file+'.html')).href);
  await p.evaluate(()=>document.fonts.ready);
  const center=s=>p.locator(s).evaluate(el=>el.scrollIntoView({block:'center'}));
  await center('.parallel-proof');
  assert.deepEqual(await p.locator('.parallel-proof em').allTextContents(),['14.9%','77.5%']);
  assert.equal(await p.locator('.parallel-proof g').count(),201);
  assert.ok(await p.locator('.parallel-proof figcaption').isVisible());
  await center('.first-pass');
  await p.waitForFunction(()=>document.querySelector('.first-print i').textContent==='Turing');
  assert.equal(await p.locator('.first-print li').count(),17);
  await center('.case-art');
  const cells=p.locator('.case-art g');
  assert.equal(await cells.count(),136);
  const encounters=await cells.evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.kisses)));
  assert.deepEqual([0,1,2,3].map(k=>encounters.filter(n=>n===k).length),[103,23,9,1]);
  await cells.first().click();
  assert.equal(await p.locator('.case-art strong').innerText(),'Voice × Pear');
  await p.locator('[data-kisses="3"]').click();
  assert.equal(await p.locator('.case-art strong').textContent(),'Winter Moon × Shadow');
  assert.ok(await p.locator('.case-art output').isVisible());
  const prev=p.locator('[data-lamp="-1"]'),next=p.locator('[data-lamp="1"]');
  const lit=p.locator('.case-art g.lit');
  const pair=async()=>lit.getAttribute('data-pair');
  const allPairs=new Set();
  const startBox=await p.locator('.case-art').boundingBox();
  for(let i=0;i<33;i++){
    await next.tap();
    const name=await pair();
    allPairs.add(name);
    assert.equal(await p.locator('.case-art strong').textContent(),name);
    assert.ok(Number(await lit.getAttribute('data-kisses'))>0);
    assert.equal(await p.locator('.case-art output').textContent(),await lit.getAttribute('data-kisses'));
    const box=await p.locator('.case-art').boundingBox();
    assert.ok(Math.abs(box.height-startBox.height)<1,'stable name field '+name);
  }
  assert.equal(allPairs.size,33);
  assert.equal(await pair(),'Winter Moon × Shadow');
  await prev.tap();
  assert.notEqual(await pair(),'Winter Moon × Shadow');
  await next.press('Enter');
  assert.equal(await pair(),'Winter Moon × Shadow');
  await p.locator('.case-art g[data-kisses="0"]').first().tap();
  assert.equal(await lit.getAttribute('data-kisses'),'0');
  await next.tap();
  assert.ok(Number(await lit.getAttribute('data-kisses'))>0);
  if(width===390)await testPlateTouch(p,width,height);
  await center('.drawer-path');
  await p.locator('.drawer-board button').last().click();
  await p.waitForFunction(()=>{
    const names=document.querySelector('.drawer-board button:last-child');
    return names.getAttribute('aria-pressed')==='true'&&Array.from(document.querySelectorAll('.sorts b')).every(el=>
      el.style.opacity===(names.dataset.letters.includes(el.textContent)?'1':'0.18'));
  });
  assert.equal(await p.locator('.sorts b').evaluateAll(chars=>chars.filter(c=>c.style.opacity==='1').length),11);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.deepEqual(errors,[]);
  await p.close();
  console.log(file,width,'parallel proof, first uses, encounters, type and overlay OK');
 }
}finally{await browser.close()}


async function testPlateTouch(page,width,height){
  const plate=page.locator('#eight-initials .bilingual-study img');
  await plate.scrollIntoViewIfNeeded();
  await plate.evaluate(img=>img.decode());
  const area=await plate.boundingBox();
  await plate.tap({position:{x:area.width*.82,y:area.height*.55}});
  await page.locator('#loupe[open]').waitFor();
  const box=()=>page.locator('#enlargement').boundingBox();
  const start=await box();
  // Use actual Chrome pointer capture and touch lifetimes, including primary finger lift.
  const client=await page.context().newCDPSession(page);
  const touch=(type,...touchPoints)=>client.send('Input.dispatchTouchEvent',{type,touchPoints});
  const point=(id,x)=>({id,x:width/2+x,y:height/2});
  await touch('touchStart',point(1,-35),point(2,35));
  await touch('touchMove',point(1,-60),point(2,80));
  const zoomed=await box();
  assert.ok(Math.abs(zoomed.width-2*start.width)<1,'two fingers spread');
  assert.ok(Math.abs(zoomed.x+zoomed.width/2-width/2-10)<1,'pinch midpoint follows both fingers');
  await touch('touchEnd',point(1,-60));
  await touch('touchMove',point(2,55));
  const dragged=await box();
  assert.ok(Math.abs(dragged.x-zoomed.x+25)<1,'one finger continues panning');
  assert.equal(dragged.width,zoomed.width);
  await touch('touchCancel');
  await touch('touchStart',point(3,20));
  await touch('touchMove',point(3,50));
  await touch('touchEnd');
  assert.ok(Math.abs((await box()).x-dragged.x-30)<1,'cancel cleared old contacts');
  await client.detach();
  await page.keyboard.press('Escape');
  await page.locator('#loupe[open]').waitFor({state:'detached'});
}
