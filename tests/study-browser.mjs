// Local preview only. Run after building with SONNET_STUDIES=1.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {catalogue} from '../src/studies/catalogue.mjs';

const uri='http://127.0.0.1:'+(process.argv[2]||4399)+'/openai-a-sonnet-for-another-machine/studies/';
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try{
  for(const [locale,width,height] of [['',1100,660],['en/',320,568],['',390,844],['en/',640,360]]){
    const page=await browser.newPage({viewport:{width,height}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(6000);
    await page.goto(uri+locale);
    await page.waitForSelector('.archive',{state:'hidden'});
    assert.equal(await page.locator('[data-study]').count(),13);
    await page.evaluate(()=>document.fonts.ready);
    const bad=await page.evaluate(async entries=>{
      const failures=[];
      const $=s=>document.querySelector(s);
      const set=t=>{
        $('#playhead').value=t;
        $('#playhead').dispatchEvent(new Event('input'));
      };
      function bitmap(){
        const canvas=$('#plate');
        const bytes=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
        const alpha=[];
        for(let i=3;i<bytes.length;i+=4*149)alpha.push(bytes[i]);
        return alpha;
      }
      for(const {id,source} of entries){
        await new Promise(done=>{addEventListener('hashchange',done,{once:true});location.hash=id});
        if($('#report').href!==source||$('#heading').textContent!==$('#'+id+' h2').textContent)failures.push([id,'source']);
        const seen=[];
        const bounds=el=>(typeof el==='string'?$(el):el).getBoundingClientRect();
        for(const t of [1080,3740,6030,9380,3740]){
          set(t);
          const text=$('.passages [aria-hidden=false]');
          const box=bounds(text);
          if(!text.textContent.trim()||getComputedStyle(text).opacity!=='1')failures.push([id,'ink',t]);
          if(box.left<0||box.right>innerWidth+1||box.bottom>bounds('footer').top+1||
             bounds('#heading').top<bounds('header').bottom-1||bounds('#plate').top<bounds('header').bottom-1||
             document.documentElement.scrollWidth>innerWidth)failures.push([id,'fit',t,Math.round(bounds('#plate').top),Math.round(box.bottom)]);
          seen.push(bitmap());
        }
        // Chrome can switch from GPU to CPU after readback. Allow subpixel
        // coverage changes at the fine edges of the engraving.
        const distance=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
        const rewind=distance(seen[1],seen[4]);
        const motion=seen.slice(1,4).map((v,i)=>distance(v,seen[i]));
        if(rewind>1.8||Math.min(...motion)<2)failures.push([id,'seek',rewind,motion]);
      }
      return failures;
    },catalogue);
    assert.deepEqual(bad,[],width+'px '+JSON.stringify(bad.slice(0,3)));
    const head=page.locator('#playhead');
    await page.waitForTimeout(80);
    await page.click('#play');
    await page.waitForFunction(()=>document.querySelector('#playhead').valueAsNumber>3800);
    await page.mouse.wheel(0,-105);
    await page.waitForFunction(()=>document.querySelector('#play').getAttribute('aria-pressed')==='false');
    await page.waitForTimeout(200);
    const stopped=Number(await head.inputValue());
    assert.ok(stopped<3800);
    await page.click('#study .translate');
    await page.waitForFunction(()=>document.querySelector('#heading').textContent.length>0);
    await page.waitForTimeout(150);
    assert.ok(Math.abs(Number(await head.inputValue())-stopped)<8);
    await page.click('.back');
    await page.waitForSelector('#shelf');
    assert.deepEqual(errors,[]);
    console.log(width,locale||'zh-Hans','13 reversible illustrations, 52 placements, playback, takeover and language handoff verified');
    await page.close();
  }
}finally{await browser.close()}
