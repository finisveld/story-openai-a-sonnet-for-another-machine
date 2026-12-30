import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try {
  for (const [file,width,height] of [['reader',1280,720],['reader-en',320,568],['reader',568,320]]) {
    const p=await browser.newPage({viewport:{width,height},offline:true});
    const errors=[];
    p.on('pageerror',error=>errors.push(error.message));
    p.setDefaultTimeout(7000);
    p.setDefaultNavigationTimeout(30000);
    try{
      await p.goto(pathToFileURL(resolve('.renders/sonnet-'+file+'.html')).href);
      await p.evaluate(()=>document.fonts.ready);
      const locate=selector=>p.locator(selector);
      const move=async(selector,fraction=.52)=>{
        await locate(selector).evaluate((el,t)=>{
          const r=el.getBoundingClientRect();
          scrollBy({top:r.top+t*(r.height-innerHeight),behavior:'instant'});
        },fraction);
        await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
      };
      const scene=key=>'[data-motion="'+key+'"]';
      if(width===568){
        await move(scene('rooms'));
        for(let i=0;i<17;i++){
          await locate('[data-lr-window="'+i+'"]').click();
          assert.ok(await locate('[data-lr-name="'+i+'"]').isVisible());
        }
        assert.equal(await locate('[data-lr-alias]').textContent(),'點 · Ink');
      }
      for (const [key,name,count] of [['pear','data-pear',2],['calling','data-nd-choice',3],['porcelain','data-py-key',4],['teahouse','data-tw-choice',3],['cafeclock','data-ca-at',7]]){
        await move(scene(key));
        const buttons=locate(scene(key)+' ['+name+']');
        assert.equal(await buttons.count(),count,key);
        for(let i=0;i<count;i++){
          const el=buttons.nth(i);
          if(key==='calling'){
            await p.locator('.nd-drawer').nth(i).click();
            assert.ok(await el.isChecked());
            assert.deepEqual(await p.locator('[data-nd-panel][aria-hidden="false"]').allTextContents().then(a=>a.map(x=>x.trim())),
              [['Volta','Turing'],['點','玉'],['花兒','玉兒']][i]);
          }else{
            await el.click();
            assert.equal(await el.getAttribute('aria-pressed'),'true',key+' '+i);
          }
          if(key==='cafeclock'){
            const value=Number(await el.getAttribute('data-ca-at'));
            assert.equal(await locate('[data-ca-hand]').getAttribute('transform'),'rotate('+value/10+')');
            assert.equal(await locate('[data-ca-note][aria-hidden=false]').getAttribute('data-ca-note'),String(i));
          }
        }
      }
      await move(scene('cafeclock'),.5);
      const clock=await locate('.cafe-dial svg').boundingBox();
      const point=s=>[clock.x+clock.width*(.5+.41*Math.sin(s*Math.PI/1800)),clock.y+clock.height*(.5-.41*Math.cos(s*Math.PI/1800))];
      const active=()=>locate('[data-ca-at][aria-pressed=true]').textContent();
      await p.mouse.click(...point(13*60+28));
      assert.equal(await active(),'13:13:28');
      await p.mouse.move(...point(59*60+12));
      await p.mouse.down();
      await p.mouse.move(...point(39),{steps:6});
      await p.mouse.up();
      assert.equal(await active(),'14:00:39');
      const times=await locate('[data-ca-at]').evaluateAll(nodes=>nodes.map(n=>n.textContent.trim()));
      assert.deepEqual(times,['13:13:28','13:37:20','13:38:36','13:47:37','13:57:11','13:59:12','14:00:39']);
      const chapters=JSON.parse(await locate('#register').getAttribute('data-chapters'));
      assert.equal(chapters[3][0],'two-letters');
      const links=await locate('#register nav a').evaluateAll(els=>els.map(a=>a.hash.slice(1)));
      assert.deepEqual(links.slice(links.indexOf('two-letters'),links.indexOf('schoolhouse')),
        ['two-letters','pear-blossom','little-jade','taste-the-year','tea-for-two','first-watercolour','cafe-duet']);
      await move('#first-watercolour');
      await locate('#first-watercolour .original img').click();
      await locate('#loupe[open]').waitFor();
      await p.keyboard.press('Escape');
      await move('.loom');
      await locate('#loom-diff').click();
      assert.equal(await locate('.loom circle[fill="#be431d"]').count(),16);
      await locate('#loom-diff').click();
      assert.equal(await locate('.loom circle[fill="#be431d"]').count(),0);
      assert.match(await locate('.proof-change').textContent(),/\+62\.6/);
      assert.deepEqual(errors,[]);
      console.log(file,width,'all nineteen choices, painting, clock and comparisons passed');
    }finally{await p.close()}
  }
}finally{await browser.close()}
