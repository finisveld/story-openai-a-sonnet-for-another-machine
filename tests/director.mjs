import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const root=process.argv[2];
const failures=[];
const ready=page=>page.evaluate(async()=>{
  await document.fonts.ready;
  for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
});
async function toggle(page){
  await page.click('#settings');
  await page.click('#director');
}
try{
  for(const [name,suffix,width,height] of [
    ['reader','',1280,720],['reader-en','en/',390,844],['short','short/',390,844],['short-en','en/short/',1280,720]
  ]){
    const page=await browser.newPage({viewport:{width,height}});
    page.setDefaultTimeout(5500);
    page.setDefaultNavigationTimeout(30000);
    page.on('pageerror',e=>failures.push(e.message));
    page.on('response',r=>{if(r.status()>=400)failures.push([r.status(),r.url().slice(0,180)])});
    const url=root?root+suffix:pathToFileURL(resolve('.renders/sonnet-'+name+'.html')).href;
    await page.goto(url);
    await ready(page);
    const long=name.startsWith('reader');
    assert.equal(await page.locator('html').getAttribute('lang'),name.endsWith('en')?'en':'zh-Hans');
    await page.click('#settings');
    await page.click('#languages');
    assert.equal(await page.locator('#language').isVisible(),true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#preferences').isVisible(),true);
    assert.equal(await page.locator('#language').isVisible(),false);
    await page.click('#music');
    assert.ok(await page.evaluate(()=>document.querySelector('audio').paused));
    await page.click('#music');
    await page.waitForFunction(()=>!document.querySelector('audio').paused);
    await page.keyboard.press('Escape');
    if(long){
      await page.locator('.moon-trip').evaluate(el=>{
        const rect=el.getBoundingClientRect();
        scrollBy(0,rect.top+rect.height-innerHeight);
      });
      await ready(page);
      assert.ok(Number(await page.locator('.moon-type small').first().evaluate(el=>getComputedStyle(el).opacity))>.95);
      assert.equal(await page.locator('#moon-ripples rect').count(),64);
      assert.equal(await page.locator('.loom circle').count(),400);
      await page.locator('.late-hours li').last().evaluate(el=>el.scrollIntoView({block:'center'}));
      await ready(page);
      assert.equal(await page.locator('.midnight-dial time').textContent(),'01:20:53');
      const plate=page.locator('#eight-initials .bilingual-study img');
      await plate.scrollIntoViewIfNeeded();
      await plate.evaluate(el=>el.decode());
      const rect=await plate.boundingBox();
      // Leave both diagonals and the initials free for their own hit targets.
      await plate.click({position:{x:rect.width*.82,y:rect.height*.55}});
      await page.waitForSelector('#loupe[open]');
      const size=()=>page.locator('#enlargement').evaluate(el=>el.getBoundingClientRect().width);
      const widthBefore=await size();
      await page.click('#plus');
      assert.ok(await size()>widthBefore);
      await page.keyboard.press('Escape');
      await page.locator('#wedding-rings').evaluate(el=>el.scrollIntoView());
      await ready(page);
      await toggle(page);
      await page.waitForFunction(()=>!!document.getElementById('guest-name').textContent);
      const first=await page.locator('#guest-name').textContent();
      await page.waitForFunction(v=>document.getElementById('guest-name').textContent!==v,first);
      await toggle(page);
      assert.equal(await page.locator('#director').getAttribute('aria-pressed'),'false');
      await page.click('#art-layer');
      assert.equal(await page.locator('#art-layer').getAttribute('aria-pressed'),'true');
    }
    for(const share of [.31,.68]){
      await page.evaluate(p=>scrollTo(0,Math.round((document.documentElement.scrollHeight-innerHeight)*p)),share);
      await ready(page);
      const before=await page.evaluate(()=>{
        // Sample the very first requested pose, even when the browser runs
        // multiple frames before Playwright receives the click result.
        window.firstPose=null;
        const scroll=window.scrollTo;
        window.scrollTo=function(...args){
          if(document.documentElement.classList.contains('directing')){
            window.firstPose=args[0]?.top??args[1];
            window.scrollTo=scroll;
          }
          return scroll.apply(window,args);
        };
        return scrollY;
      });
      await toggle(page);
      await page.waitForFunction(()=>Number.isFinite(window.firstPose));
      const [firstPose,start]=await page.evaluate(()=>[window.firstPose,scrollY]);
      assert.ok(Math.abs(before-firstPose)<=1,name+' first frame at '+share+' moved '+(firstPose-before)+'px');
      assert.ok(Math.abs(before-start)<100,'Jumped away from current frame');
      await page.waitForFunction(y=>scrollY>y+4,before);
      await page.mouse.wheel(0,80);
      await page.waitForFunction(()=>!document.documentElement.classList.contains('directing'));
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    await page.close();
    console.log(name,'music, menus, direction, manual takeover and layout OK');
  }
  assert.deepEqual(failures,[]);
}finally{await browser.close()}
