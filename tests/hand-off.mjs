import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try{
  for(const [suffix,width,height] of [['',1280,720],['-en',320,568]]){
    const p=await browser.newPage({viewport:{width,height},offline:true});
    p.setDefaultTimeout(5000);
    p.setDefaultNavigationTimeout(30000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(pathToFileURL(resolve('.renders/sonnet-reader'+suffix+'.html')).href);
    await p.evaluate(()=>document.fonts.ready);
    const move=async(selector,fraction=0)=>{
      await p.locator(selector).evaluate((el,f)=>{
        const {top,height}=el.getBoundingClientRect();
        scrollBy({top:top+f*(height-innerHeight),behavior:'instant'});
      },fraction);
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
    };
    await move('[data-motion="rooms"]',.75);
    const alias=p.locator('[data-lr-alias]');
    await p.locator('[data-lr-window="15"]').click();
    assert.equal(await alias.textContent(),'玉 · Jade');
    await p.locator('[data-lr-window="16"]').click();
    assert.equal(await alias.textContent(),'點 · Ink');
    await move('[data-motion="rooms"]',.92);
    assert.equal(await alias.isVisible(),false);
    await move('[data-glass-trace]',.42);
    const cells=p.locator('[data-trace-cell]');
    assert.equal(await cells.count(),8);
    for(const index of [0,1,2,3,7,6,5,4]){
      const cell=cells.nth(index);
      await cell.click();
      assert.equal(await cell.getAttribute('aria-pressed'),'true');
      const glass=await p.locator('.trace-lens-glass').boundingBox();
      assert.ok(glass && glass.width > 0 && glass.height > 0, 'missing lens');
      assert.ok(Math.abs(glass.width-glass.height)<1,'distorted lens at '+width);
      const box=await cell.boundingBox();
      for (const [axis,size] of [['x','width'],['y','height']]){
        const delta=(box[axis]+box[size]/2)-(glass[axis]+glass[size]/2);
        assert.ok(Math.abs(delta)<1,'lens off by '+delta+' on '+axis+' for cell '+index+' at '+width);
      }
    }
    await move('.postal-stage',.5);
    const letter=p.locator('.post-block').nth(1);
    await letter.click();
    assert.ok(await letter.evaluate(el=>el.classList.contains('chosen')));
    assert.ok(await p.locator('.stationary-mail rect').nth(1).evaluate(el=>el.classList.contains('chosen')));
    const stage='[data-motion="slate"]';
    const button=k=>p.locator(stage+' [data-ps-action="'+k+'"]');
    await move(stage,.96);
    for(const key of ['serial','batch','4'])await button(key).click();
    if(await button('reset').isEnabled())await button('reset').click();
    for(let i=0;i<4;i++)await button('send').click();
    await button('tick').click();
    for(let i=0;i<4;i++)await button('send').click();
    await move('[data-motion="herbarium"]',.3);
    const find=p.locator('[data-ph-find]');
    await find.click();
    const leaf=p.locator('[data-ph-yours]');
    assert.equal(await leaf.count(),1);
    assert.equal(await leaf.evaluate(el=>el.closest('[data-ph-bough]').dataset.phBough),'0');
    assert.equal(await leaf.evaluate(el=>el.closest('[data-ph-spray]').dataset.phSpray),'4');
    assert.ok(await leaf.isVisible());
    await leaf.locator('path').first().click();
    const slip=p.locator('dialog.leaf-slip[open]');
    assert.equal(await slip.locator('li').count(),2);
    assert.equal(await slip.locator('[data-ls-pin="in"]').count(),4);
    assert.equal(await slip.locator('[data-ls-pin="out"]').count(),4);
    await p.keyboard.press('Escape');
    await slip.waitFor({state:'hidden'});
    await p.locator('[data-ph-bough="3"] [data-ph-spray="4"] [data-ph-leaf]').first().evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true})));
    assert.equal(await slip.locator('li').count(),5);
    await slip.locator('[data-ls-next]').click();
    assert.match(await slip.locator('[data-ls-count]').textContent(),/2.*35/);
    await slip.locator('[data-ls-close]').click();
    assert.equal(await p.locator('[data-ls-current]').count(),0);
    assert.equal(await leaf.count(),1);
    await move('.dictionary-art',.5);
    const book=p.locator('.dictionary-art svg');
    const {x,y,width:w,height:h}=await book.boundingBox();
    await p.mouse.click(x+w*.2,y+h*.28);
    const early=Number(await p.locator('#word-total').textContent());
    assert.ok(early>0&&early<313);
    await p.mouse.click(x+w*.8,y+h*.99);
    assert.equal(await p.locator('#word-total').textContent(),'626');
    await move('.bilingual-study',.5);
    const field=p.locator('.bilingual-study img');
    await field.evaluate(el=>el.decode());
    const rect=await field.boundingBox();
    await p.mouse.click(rect.x+rect.width*.05,rect.y+rect.height*.2625);
    assert.equal(await p.locator('.grid-readings button:first-child').getAttribute('aria-pressed'),'true');
    assert.equal(await p.locator('#loupe').evaluate(el=>el.open),false);
    await p.mouse.click(rect.x+rect.width*.82,rect.y+rect.height*.55);
    assert.equal(await p.locator('#loupe').evaluate(el=>el.open),true);
    await p.keyboard.press('Escape');
    assert.deepEqual(errors,[]);
    console.log(width,'window names, lens, two beats → fifth tree, 626 entries, diagonal reading and zoom OK');
    await p.close();
  }
}finally{await browser.close()}
