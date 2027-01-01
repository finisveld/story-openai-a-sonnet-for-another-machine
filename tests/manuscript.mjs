import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {manuscript} from '../src/manuscript/edition.mjs';

const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const errors=[];
const root='/openai-a-sonnet-for-another-machine/';
const host=process.argv[2];
const folder='.renders';
const stable=page=>page.evaluate(async()=>{
  await document.fonts.ready;
  for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
});
try{
  for(const en of [false,true])for(const short of [false,true]){
    const lang=en?'en':'zh-Hans';
    const stem='sonnet-'+(short?'short':'reader')+(en?'-en':'');
    const url=host?host+root+(en?'en/':'')+(short?'short/':''):pathToFileURL(resolve(folder,stem+'.html')).href;
    const viewport=short?{width:en?320:390,height:740}:{width:1366,height:820};
    const page=await browser.newPage({viewport,hasTouch:short});
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>errors.push(e.message));
    const press=selector=>short?page.tap(selector):page.click(selector);
    await page.goto(url+'#five-stitches');
    await stable(page);
    await press('#settings');
    if(en)await press('#open-book');
    await press(en?'#read-manuscript':'#manuscript');
    await page.waitForSelector('article#five-stitches');
    await stable(page);
    assert.equal(new URL(page.url()).hash,'#five-stitches');
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const {pages}=manuscript(en,short);
    assert.deepEqual(await page.locator('article').evaluateAll(nodes=>nodes.map(node=>({
      id:node.id,voice:[...node.querySelectorAll('.narration p')].map(p=>p.textContent)
    }))),pages.map(({id,voice})=>({id,voice})));
    assert.equal(await page.locator('#three-minutes time').count(),9);
    assert.equal(await page.locator('#fourteen li').count(),14);
    assert.match(await page.getAttribute('#back-to-reader','href'),/#five-stitches(~\d+)?$/);
    if(process.env.STORY_SCREENSHOTS){
      await page.screenshot({path:resolve(process.env.STORY_SCREENSHOTS,stem+'.png')});
    }
    const staticPage=await browser.newPage({javaScriptEnabled:false,viewport});
    await staticPage.goto(page.url());
    assert.equal(await staticPage.locator('article').count(),pages.length);
    assert.equal(await staticPage.locator('#five-stitches .narration p').first().isVisible(),true);
    assert.equal(await staticPage.locator('#continuous').isVisible(),false);
    await staticPage.close();
    await press('#continuous');
    assert.equal(await page.locator('.screen:visible').count(),0);
    await press('#translation');
    await page.waitForSelector('body.continuous');
    await stable(page);
    assert.equal(new URL(page.url()).hash,'#five-stitches');
    assert.equal(await page.locator('html').getAttribute('lang'),en?'zh-Hans':'en');
    await press('#current-cut');
    await press('#other-cut');
    await page.waitForSelector('html[data-length="'+(short?'long':'short')+'"]');
    await stable(page);
    assert.equal(new URL(page.url()).hash,'#five-stitches');
    await press('#back-to-reader');
    await page.waitForSelector('html.enhanced');
    await stable(page);
    assert.ok(Math.abs(await page.locator('#five-stitches').evaluate(el=>el.getBoundingClientRect().top))<2);
    assert.equal(await page.getAttribute('#director','aria-pressed'),'false');
    await page.close();
    console.log(stem,pages.length,'scenes checked');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
