import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const scenes=[
  ['address','.rp-tag',3],['petition','[data-option]',3],
  ['glosses','.mf-tab',4],['initials','[data-initial]',2],
  ['stitch','[data-stitch]',2],['rendezvous','[data-meet]',14]
];
try {
  for (const [edition,width,height] of [['reader',1280,720],['reader-en',320,568],['reader',568,320]]) {
    const p=await browser.newPage({viewport:{width,height},offline:true,hasTouch:true});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(5000);
    p.setDefaultNavigationTimeout(30000);
    const find=sel=>p.locator(sel);
    const ready=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
    const go=async(sel,t=0)=>{
      await find(sel).evaluate((el,t)=>{
        const r=el.getBoundingClientRect();
        scrollBy({top:r.top+t*Math.max(0,r.height-innerHeight),behavior:'instant'});
      },t);
      await ready();
    };
    await p.goto(pathToFileURL(resolve('.renders/sonnet-'+edition+'.html')).href);
    await p.evaluate(()=>document.fonts.ready);
    await ready();
    const moving=await find('html').evaluate(el=>el.classList.contains('moving'));
    const lines=await find('#register nav a').evaluateAll(links=>links.map(a=>a.hash.slice(1)));
    assert.deepEqual(lines.slice(lines.indexOf('missing-thread'),lines.indexOf('translations')),[
      'missing-thread','same-address','dear-clothes','three-replies','three-minutes','heard','two-desks','fourth-answer']);
    assert.equal(await find('.mail-seal').count(),2);
    for (const [scene,key,count] of scenes){
      const root='[data-motion="'+scene+'"]';
      await go(root,.35);
      const choices=find(root+' '+key);
      assert.equal(await choices.count(),count);
      for(let i=0;i<count;i++){
        const button=choices.nth(i);
        await button.click();
        assert.equal(await button.getAttribute('aria-pressed'),'true',scene+' '+i);
        if(scene==='rendezvous'){
          assert.equal(await find('[data-meet-year]').textContent(),await button.getAttribute('data-meet'));
          assert.equal(await find('[data-meet-name]').textContent(),await button.getAttribute('data-recipient'));
        }
      }
      if(scene==='address'){
        for (const i of [0,1,2]){
          const hit=find('[data-rp-pick="'+i+'"]');
          await hit.tap();
          assert.equal(await choices.nth(i).getAttribute('aria-pressed'),'true','mailbox tap '+i);
          await find(root).evaluate(async el=>{await Promise.allSettled(el.querySelector('.rp-press').getAnimations({subtree:true}).map(a=>a.finished));});
        }
      }
      if(moving){
        await go(root,0);
        assert.equal(await choices.first().getAttribute('aria-pressed'),'true','rewind '+scene);
        await go(root,1);
        const last=scene==='rendezvous'?8:count-1;
        assert.equal(await choices.nth(last).getAttribute('aria-pressed'),'true','end '+scene);
      }
    }
    assert.deepEqual(await find('[data-stitch] span').allTextContents(),['衣春梳秋雪成將春','穿春梳秋雪成將春']);
    assert.deepEqual(await find('.sp-verse b').allTextContents(),['愛你又一年','愛你又千年']);
    assert.equal(await find('.sp-word,[data-sp-part]').count(),0);
    const sleeves='[data-motion=sleeves]';
    if(moving){
      const zoom=()=>find('.sp-camera').evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).a);
      await go(sleeves,.62);assert.ok((await zoom())>1.66);
      await go(sleeves,1);assert.ok((await zoom())<1.001);
      await go(sleeves,.62);assert.ok((await zoom())>1.66);
      await go(sleeves,0);assert.ok((await zoom())<1.001);
    }
    await go('.bilingual-study');
    await find('.grid-readings button').nth(1).click();
    assert.equal(await find('[data-stitch="1"]').getAttribute('data-evidence'),'B375');
    assert.equal(await find('[data-stitch="0"]').getAttribute('data-evidence'),'B371 B372');
    assert.deepEqual(await find('[data-stitch] small').allTextContents(),edition==='reader'?
      ['方格、图注和程序输出','Darwin 的工作日志']:['Grid, caption and program','Darwin’s work log']);
    const first=await find('.bilingual-study a i').nth(8).evaluate(el=>[el.style.left,el.style.top,el.style.opacity].map(parseFloat));
    assert.ok(first[0]>37 && first[1]<27 && first[2]===1);
    for(const id of ['five-stitches','fourth-photograph','other-side']){
      // Seek the actual plate. The preceding copy can still cover the
      // image while it enters through the pinned paper fold.
      if(moving&&id==='five-stitches')await go(sleeves,.18);
      else await go('#'+id);
      const img=find('#'+id+' .original img');
      await img.scrollIntoViewIfNeeded();
      await img.evaluate(el=>el.decode());
      await img.click();
      await find('#loupe[open]').waitFor();
      await p.keyboard.press('Escape');
    }
    if(moving){
      await go('.chronicle',.2);
      for(const i of [2,1,5,8,4,6,7,3,0]){
        const point=find('.arrival').nth(i).locator('circle').first();
        const box=await point.boundingBox();
        await p.mouse.click(box.x+box.width/2,box.y+box.height/2);
        await ready();
        assert.equal(await find('.journal li.current').getAttribute('data-sec'),
          await find('.journal li').nth(i).getAttribute('data-sec'),width+'px, timeline mark '+i);
      }
      await go('.lake-reel');
      const drag=async dx=>{
        const {x,y,width:w,height:h}=await find('.lake-stage figure:not([inert]) img').boundingBox();
        const a=x+w*.5,b=y+h*.5;
        await p.mouse.move(a,b);
        await p.mouse.down();
        await p.mouse.move(a+dx,b+3,{steps:5});
        await p.mouse.up();
        await ready();
        assert.equal(await find('#loupe').evaluate(el=>el.open),false);
      };
      for(const [dx,i] of [[-15,0],[95,0],[-105,1],[-105,2],[-105,3],[-105,3],[110,2]]){
        await drag(dx);
        assert.equal(await find('.lake-stage figure').nth(i).evaluate(el=>el.inert),false,'swipe '+dx+' to '+i);
      }
      await find('.lake-stage figure:not([inert]) img').click();
      await find('#loupe[open]').waitFor();
      await p.keyboard.press('Escape');
    }
    if(width===320){
      const sleeves='[data-motion="sleeves"]';
      for(const [w,h,animated] of [[568,320,false],[320,568,true]]){
        await go(sleeves,.1);

        await p.setViewportSize({width:w,height:h});
        await p.waitForFunction(expected=>document.documentElement.classList.contains('moving')===expected,animated);
        await ready();
        await go(sleeves,0);
        const bounds=await find('.sp-annotation').boundingBox();
        assert.ok(bounds.width>0&&bounds.x>=0&&bounds.x+bounds.width<=w);
        assert.equal(await find('.sp-camera').evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).a),1);
      }
    }
    assert.deepEqual(errors,[]);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    console.log(edition,width,'28 selections, variants, source plates'+(moving?', rewind, nine messages and album gesture':''),'OK');
    await p.close();
  }
}finally{await browser.close()}
