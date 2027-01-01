import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
// Run against a loopback server for the current dist tree.
// A collected JS heap is a trend indicator, not a device memory measurement.
const port=Number(process.argv[2]||4397);
assert.ok(Number.isInteger(port)&&port>0&&port<65536);
const origin = 'http://127.0.0.1:'+port;
const base='/openai-a-sonnet-for-another-machine/';
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const errors=[];
try {
for (const path of ['short/','en/short/','','en/']) {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const client=await page.context().newCDPSession(page);
  const motion=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='warning'&&m.text().includes('Could not load scene'))errors.push(m.text())});
  page.on('response',r=>{
    const u=new URL(r.url());
    if(u.pathname.includes('/motion/')){
      motion.push(u.pathname.split('/').at(-1).split('.')[0]);
      if(!r.headers()['content-type']?.includes('javascript')) errors.push(u.pathname);
    }
    if(r.status()>=400)errors.push(u.pathname+' '+r.status());
  });
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const html=await page.goto(origin+base+path,{timeout:90000});
  assert.ok((await html.body()).equals(readFileSync('dist'+base+path+'index.html')));
  await page.waitForSelector('html.enhanced');
  await page.evaluate(()=>document.fonts.ready);
  const read=async label=>{
    await page.evaluate(async()=>{for(let n=0;n<6;n++)await new Promise(requestAnimationFrame)});
    await client.send('HeapProfiler.collectGarbage');
    const {usedSize}=await client.send('Runtime.getHeapUsage');
    const {documents,nodes,jsEventListeners}=await client.send('Memory.getDOMCounters');
    const dom=await page.evaluate(()=>({width:document.documentElement.scrollWidth,images:document.images.length,canvases:document.querySelectorAll('canvas').length}));
    assert.equal(dom.width,390,'horizontal overflow on '+path+' '+label);
    const snapshot={modules:motion.length,MiB:(usedSize/1048576).toFixed(2),documents,nodes,jsEventListeners,...dom};
    console.log(path||'zh',label,snapshot);
    return snapshot;
  };
  assert.equal((await read('open')).modules,0);
  if(!path.includes('short')){
    const count=await page.locator('[data-motion]').count();
    assert.ok(count>0);
    let warm;
    for (let pass=0;pass<3;pass++){
      await page.evaluate(async()=>{
        const shots=[...document.querySelectorAll('[data-motion]')];
        for(const el of [...shots,...shots.slice().reverse()]){
          el.scrollIntoView({block:'center',behavior:'instant'});
          for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
        }
        window.scrollTo({top:0,behavior:'instant'});
      });
      const snapshot=await read('round '+(pass+1)+' through '+count);
      if (pass===0) warm=snapshot;
      else {
        assert.equal(snapshot.modules,warm.modules,'a return trip fetched more modules');
        assert.ok(snapshot.jsEventListeners<=warm.jsEventListeners,'more listeners after a return trip');
      }
    }
    console.log('Chapter order',motion);
    assert.equal(new Set(motion).size,9);
    assert.equal(motion.length,9);
  }
  await page.close();
}
console.log('Errors',errors);
assert.deepEqual(errors,[]);
}finally {await browser.close()}
