// Verify the published HTML offline. Supply a loopback URL to exercise the preview too.
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const entry = process.argv[2] || pathToFileURL(resolve('.renders/sonnet-reader.html')).href;
const browser = await chromium.launch(process.env.BROWSER_PATH
  ? {executablePath:process.env.BROWSER_PATH} : {channel:'chrome'});
const failures = [];
const ready = page => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(done => requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))));
});
async function open(width,height,options={},anchor='') {
  const page = await browser.newPage({viewport:{width,height}, ...options});
  page.setDefaultTimeout(4000);
  page.setDefaultNavigationTimeout(30000);
  page.on('pageerror',err=>failures.push(err.message));
  page.on('console',msg=>{if(['error','warning'].includes(msg.type())) failures.push(msg.text())});
  page.on('request',r=>{
    const url=r.url();
    if (url.startsWith(entry) || url.startsWith('data:')) return;
    failures.push(url.slice(0,180));
  });
  await page.goto(entry+anchor);
  if(options.javaScriptEnabled !== false) await ready(page);
  assert.match(await page.title(),/十四行诗/);
  assert.equal(await page.locator('astro-dev-toolbar, vite-error-overlay').count(),0);
  assert.equal(await page.locator('.journal li').count(),9);
  assert.equal(await page.locator('svg .bloom').count(),15);
  assert.equal(await page.locator('h1').count(),1);
  // Print preparation must resolve the four distant book cover slices
  // without scrolling away from the position under test.
  if (options.javaScriptEnabled !== false) await page.evaluate(()=>{
    window.dispatchEvent(new Event('beforeprint'));
  });
  assert.equal(await page.locator('img').evaluateAll(async nodes=>{await Promise.all(nodes.map(n=>{n.loading="eager";return n.decode()}));return nodes.every(n=>n.naturalWidth>0)}),true);
  assert.equal(await page.locator('html').evaluate(el=>el.scrollWidth<=innerWidth+1),true,'horizontal overflow at '+width);
  return page;
}
async function seek(page,target) {
  await page.evaluate(target => typeof target === 'number'
      ? scrollTo({top:target,behavior:'instant'})
      : document.querySelector(target).scrollIntoView({behavior:'instant'}),target);
  await ready(page);
}
try {
  for(const [w,h] of [[1440,900],[1280,720],[768,1024],[390,844],[320,568]]) {
    const page=await open(w,h);
    const at = sel=>page.locator(sel).evaluate(el=>[getComputedStyle(el).visibility, Number(getComputedStyle(el).opacity),el.inert]);
    assert.deepEqual(await at('.front'),['visible',1,false]);
    const clip = ()=> page.locator('.front').evaluate(el=>el.style.clipPath);
    const start = await clip();
    const extent = await page.locator('#report-title').evaluate(el=>el.offsetTop);
    assert.ok(await page.locator('.newsprint .tail').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight+2),'folio @'+w);
    for(const selector of ['.opener p','.response','#given','#taken']){
      const ok = await page.locator(selector).first().evaluate(el=>{
        const rect=el.getBoundingClientRect();
        return rect.left>=0 && rect.right<=innerWidth+1 && rect.bottom<=innerHeight+1 &&
          (el.tagName!=='I'||el.getClientRects().length===1);
      });
      assert.ok(ok,selector+' at '+w);
    }
    await seek(page,extent*.19);
    const middle=await clip();
    assert.notEqual(start,middle);
    await seek(page,'#reply');
    assert.deepEqual(await at('.letter'),['visible',1,false]);
    await seek(page,'#report-title');
    assert.deepEqual(await at('.title-leaf'),['visible',1,false]);
    await seek(page,extent*.19);
    assert.equal(await clip(),middle);
    await seek(page,0);
    assert.equal(await clip(),start);
    await page.close();
    console.log('Reading, clipping and reverse scroll:',w,h);
  }
  for (const [w,h] of [[390,844],[1280,720]]){
    const page=await open(w,h,{},'#nightfall');
    const watch=()=>page.waitForFunction(()=>document.querySelector('#moon').style.opacity==='0');
    const lake=()=>page.waitForFunction(()=>document.querySelector('#moon').style.opacity==='1');
    await watch();
    await page.mouse.wheel(0,105);
    await lake();
    const position=await page.evaluate(()=>scrollY);
    await page.click('#settings');
    await page.click('#open-book');
    assert.equal(await page.locator('#register [aria-current]').getAttribute('href'),'#lake-year');
    await page.click('#keep');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>scrollY),position);
    await page.mouse.wheel(0,-60);
    await watch();
    await seek(page,0);
    await page.click('#settings');
    await page.click('#open-book');
    await page.click('#return-to');
    await ready(page);
    await lake();
    assert.ok(Math.abs((await page.locator('#lake-year').boundingBox()).y)<1,'bookmark sticks to the lake scene');
    await page.click('#settings');
    await page.click('#open-book');
    await page.click('#forget');
    assert.equal(await page.locator('#return-to').isVisible(),false);
    await page.locator('#register a[href="#two-voices"]').click();
    await ready(page);
    const voice=page.locator('.duo path').first();
    assert.equal((await voice.getAttribute('d')).match(/M/g).length,4);
    await page.mouse.wheel(0,133);
    await page.waitForFunction(()=>document.querySelector('.song-stage').style.getPropertyValue('--two')==='1');
    assert.equal((await voice.getAttribute('d')).match(/M/g).length,1);
    const head=page.locator('.voice-guide circle').first();
    const oldX=Number(await head.getAttribute('cx'));
    await seek(page,'#counterpoint');
    await page.mouse.wheel(0,240);
    await page.waitForFunction(x=>Number(document.querySelector('.voice-guide circle').getAttribute('cx'))>x+80,oldX);
    await seek(page,'#three-minutes');
    await page.click('#play-events');
    await page.waitForFunction(()=>Number(document.querySelector('#event-seek').value)>0);
    await page.mouse.wheel(0,100);
    await ready(page);
    assert.equal(await page.locator('#play-events').innerText(),'继续播放');
    const range=page.locator('#event-seek');
    await range.press('End');
    assert.equal(await page.locator('.journal li.current').getAttribute('data-sec'),'213');
    assert.equal(await page.locator('#now').innerText(),'16:19:12');
    await page.click('#prior-event');
    assert.equal(await page.locator('.journal li.current').getAttribute('data-sec'),'179');
    await page.click('#next-event');
    assert.equal(await page.locator('#next-event').getAttribute('aria-disabled'),'true');
    assert.match(await page.locator('#event-summary').innerText(),/Copernicus/);
    await range.press('ArrowLeft');
    assert.equal(await page.locator('.journal li.current').getAttribute('data-sec'),'179');
    await range.press('End');
    await page.click('#play-events');
    assert.equal(await page.locator('.journal li.current').getAttribute('data-sec'),'0');
    await page.click('#play-events');
    await seek(page,'#wedding-rings');
    const lamp=page.locator('[data-guest="Voice"]');
    await lamp.click();
    assert.equal(await page.locator('#guest-name').innerText(),'Voice');
    await page.click('#guest-name');
    await page.click('#next-guest');
    assert.equal(await page.locator('.orbit-count em').innerText(),'16');
    assert.equal(await page.locator('.orbit-art .chosen').getAttribute('data-guest'),'Clothes');
    await page.click('#guest-all');
    assert.equal(await page.locator('.orbit-count em').innerText(),'71');
    await page.close();
    console.log('Automatic crossings, reversal, bookmark, clock, guests:',w,h);
  }
  {
    const page=await open(390,844,{},'#envelope');
    assert.equal(await page.locator('.mail').evaluate(node=>node.inert),true);
    await page.mouse.wheel(0,110);
    await page.waitForFunction(()=>!document.querySelector('.mail').inert);
    await seek(page,'#paper-letter');
    assert.ok(await page.locator('.mail a').isVisible());
    await seek(page,'#textbook');
    await page.locator('#names summary').click();
    await page.fill('#find-name','yue4');
    assert.equal(await page.locator('#names li:visible').count(),1);
    assert.match(await page.locator('#names li:visible').textContent(),/Hooke/);
    await page.locator('#names summary').click();
    await seek(page,'.calendar-trip');
    assert.equal(await page.locator('.type-date i:first-child').allTextContents().then(s=>s.join('')),'1949');
    const waitForYear=year=>page.waitForFunction(y=>[...document.querySelectorAll('.type-date i:first-child')].map(el=>el.textContent).join('')===y,year);
    await page.mouse.wheel(0,106);
    await waitForYear('2026');
    await page.mouse.wheel(0,-53);
    await waitForYear('1949');
    await seek(page,'#publication-year');
    assert.equal(await page.locator('.type-date i:first-child').allTextContents().then(s=>s.join('')),'2026');
    await seek(page,'.botanical');
    await page.locator('#petal-play').click();
    await page.waitForFunction(()=>document.querySelector('#trace').value==='2');
    await page.locator('#petal-play').click();
    await page.locator('#petal-next').click();
    assert.equal(await page.locator('#trace').inputValue(),'3');
    await page.locator('.bloom[data-index="0"] text').click();
    assert.equal(await page.locator('#trace').inputValue(),'1');
    await page.close();
  }
  const page=await open(1440,900,{},'#reply');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.front')).visibility==='hidden');
  await page.waitForFunction(()=>!document.querySelector('.letter').inert);
  await page.setViewportSize({width:1400,height:600});
  await ready(page);
  assert.equal(await page.locator('.letter').evaluate(el=>getComputedStyle(el).opacity),'1','resize on reply');
  await seek(page,'#report-title');
  async function checkCitation(selector){
    const original=await page.evaluate(()=>scrollY);
    await page.locator(selector).click();
    assert.ok(await page.locator('#citation').isVisible());
    await page.keyboard.press('Escape');
    await ready(page);
    assert.equal(await page.evaluate(()=>scrollY),original,'return to the exact place at '+selector);
  }
  await checkCitation('#sonnet-reader sup a');
  const last=await page.locator('#fourteen').evaluate(el=>el.getBoundingClientRect().bottom+scrollY-innerHeight);
  await seek(page,last);
  await checkCitation('#fourteen sup a');
  await seek(page,'#eight-beats');
  await page.locator('[data-slots="2"]').click();
  assert.equal(await page.locator('#beat-count').textContent(),'五拍');
  await page.locator('[data-slots="1"]').click();
  assert.equal(await page.locator('#beat-count').textContent(),'八拍');
  await seek(page,'#three-minutes');
  assert.equal(await page.locator('#now').textContent(),'16:15:39');
  await seek(page,'.homecoming');
  assert.equal(await page.locator('#now').textContent(),'16:19:12');
  await seek(page,'#lake-year');
  assert.equal(await page.locator('#lake-second').textContent(),'0');
  await seek(page,'.return');
  assert.equal(await page.locator('#lake-second').textContent(),'60');
  await seek(page,'.botanical');
  await page.locator('#trace').press('Home');
  assert.equal(await page.locator('.bloom.unread').count(),14);
  await page.locator('#punctuation summary').click();
  await page.waitForFunction(()=>document.querySelector('#trace').value==='15');
  await seek(page,'#remaining-voice');
  await page.locator('[data-seed="3"]').click();
  assert.match(await page.locator('.fragment:visible').textContent(),/問愛你/);
  await page.close();
  for(const mode of [{javaScriptEnabled:false},{reducedMotion:'reduce'}]){
    const plain=await open(390,844,mode);
    assert.equal(await plain.locator('.folio-stack').evaluate(el=>getComputedStyle(el).position),'relative');
    assert.ok(await plain.locator('.letter').isVisible());
    assert.ok(await plain.locator('.homecoming').isVisible());
    await plain.close();
  }
  if (process.env.REALTIME === '1'){
    const page=await open(1280,720,{},'#three-minutes');
    const start=Date.now();
    await page.click('#play-events');
    for(const sec of [6,41,50,71,127,158,179,213]){
      await page.waitForFunction(s=>Number(document.querySelector('.journal li.current')?.dataset.sec)===s,sec,{timeout:66000});
      const elapsed=(Date.now()-start)/1000;
      console.log('Event',sec,await page.locator('#now').innerText(),'at',elapsed);
      assert.ok(Math.abs(elapsed-sec)<2);
    }
    assert.equal(await page.locator('#play-events').innerText(),'从头播放');
    await page.close();
  }
  assert.deepEqual(failures,[]);
  console.log('Passed navigation, controls, timing, static reading and resource checks.');
} finally {
  await browser.close();
}
