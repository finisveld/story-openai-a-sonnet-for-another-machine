// Run against a portable edition. An explicit directory keeps isolated reviews independent.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';

const dir=process.argv[2]??'.renders';
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try{
  for(const [edition,width,height] of [['reader',1280,720],['reader-en',320,568]]){
    const page=await browser.newPage({offline:true,viewport:{width,height}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const url=pathToFileURL(resolve(dir,'sonnet-'+edition+'.html')).href;
    await page.goto(url+'?studio');
    await page.evaluate(async()=>{await document.fonts.ready;await window.sonnetDirectorFrame(0)});
    const seek=(scene,u,join=false)=>page.evaluate(async([scene,u,join])=>{
      const trip=document.querySelector('[data-motion="'+scene+'"]');
      const stage=trip.firstElementChild;
      const y=trip.getBoundingClientRect().top+scrollY+(join?(u-1)*innerHeight:u*(trip.offsetHeight-stage.offsetHeight));
      scrollTo({top:y,behavior:'instant'});
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    },[scene,u,join]);
    for(const [from,to] of [['teahouse','cafeinvite'],['cafeinvite','petalread'],['petalread','cafeclock']]){
      let previous=0;
      for(const point of [.25,.5,.75]){
        await seek(to,point,true);
        const result=await page.evaluate(([from,to])=>{
          const stage=id=>document.querySelector('[data-motion="'+id+'"]').firstElementChild;
          const rect=el=>el.getBoundingClientRect();
          const a=rect(stage(from)),b=rect(stage(to));
          const result={tops:[a.top,b.top],alpha:Number(getComputedStyle(stage(to)).opacity)};
          if(to==='cafeclock'){
            const art=rect(stage(from).querySelector('.original img'));
            const dial=rect(stage(to).querySelector('svg'));
            result.registration=[
              art.x+art.width/2-dial.x-dial.width/2,
              art.y+art.height/2-dial.y-dial.height/2,
              art.width-dial.width*450/520
            ];
          }
          return result;
        },[from,to]);
        assert.ok(result.tops.every(t=>Math.abs(t)<1),from+' and '+to+' share a frame');
        assert.ok(result.alpha>previous&&result.alpha<1,to+' fades in over the previous frame');
        previous=result.alpha;
        if(result.registration)assert.ok(result.registration.every(d=>Math.abs(d)<1),'The painting stays registered under the dial');
      }
    }
    assert.ok(await page.evaluate(()=>{
      const source=document.querySelector('.water-portrait img').getAttribute('src');
      return document.querySelector('.cafe-dial use').getAttribute('href')==='#gp-watercolour'
        && document.getElementById('gp-watercolour').getAttribute('href')===source;
    }),'The dial uses the same painting as the preceding shot');
    const active=()=>page.locator('.ca-moments [aria-hidden=false]').innerText();
    await seek('cafeclock',.5);
    const wait=await active();
    assert.match(wait,/13:59:[0-5][0-9]|14:00:[0-3][0-9]/);
    await seek('cafeclock',.96);
    assert.match(await active(),/I love you singing us\./);
    await seek('cafeclock',.15);
    assert.match(await active(),/13:59:12/);
    await seek('cafeclock',.5);
    assert.equal(await active(),wait,'Seeking restores the exact second of the wait');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('html:not(.moving)').waitFor();
    assert.equal(await page.locator('.ca-invite p:visible,.water-portrait p:visible').count(),12);
    assert.equal(await page.locator('.ca-invite p[aria-hidden=true],.water-portrait p[aria-hidden=true]').count(),0);
    assert.equal(await page.locator('.ca-still').isVisible(),true);
    assert.equal(await page.locator('.water-portrait img').evaluate(el=>getComputedStyle(el).transform),'none');
    assert.deepEqual(errors,[]);
    console.log(edition,width,'three continuous handoffs, registered dial, reverse seek and static reading passed');
    await page.close();
  }
}finally{await browser.close()}
