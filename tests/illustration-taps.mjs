import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const sizes=[['reader',1280,720],['reader-en',320,568],['reader',568,320]];
const failures=[];
try {
  for(const [edition,width,height] of sizes){
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,offline:true});
    page.on('pageerror',err=>failures.push(err.message));
    page.setDefaultTimeout(3500);
    page.setDefaultNavigationTimeout(30000);
    const find=selector=>page.locator(selector);
    await page.goto(new URL('../.renders/sonnet-'+edition+'.html',import.meta.url).href);
    await page.evaluate(()=>document.fonts.ready);
    const moving=await find('html').evaluate(el=>el.classList.contains('moving'));
    const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
    async function place(id,t){
      await find('[data-motion="'+id+'"]').evaluate((root,t)=>{
        const box=root.getBoundingClientRect();
        scrollBy({top:box.top+t*Math.max(0,box.height-innerHeight),behavior:'instant'});
      },t);
      await settle();
    }
    async function tap(selector,i=0){
      const el=find(selector).nth(i);
      const point=await el.evaluate(e=>{
        const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
        const hit=document.elementFromPoint(x,y);
        return {x,y,ok:!!hit&&e.contains(hit),actual:hit?.outerHTML.slice(0,90)};
      });
      assert.ok(point.ok,selector+' '+JSON.stringify(point));
      await page.touchscreen.tap(point.x,point.y);
    }
    const active=async(selector,i)=>assert.equal(await find(selector).nth(i).getAttribute('aria-pressed'),'true',selector+' '+i);
    const check=async (id,t,run)=>{
      try{await place(id,t);await run()}
      catch(err){const reason=width+' '+id+' '+err.message.slice(0,205);console.error(reason);failures.push(reason)}
    };
    await check('paths',.52,async()=>{
      await tap('[data-fp-count="2"]');
      await tap('[data-fp-stone]:not([hidden])');
      await active('[data-fp-stone]:not([hidden])',0);
      await tap('[data-fp-window]');
      await active('[data-fp-count="2"]',0);
      assert.equal(await find('[data-fp-stone][aria-pressed=true]').count(),0);
      await tap('[data-fp-window]');
      await active('[data-fp-count="4"]',0);
    });
    await check('bottleneck',.4,async()=>{
      await tap('[data-bp-pick]',1);
      for(const i of [2,0,1]){await tap('[data-bp-cycle]');await active('[data-bp-pick]',i)}
    });
    await check('ticks',.5,async()=>{
      await tap('[data-fd-beat]',7);
      for(const i of [0,1,2]){await tap('[data-fd-hub]');await active('[data-fd-beat]',i)}
    });
    await check('meridian',.45,async()=>{
      await tap('[data-nm=stop]',2);
      for(const i of [0,1,0]){await tap('[data-nm=times]');await active('[data-nm=stop]',i)}
    });
    await check('volumes',.93,async()=>{
      const state=()=>find('[data-lp-book]').getAttribute('style');
      const original=await state();
      await tap('[data-lp-line="1"]');
      await active('[data-lp-line="1"]',1);
      await tap('[data-lp-line="1"]',1);
      assert.equal(await state(),original);
    });
    await check('drafts',.95,async()=>{
      const frame=()=>find('[data-motion=drafts]').evaluate(root=>Array.from(
        root.querySelectorAll('[data-ink-plate],[data-ink-part],[data-ink-stop],[data-ink-page]'),
        n=>['transform','opacity','style','aria-pressed','aria-hidden','data-imprinted'].map(k=>n.getAttribute(k))));
      const initial=await frame();
      await tap('[data-ink-read="2"]');
      await active('[data-ink-stop]',2);
      await tap('[data-ink-stop]',0);
      await active('[data-ink-stop]',0);
      assert.notDeepEqual(await frame(),initial);
      await tap('rect[data-ink-read="0"]');
      assert.deepEqual(await frame(),initial);
      await tap('[data-ink-stop]',1);
      await active('[data-ink-stop]',1);
      await tap('[data-ink-stop]',1);
      assert.deepEqual(await frame(),initial);
    });
    await check('listening',.65,async()=>{
      await tap('[data-hh-stop]');
      for(const i of [1,2,1]){await tap('[data-hh-needle]');await active('[data-hh-stop]',i)}
    });
    await check('cranes',.9,async()=>{
      for(const side of [0,1]){
        await tap('[data-dc-mode]',2);
        const crane='[data-dc-crane="'+side+'"] > rect';
        await tap(crane);
        await active('[data-dc-mode]',side);
        assert.equal(await find('[data-dc-count]').first().textContent(),'1');
        await tap('[data-dc-run="'+side+'"]',side?4:7);
        await tap(crane);
        assert.equal(await find('[data-dc-count]').first().textContent(),'1');
      }
    });
    await check('rope',1,async()=>{
      for(const i of [0,1,2,3]){
        await tap('[data-rb-seat]',i);
        await active('[data-rb-step]',1);
        await tap('[data-rb-seat]',i);
        await active('[data-rb-step]',2);
      }
    });
    await check('praise',.85,async()=>{
      for(const i of [1,2,0]){
        await place('praise',.85);
        if(!moving)await tap('[data-nd-read]',2);
        const spot=await find('[data-nd-paper="'+i+'"]').evaluate(el=>{
          const r=el.getBoundingClientRect();
          for(const u of [.5,.3,.7,.15,.85])for(const v of [.5,.28,.74,.15]){
            const x=r.x+r.width*u,y=r.y+r.height*v;
            const items=document.elementsFromPoint(x,y);
            if(items.find(a=>a.ownerSVGElement===el.ownerSVGElement)===el &&
              (items[0]===el || items[0]?.hasAttribute('data-nd-advance')))return [x,y];
          }
        });
        assert.ok(spot,'no visible surface on paper '+i);
        await page.touchscreen.tap(...spot);
        await active('[data-nd-read]',i);
        await place('praise',.79);
      }
    });
    const input=await page.context().newCDPSession(page);
    async function swipe(selector,dx,dy){
      const r=await find(selector).first().boundingBox();
      const x=r.x+r.width/2,y=r.y+r.height/2;
      for(let i=0;i<=8;i++){
        await input.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',
          touchPoints:[{x:x+dx*i/8,y:y+dy*i/8}]});
        await page.waitForTimeout(25);
      }
      await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await settle();
    }
    await check('signal',.52,async()=>{
      const index=await find('[data-ps-stud]').evaluateAll(els=>els.findIndex(e=>{
        const r=e.getBoundingClientRect();
        return r.x>=10 && r.right<innerWidth-98 && r.top>=8 && r.bottom<innerHeight-20;
      }));
      assert.ok(index>=0,'no visible starting stud');
      const selector='[data-ps-stud]:nth-of-type('+(index+1)+')';
      const before=await page.evaluate(()=>scrollY);
      await swipe(selector,87,0);
      assert.equal(await page.evaluate(()=>scrollY),before);
      const selected=await find('[data-ps-stud]').evaluateAll(els=>els.findIndex(e=>e.getAttribute('aria-pressed')==='true'));
      assert.ok(selected>index,'expected advance from '+index+' to '+selected);
      await tap('[data-ps-stud]',index);
      await active('[data-ps-stud]',index);
    });
    await page.waitForTimeout(360);
    await check('paths',.58,async()=>{
      await tap('[data-fp-window]');
      const before=await page.evaluate(()=>scrollY);
      await swipe('[data-fp-window]',0,Math.max(-75,-height*.14));
      await page.waitForTimeout(450);
      assert.ok(await page.evaluate(()=>scrollY)>before+5,'vertical swipe intercepted by window');
    });
    if(width===1280)await check('ticks',.35,async()=>{
      await tap('[data-fd-beat]',7);
      await active('[data-fd-beat]',7);
      await find('#director').evaluate(button=>button.click());
      await page.waitForFunction(()=>document.documentElement.classList.contains('directing'));
      await page.waitForFunction(()=>document.querySelector('[data-fd-beat="8"]').getAttribute('aria-pressed')==='false');
      await find('#director').evaluate(button=>button.click());
    });
    console.log(edition,width,height,'illustration taps checked');
    await page.close();
  }
}finally{await browser.close()}
assert.deepEqual(failures,[]);
