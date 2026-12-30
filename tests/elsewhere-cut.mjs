// Chapter VIII in the complete offline editions. Run after portable.mjs.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const failures=[];
try {
  for(const [lang,width,height] of [['en',320,568],['zh',390,844],['en',568,320],['en',1280,720],['zh',1280,720]]) {
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,offline:true});
    const id=lang+'-'+width+'x'+height;
    const error=(msg)=>failures.push(id+' '+msg);
    page.on('pageerror',e=>error(e.message));
    page.setDefaultTimeout(5000);
    const file=new URL('../.renders/sonnet-reader'+(lang==='en'?'-en':'')+'.html',import.meta.url);
    await page.goto(file.href,{timeout:30000});
    await page.evaluate(()=>document.fonts.ready);
    const wait=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
    await wait();
    const scenes=await page.locator('.elsewhere-cut').evaluateAll(nodes=>nodes.map(n=>n.dataset.motion));
    assert.equal(scenes.length,6);
    for(const kind of scenes){
      const section=page.locator('.elsewhere-cut[data-motion='+kind+']');
      if(height<535){
        assert.ok(await section.locator('xpath=following-sibling::*[1][contains(@class,"ec-flat")]').isVisible());
        assert.ok(!(await section.locator('figcaption').isVisible()));
        const fits=await section.evaluate(el=>{
          const r=el.querySelector('.ec-stage').getBoundingClientRect();
          const art=el.querySelector('.ec-stage').children[1].getBoundingClientRect();
          return art.left>=r.left-1&&art.right<=r.right+1&&art.bottom<=r.bottom+1&&art.top>=r.top-1;
        });
        if(!fits)error(kind+' static overflow');
        if(kind==='scopebook')assert.ok(await section.evaluate(el=>{
          const clip=el.querySelector('.ec-scroll').getBoundingClientRect();
          return [...el.querySelectorAll('[data-ec-row]')].every(row=>{
            const box=row.getBoundingClientRect();
            return box.top>=clip.top-1&&box.bottom<=clip.bottom+1&&getComputedStyle(row).opacity==='1';
          });
        }));
        continue;
      }
      const seek=async t=>{
        await section.evaluate((el,t)=>{
          const rect=el.getBoundingClientRect();
          const travel=rect.height-el.querySelector('.class-stage').getBoundingClientRect().height;
          scrollTo({top:scrollY+rect.top+t*travel,behavior:'instant'});
        },t);
        await wait();
        const result=await section.evaluate(el=>{
          const rect=n=>n.getBoundingClientRect();
          const stage=el.querySelector('.ec-stage');
          const note=el.querySelector('[data-ec-caption]:not([hidden])');
          const result={
            words:el.querySelector('[data-ec-words]')?.textContent,
            years:el.querySelector('[data-ec-years]')?.textContent,
            added:el.querySelector('.ec-hinge i')&&getComputedStyle(el.querySelector('.ec-hinge i')).opacity,
            later:el.querySelector('.ec-hinge span')&&getComputedStyle(el.querySelector('.ec-hinge span')).opacity,
            note:note?.textContent,
            index:[...el.querySelectorAll('[data-ec-caption]')].indexOf(note)
          };
          const art=stage.children[1];
          if(!note||rect(art).top<-1||rect(note).top<-1||rect(note).bottom>innerHeight+1||rect(art).right>innerWidth+1||rect(art).left<-1||rect(art).bottom>rect(note).top+1)result.layout=[rect(note).bottom,rect(art).left,rect(art).right,rect(art).bottom,rect(note).top];
          return result;
        });
        if(result.layout)error(kind+' '+t+' overflow '+result.layout.join('/'));
        const len=kind==='prices'?5:4;
        if(result.index!==Math.min(len-1,Math.floor(len*t)))error(kind+' '+t+' caption '+result.index);
        if(process.env.ELSEWHERE_FRAMES&&['learntype','conjunction','prices'].includes(kind)&&[.3,.64,1].includes(t)){
          await page.screenshot({path:'.checks/'+id+'-'+kind+'-'+t+'.png'});
        }
        return result;
      };
      const first=await seek(.1);
      const a=await seek(.18),b=await seek(.3),c=await seek(.38),d=await seek(.64),end=await seek(1);
      if(kind==='prices'){
        assert.deepEqual([a,c,d,end].map(r=>+r.words),[4,16,64,64]);
        assert.deepEqual([a,c,d,end].map(r=>+r.years),[3,9,27,27]);
      }
      if(kind==='conjunction'){
        assert.equal(b.added,'1');
        assert.equal(end.added,'0');
        assert.equal(end.later,'1');
      }
      assert.deepEqual(await seek(.1),first);
    }
    await page.close();
    console.log(id+(height<535?' static layout checked':' checked including reverse seek'));
  }
} finally {await browser.close()}
assert.deepEqual(failures,[]);
