import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {measureSpiral} from '../src/lib/petal-focus.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const {seeds,readings}=JSON.parse(read('src/lib/reading-samples.json'));
const flowers=read('research/notes/flower-points.csv').trim().split(/\r?\n/).slice(1)
  .map(line=>{const [letter,x,y,tint]=line.split(',');return {letter,x:+x,y:+y,tint}});
const measured=measureSpiral(flowers,550,550);
assert.equal(measured.mean.toFixed(1),'137.6');
assert.equal(measured.min.toFixed(1),'136.3');
assert.equal(measured.max.toFixed(1),'139.3');
assert.deepEqual(measured.steps.map(s=>s.index),flowers.map((_,i)=>i));
assert.equal(readings.餘生[2].slice(0,2),'餘聲');
assert.ok(['餘聲','餘生'].every(w=>readings[w][1].includes('梨花白')));
assert.equal(readings.花兒[0],'明年我唱千年，愛你。愛你。愛你。');
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const editions=[['reader',1280,720],['reader-en',320,568],['reader',568,320]];
try{
  for(const [edition,width,height] of editions){
    const errors=[];
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,offline:true});
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(5500);
    page.setDefaultNavigationTimeout(30000);
    const find=s=>page.locator(s);
    await page.goto(new URL('../.renders/sonnet-'+edition+'.html',import.meta.url).href);
    await page.evaluate(()=>document.fonts.ready);
    const ready=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
    // Use the visible point. Locator.tap can scroll a transformed parent into
    // view, which intentionally releases the manual choice in this reader.
    async function touch(target){
      const {x,y,width:w,height:h}=await target.boundingBox();
      assert.ok(x+w/2>0 && x+w/2<width && y+h/2>0 && y+h/2<height,JSON.stringify([width,height,target.toString(),x,y,w,h]));
      await page.touchscreen.tap(x+w/2,y+h/2);
    }
    const moving=await find('html').evaluate(e=>e.classList.contains('moving'));
    const place=async (s,t=0)=>{
      await find(s).evaluate((e,t)=>{
        const {top,height}=e.getBoundingClientRect();
        scrollBy({top:top+t*Math.max(0,height-innerHeight),behavior:'instant'});
      },t);
      await ready();
    };
    assert.deepEqual((await find('#register nav a').evaluateAll(els=>els.map(a=>a.hash.slice(1)))).slice(-12),
      ['cafe-painting','outer-ring','fifteen-marks','still-here','characters','remaining-voice','three-strips','two-echoes','another-reader','nine-minutes','fourteen','sources']);
    assert.equal(await find('.botanical .cafe-original').evaluate(el=>el.getBBox().width),1100);
    assert.deepEqual(await find('.decipher .line').allTextContents(),['玉寒玉暖你還來嗎玉','花月我愛你花']);
    await place('.botanical');
    for(const [i,{radius,turn}] of measured.steps.entries()){
      await find('#trace').evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input',{bubbles:true}))},i+1);
      assert.equal(await find('#petal-radius').textContent(),Math.round(radius)+' px');
      assert.equal(await find('#petal-turn').textContent(),turn===null?'—':turn.toFixed(1)+'°');
    }
    for(const [key,selector,count] of [['petalglass','.gp-letter',15],['signatures','.pc-step',3],['ribbons','.sr-seed',3],['witness','.pw-mark',3]]){
      const root='[data-motion="'+key+'"]';
      await place(root,.35);
      const options=find(root+' '+selector);
      assert.equal(await options.count(),count,key);
      for(let i=0;i<count;i++){
        await options.nth(i).tap();
        assert.equal(await options.nth(i).getAttribute('aria-pressed'),'true',key+' tap '+i);
        if(key==='petalglass')assert.equal(await find('.gp-glyph').textContent(),flowers[i].letter);
      }
      if(key==='petalglass'){
        const surface=find('.gp-pick');
        const box=await surface.boundingBox();
        for(const i of [0,2,5,13,1,14]){
          const {x,y,letter}=flowers[i];
          await page.touchscreen.tap(box.x+box.width*x/1100,box.y+box.height*y/1100);
          assert.equal(await find('.gp-glyph').textContent(),letter);
          const crop=await find('.gp-crop').evaluate(e=>[Number(e.getAttribute('x')),Number(e.getAttribute('y'))]);
          assert.deepEqual(crop,[-x,-y]);
        }
      }
      if(key==='signatures'){
        const signatures=find('[data-pc-sign]');
        assert.equal(await signatures.count(),2);
        for(const [sign,state] of [[0,1],[1,2]]){
          await touch(signatures.nth(sign));
          assert.equal(await options.nth(state).getAttribute('aria-pressed'),'true','direct signature '+sign);
        }
      }
      if(key==='witness'){
        await place(root,1);
        // Preserve the actual finger position. Scrolling a moving locator into
        // view would itself cancel the reader's manual zoom.
        const offset=await page.evaluate(()=>scrollY);
        const focusAt=state=>page.waitForFunction(state=>{
          const amount=Number(document.querySelector('.pw-frame').style.getPropertyValue('--pw-focus'));
          return state==='moving'?amount>0:amount===state;
        },state);
        for(const i of [0,1]){
          const column=find('[data-pw-column="'+i+'"]');
          for(const phase of ['moving',1]){
            await touch(column);
            assert.equal(await options.nth(i).getAttribute('aria-pressed'),'true','zoom column '+i);
            await focusAt(phase);
            assert.equal(await options.nth(i).getAttribute('aria-pressed'),'true','hold column '+i);
            await touch(column);
            assert.equal(await options.last().getAttribute('aria-pressed'),'true','restore newspaper');
            await focusAt(0);
            assert.equal(await page.evaluate(()=>scrollY),offset,'newspaper taps preserve the page offset');
          }
        }
      }
      if(moving&&key!=='ribbons'){
        await place(root,0);
        if(key==='witness'){
          assert.equal(await find('.pw-frame').evaluate(e=>e.style.getPropertyValue('--pw-mail')),'1');
          for(const [i,t] of [.555,.795].entries()){
            await place(root,t);
            assert.equal(await options.nth(i).getAttribute('aria-pressed'),'true','newspaper column '+i);
          }
        }else assert.equal(await options.first().getAttribute('aria-pressed'),'true',key+' rewind');
        await place(root,1);
        assert.equal(await options.last().getAttribute('aria-pressed'),'true',key+' end');
      }
    }
    await place('[data-motion="ribbons"]',1);
    assert.equal(await find('.sr-cell').count(),48);
    assert.deepEqual(await find('.sr-cell span').allTextContents(),Array.from(readings.花兒.join('').replaceAll('\n','↵')));
    for(const [i,row] of [[0,7],[1,2],[2,13]]){
      const target=find('.sr-cell').nth(i*16+row);
      await target.tap();
      const current=find('.sr-cell[aria-current="true"] span');
      assert.deepEqual(await current.allTextContents(),readings.花兒.map(s=>s[row].replace('\n','↵')));
      await target.tap();
      assert.equal(await current.count(),0);
    }
    await place('[data-motion="seedbook"]',.6);
    async function output(word,j){
      const print=find('[data-read-print]:visible');
      assert.equal(await print.locator('.rp-start').textContent(),word);
      const line=print.locator('[data-read-row]:visible');
      assert.equal(await line.locator('span').count(),16);
      assert.equal(await line.textContent(),readings[word][j].replaceAll('\n','↵'));
    }
    const words=Object.keys(readings);
    for(let j=0;j<seeds.length;j++){
      await touch(find('.read-seed').nth(j));
      for(let i=0;i<words.length;i++){
        await touch(find('.read-prompt').nth(i));
        await output(words[i],j);
      }
    }
    if(moving)for(const i of [0,7,4,2,6,5,3,1,0]){
      await place('[data-motion="seedbook"]',(i+.5)/words.length);
      await output(words[i],2);
    }
    await place('#still-here .original');
    const img=find('#still-here .original img');
    await img.evaluate(el=>el.decode());
    await img.click();
    await find('#loupe[open]').waitFor();
    await page.keyboard.press('Escape');
    assert.deepEqual(errors,[]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    console.log(edition,width+'×'+height,'15 angles, 4 presses, 48 glyphs, 24 continuations and the sampler photograph OK');
    await page.close();
  }
  for(const edition of ['reader','reader-en']){
    const page=await browser.newPage({viewport:{width:1280,height:720},offline:true});
    await page.goto(new URL('../.renders/sonnet-'+edition+'.html?studio',import.meta.url).href);
    const states=await page.evaluate(async()=>{
      await window.sonnetDirectorFrame(0);
      const marks=Object.fromEntries(window.sonnetChapters().map(m=>[m.id,m.ms]));
      const start=marks['outer-ring'],end=marks['fifteen-marks'];
      const states=[];
      for(const t of [.94,.05,.68,.94,1.05,.94]){
        await window.sonnetDirectorFrame(start+(end-start)*t,true);
        const button=document.querySelector('#art-layer');
        states.push([document.querySelector('#trace').value,button.getAttribute('aria-pressed'),
          button.textContent,button.getBoundingClientRect().width]);
      }
      return states;
    });
    assert.deepEqual(states[0].slice(0,2),['15','true']);
    assert.equal(states[1][1],'false');
    assert.deepEqual(states[0],states[3]);
    assert.deepEqual(states[0],states[5]);
    console.log(edition,'painting overlay matches across studio seeks');
    await page.close();
  }
}finally{await browser.close()}
