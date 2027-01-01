// Verify a running loopback deployment against an unpacked candidate.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';

const dir=resolve(process.argv[2]||'dist');
const copies=resolve(process.argv[3]||'.renders');
const port=Number(process.argv[4]||4397);
assert.ok(Number.isInteger(port) && port>0 && port<=65535);
const base='http://127.0.0.1:'+port+'/openai-a-sonnet-for-another-machine/';
const {chapters}=JSON.parse(readFileSync(resolve(copies,'preflight.json'),'utf8'));
assert.equal(chapters.length,9);
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const issues=[];
async function enter(path,id,mobile) {
  const url=base+path+'#'+id;
  const page=await browser.newPage({
    viewport:mobile?{width:375,height:740}:{width:1280,height:720},
    isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'
  });
  try {
    page.on('pageerror',e=>issues.push({url,message:e.message}));
    page.on('response',r=>{if(r.status()>=400)issues.push({url,status:r.status(),file:r.url().slice(0,150)})});
    page.on('console',m=>{if(m.text().includes('Could not load scene controls'))issues.push({url,message:m.text().slice(0,150)})});
    await page.route('**/*',route=>{
      const target=route.request().url();
      if(target.startsWith(base))return route.continue();
      issues.push({url,outOfScope:target.slice(0,150)});
      return route.abort();
    });
    const response=await page.goto(url,{timeout:90000});
    assert.equal(response.status(),200,url);
    const file=resolve(dir,'.'+new URL(url).pathname+'index.html');
    assert.ok((await response.body()).equals(readFileSync(file)),'Different page served for '+url);
    await page.waitForSelector('html.enhanced');
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForFunction(id=>{
      const el=document.getElementById(id);
      if (!el) return false;
      const {top,bottom}=el.getBoundingClientRect();
      return top<innerHeight && bottom>0;
    },id,{timeout:8000});
    const result=await page.evaluate(async id=>{
      for(let n=0;n<5;n++)await new Promise(requestAnimationFrame);
      const {top,bottom}=document.getElementById(id).getBoundingClientRect();
      return {top,bottom,height:innerHeight,lang:document.documentElement.lang,hash:location.hash,
        overflow:document.documentElement.scrollWidth-innerWidth,gear:!!document.getElementById('settings'),
        capture:typeof window.sonnetDirectorFrame==='function'};
    },id);
    assert.equal(result.lang,path.startsWith('en/')?'en':'zh-Hans',url);
    assert.equal(result.hash,'#'+id,url);
    assert.ok(result.top<result.height && result.bottom>0,url+' moved after layout');
    assert.ok(result.overflow<=1 && result.gear && !result.capture,url);
    if(id==='reply') {
      const letter=await page.locator('.letter').evaluate(el=>{
        const phrase=el.querySelector('#given').getBoundingClientRect();
        return !el.inert&&Number(getComputedStyle(el).opacity)>.99&&phrase.top>=0&&phrase.bottom<=innerHeight;
      });
      assert.ok(letter,url+' must open on the visible second leaf');
    }
    console.log(path||'zh',id,mobile?'phone':'desktop',Math.round(result.top),'px');
  } finally {await page.close()}
}
try {
  for(const [english,prefix] of [[false,''],[true,'en/']]) {
    for(const [i,{id}] of chapters.entries())await enter(prefix,id,Boolean(i%2)!==english);
    await enter(prefix,'reply',english);
    await enter(prefix+'short/','reply',!english);
    await enter(prefix,'wedding-rings',true);
    await enter(prefix,'sources',false);
    await enter(prefix+'short/','year-77',true);
    await enter(prefix+'short/','sources',false);
  }
  assert.deepEqual(issues,[]);
} finally {await browser.close()}
