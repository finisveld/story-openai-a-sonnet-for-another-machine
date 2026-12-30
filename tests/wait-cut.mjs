// Run against both offline readers. The second argument is optional for isolated proofs.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try {
  for(const lang of ['zh','en']){
    const file=process.argv[2]?resolve(process.argv[2],lang,'index.html'):resolve('.renders/sonnet-reader'+(lang==='zh'?'':'-en')+'.html');
    for(const [width,height] of [[1280,720],[320,568],[390,844],[568,320]]){
      const page=await browser.newPage({offline:true,viewport:{width,height},hasTouch:true});
      const errors=[];page.on('pageerror',error=>errors.push(error.message));
      await page.goto(pathToFileURL(file).href);
      await page.evaluate(()=>document.fonts.ready);
      const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
      await settle();
      for(const [motion,count] of [['borrowedtime',5],['waitcut',7],['inkecho',3]]){
        const trip=page.locator('[data-motion='+motion+']');
        const go=async t=>{
          await trip.evaluate((el,t)=>{
            const r=el.getBoundingClientRect();
            scrollBy({top:r.top+Math.max(0,r.height-el.firstElementChild.offsetHeight)*t,behavior:'instant'});
          },t);
          await settle();
        };
        const read=()=>trip.evaluate(el=>{
          const shot=el.firstElementChild.getBoundingClientRect();
          const nav=el.querySelector('.wc-nav').getBoundingClientRect();
          const body=el.querySelector('[data-wc-pos]:not([hidden])').getBoundingClientRect();
          return {
            index:Number(el.querySelector('[aria-pressed=true]').dataset.wcStop),
            pos:el.querySelector('[data-wc-hand]')?.getAttribute('transform')??el.querySelector('[data-wc-count]').textContent,
            inside:nav.bottom<=shot.bottom+1&&body.top>=shot.top&&nav.right<=innerWidth+1&&body.right<=innerWidth+1,
          };
        });
        await go(.5);
        if(process.env.WAIT_CUT_SHOTS)await page.screenshot({path:'.checks/wait-'+lang+'-'+width+'-'+motion+'.jpg',quality:88});
        const center=await read();
        assert.equal(center.index,height>=535?Math.floor(count/2):count-1,lang+' '+width+' '+motion);
        for(let i=0;i<count;i++){
          const target=trip.locator('[data-wc-stop]').nth(i);
          await target.tap();
          await settle();
          const state=await read();
          if(motion==='inkecho'&&i===2){
            assert.equal(await trip.locator('[data-wc-ledge]').evaluateAll(items=>items.filter(e=>e.style.opacity==='1').length),13);
          }
          if(motion==='borrowedtime'){
            assert.equal(await trip.locator('[data-wc-limit]').evaluateAll(items=>items.find(e=>e.style.opacity==='1').dataset.wcLimit),i<2?'11':'19');
          }
          assert.equal(state.index,i,motion+' click '+i);
          assert.ok(state.inside,[lang,width,motion,i,JSON.stringify(state)].join(' '));
        }
        if(height>=535){
          await go(1);
          if(motion==='inkecho')assert.equal((await read()).pos,'13');
          await go(.5);
          assert.deepEqual(await read(),center,motion+' returns to identical position');
          await go(0);
          assert.equal((await read()).index,0);
        }
      }
      assert.deepEqual(errors,[]);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      console.log(lang,width+'×'+height,'three rereadings, fifteen message stops and return path OK');
      await page.close();
    }
  }
} finally {await browser.close()}

