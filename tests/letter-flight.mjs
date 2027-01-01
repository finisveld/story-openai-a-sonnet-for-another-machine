// Run with SONNET_READERS pointing to the directory holding the four local editions.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';

const copies=process.env.SONNET_READERS||'.renders';
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const ready=page=>page.evaluate(async()=>{
  await document.fonts.ready;
  for(let n=0;n<3;n++)await new Promise(requestAnimationFrame);
});

try{
  for(const stem of ['sonnet-reader','sonnet-reader-en','sonnet-short','sonnet-short-en']){
    const file=pathToFileURL(resolve(copies,stem+'.html')).href;
    for(const [width,height] of [[1280,720],[320,568]]){
      const errors=[];
      const page=await browser.newPage({viewport:{width,height},offline:true});
      page.setDefaultTimeout(10000);
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(file+'#paper-letter',{timeout:45000});
      await ready(page);
      assert.deepEqual(errors,[]);
      assert.equal(await page.locator('.mail').evaluate(el=>el.inert),false);
      const move=async progress=>{
        await page.locator('#postal-run').evaluate((el,t)=>{
          const {top,height}=el.getBoundingClientRect();
          scrollBy({top:top+(height-innerHeight)*t,behavior:'instant'});
        },progress);
        await ready(page);
      };
      await move(.5);
      const copy=page.locator('.post-block').nth(1);
      await copy.click();
      assert.ok(await copy.evaluate(el=>el.classList.contains('chosen')));
      assert.ok(await page.locator('.stationary-mail rect').nth(1).evaluate(el=>el.classList.contains('chosen')));
      await move(.9);
      await move(.5);
      assert.equal(await copy.evaluate(el=>el.classList.contains('chosen')),false);
      await page.goto(file+'?studio',{timeout:45000});
      const result=await page.evaluate(async()=>{
        await document.fonts.ready;
        const duration=await window.sonnetDirectorFrame(0);
        const start=k=>document.querySelector(k).getBoundingClientRect().top+scrollY;
        const opening=start('#paper-letter'),shore=start('#postal-run');
        const travel=document.querySelector('#postal-run').offsetHeight-innerHeight;
        const chapters=window.sonnetChapters();
        const read=chapters.find(c=>c.id==='paper-letter').ms;
        const shot=window.sonnetShot(read+6000);
        const failures=[];
        if(!(shot.y>opening&&shot.y<opening+.5*(shore-opening)))failures.push('no guided read on the open paper');
        async function seek(y){
          let lo=0,hi=duration;
          for(let i=0;i<36;i++){
            const mid=(lo+hi)/2;
            if(window.sonnetShot(mid).y<y)lo=mid;
            else hi=mid;
          }
          await window.sonnetDirectorFrame(hi);
        }
        await seek(opening+.79*(shore-opening));
        const anchor=document.querySelector('.address-ink a').getBoundingClientRect();
        if(Math.abs(anchor.x+anchor.width*.5-innerWidth*.5)>4)failures.push('address missed the centre');
        if(anchor.x<0||anchor.right>innerWidth)failures.push('cropped address');
        const poses=[];
        for(const fraction of [.3,.5,.65,.82,.98,.3]){
          await seek(shore+fraction*travel);
          const visible=Array.from(document.querySelectorAll('.postal-line')).filter(el=>Number(getComputedStyle(el).opacity)>.01);
          if(visible.length!==1)failures.push('caption count at '+fraction);
          for(const el of visible){
            const rect=el.getBoundingClientRect();
            if(rect.x<0||rect.top<0||rect.right>innerWidth||rect.bottom>innerHeight)failures.push('cropped '+el.className);
          }
          const swan=document.querySelector('.swan-copy');
          const home=document.querySelector('.mailed-swan');
          poses.push([swan.getBoundingClientRect().left,getComputedStyle(swan).opacity,
            getComputedStyle(home).opacity,document.querySelector('.post-block').getAttribute('transform')]);
        }
        return {failures,poses};
      });
      assert.deepEqual(result.failures,[],stem+' '+width+' '+result.failures.join(', '));
      assert.deepEqual(result.poses[0],result.poses.at(-1),'reverse seek changed the copy');
      assert.ok(result.poses[0][1]>.9&&result.poses[0][2]>.9,'both swans should be visible');
      await page.emulateMedia({reducedMotion:'reduce'});
      await ready(page);
      assert.ok(await page.locator('.postal-line').evaluateAll(nodes=>nodes.every(n=>getComputedStyle(n).opacity==='1'&&n.offsetHeight>0)));
      assert.equal(await page.locator('.mail').evaluate(el=>el.inert),false);
      assert.deepEqual(errors,[]);
      console.log(stem,width,'address, simultaneous swans, parcel hit and reverse, reduced motion');
      await page.close();
    }
  }
}finally{await browser.close()}
