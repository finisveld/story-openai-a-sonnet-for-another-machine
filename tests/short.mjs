import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const entry=process.argv[2] || pathToFileURL(resolve('.renders/sonnet-reader.html')).href;
const browser=await chromium.launch(process.env.BROWSER_PATH ? {executablePath:process.env.BROWSER_PATH} : {channel:'chrome'});
const failures=[];
async function ready(page){
  await page.waitForLoadState();
  await page.evaluate(async()=>{
    await document.fonts.ready;
    for(let n=0;n<4;n++)await new Promise(requestAnimationFrame);
  });
}
async function load(width,height,options={}){
  const page=await browser.newPage({viewport:{width,height},...options});
  page.setDefaultTimeout(4000);
  page.setDefaultNavigationTimeout(30000);
  page.on('pageerror',error=>failures.push(error.message));
  page.on('request',r=>{
    const u=new URL(r.url());
    if(u.protocol!=='data:' && u.origin!==new URL(entry).origin)failures.push(r.url());
  });
  return page;
}
async function inspect(page,lang,enabled=true){
  if(enabled)await ready(page);
  else await page.waitForLoadState();
  assert.equal(await page.locator('html').getAttribute('lang'),lang);
  assert.equal(await page.locator('h1').count(),1);
  assert.equal(await page.locator('html').evaluate(el=>el.scrollWidth<=innerWidth+1),true);
  assert.equal(await page.locator('a[href^="#"]').evaluateAll(list=>list.every(a=>document.getElementById(a.hash.slice(1)))),true);
  assert.ok(await page.locator('#year-77').isVisible());
}
try {
  for(const [width,height] of [[320,568],[390,844],[768,1024],[1280,720]]){
    const p=await load(width,height);
    await p.goto(entry);
    await ready(p);
    await p.click('#settings');await p.click('#editions');await p.click('#cut');
    await inspect(p,'zh-Hans');
    await p.click('#settings');
    await p.click('#languages');await p.click('#language');
    await inspect(p,'en');
    assert.ok(await p.evaluate(()=>['.composition','.letter-inside','.title-core','.post-wrap'].every(s=>document.querySelector(s).getBoundingClientRect().height<=innerHeight+1)));
    await p.evaluate(()=>document.querySelector('#envelope').scrollIntoView());
    await ready(p);
    await p.mouse.wheel(0,92);
    await p.waitForFunction(()=>!document.querySelector('.mail').inert);
    await p.click('#settings');
    await p.click('#languages');await p.click('#language');
    await inspect(p,'zh-Hans');
    assert.equal(new URL(p.url()).hash,'#paper-letter');
    assert.equal(await p.locator('.mail').evaluate(el=>el.inert),false);
    await p.evaluate(()=>{
      const a=document.getElementById('year-77').getBoundingClientRect().top;
      const b=document.getElementById('calendar').getBoundingClientRect().top;
      scrollBy(0,a+.41*(b-a));
    });
    await ready(p);
    await p.click('#settings');
    await p.click('#languages');await p.click('#language');
    await inspect(p,'en');
    assert.match(p.url(),/#year-77~4\d{3}$/);
    const relative=await p.evaluate(()=>{
      const a=document.getElementById('year-77').getBoundingClientRect().top;
      return -a/(document.getElementById('calendar').getBoundingClientRect().top-a);
    });
    assert.ok(Math.abs(relative-.41)<.003,'Cues must survive translation: '+relative);
    await p.locator('footer nav a').last().click();
    await ready(p);
    await inspect(p,'en');
    assert.equal(await p.locator('#register').getAttribute('data-edition'),'long');
    await p.close();
    console.log('Turn, switch and return:',width,height);
  }
  for(const options of [{javaScriptEnabled:false},{reducedMotion:'reduce'}]){
    const p=await load(390,844,options);
    await p.goto(entry);
    await p.click('footer a[lang=en]');
    await inspect(p,'en',options.javaScriptEnabled);
    assert.equal(await p.locator('.mail').isVisible(),true);
    assert.equal(await p.locator('.calendar-trip').isVisible(),false);
    if(options.javaScriptEnabled===false)await p.click('.plain-language');
    else {await p.click('#settings');await p.click('#languages');await p.click('#language');}
    await inspect(p,'zh-Hans',options.javaScriptEnabled);
    await p.close();
  }
  assert.deepEqual(failures,[]);
  console.log('Both languages readable without motion or JavaScript.');
} finally {await browser.close()}
