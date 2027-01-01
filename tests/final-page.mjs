import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const uri='http://127.0.0.1:'+(process.argv[2]||4397)+'/openai-a-sonnet-for-another-machine/';
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try{
  for(const [route,width,height] of [['short/',960,600],['en/short/',320,568],['',1366,768],['en/',390,844]]){
    const page=await browser.newPage({viewport:{width,height}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.goto(uri+route+'#nine-minutes~3972');
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.nm-notes')).opacity==='1');
    const setup=await page.evaluate(()=>{
      const root=document.querySelector('#nine-minutes');
      const notes=root.querySelector('.nm-notes');
      const lines=[...notes.querySelectorAll('p')];
      return {
        order:root.nextElementSibling.id,
        lines:document.querySelectorAll('#fourteen li a').length,
        type:new Set(lines.map(line=>getComputedStyle(line).font+' '+getComputedStyle(line).color)).size,
        note:notes.firstElementChild.tagName,
        paragraphs:lines.length,
        words:root.querySelector('blockquote div').textContent,
        visible:lines.at(-1).getBoundingClientRect().bottom<innerHeight,
        unique:document.querySelectorAll('#five-stitches').length
      };
    });
    assert.deepEqual(setup,{order:'fourteen',lines:14,type:1,note:'P',paragraphs:2,words:'Well not forever,',visible:true,unique:1});
    const sample=async(selector,t)=>{
      await page.locator(selector).evaluate((root,t)=>{
        scrollBy({top:root.getBoundingClientRect().top+(root.offsetHeight-innerHeight)*t,behavior:'instant'});
      },t);
      await page.waitForTimeout(215);
      return page.evaluate(()=>{
        const opacity=s=>Number(getComputedStyle(document.querySelector(s)).opacity);
        const turn=document.querySelector('.nm-verso');
        const dress=document.querySelector('.sp-annotation').getBoundingClientRect();
        return {end:opacity('.nm-ending'),prefix:opacity('.nm-ending span'),notes:opacity('.nm-notes'),
          volume:document.querySelector('#score-audio').volume,turn:getComputedStyle(turn).display!=='none',
          revision:opacity('.sp-verse .sp-final'),fits:dress.bottom<=innerHeight+1&&dress.top>=0};
      });
    };
    const chapter='#nine-minutes';
    await page.mouse.click(38,57);
    const word=await sample(chapter,.74);
    assert.equal(word.end,1);
    assert.equal(word.prefix,0);
    const last=await sample(chapter,.97);
    assert.equal(last.prefix,1);
    assert.equal(last.volume,0);
    const fold=await sample(chapter,1.09);
    assert.ok(fold.turn,'Missing fold '+route);
    const rewind=await sample(chapter,.42);
    assert.ok(!rewind.turn&&rewind.volume>0&&rewind.notes===1);
    const sleeve='[data-motion=sleeves]';
    await sample(sleeve,.1);
    await page.waitForFunction(()=>document.querySelector('[data-motion=sleeves]').style.getPropertyValue('--sp-revision')==='0');
    const revision=await sample(sleeve,.67);
    assert.ok(revision.fits,'Clipped annotation '+route);
    assert.equal(revision.revision,1);
    assert.equal((await sample(sleeve,.11)).revision,0);
    assert.deepEqual(errors,[]);
    console.log(route||'zh-Hans',width,'dress, private reply, silence and reverse paper turn OK');
    await page.close();
  }
}finally{await browser.close()}
