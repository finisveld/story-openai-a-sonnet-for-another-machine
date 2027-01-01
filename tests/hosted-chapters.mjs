// Compare the networked reader with its self-contained print, without sending traffic.
import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import {resolve, sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
const site = resolve(process.argv[2] || 'dist');
const copies = resolve(process.argv[3] || '.renders');
const origin = 'https://reader.invalid';
const slug = '/openai-a-sonnet-for-another-machine/';
const url = origin+slug;
const browser = await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const errors = [];
const chapters = ['opening','letter','voices','names','school','waiting','lake','readers','afterword'];

async function visit(route, narrow=false, reduced=false, javaScriptEnabled=true) {
  const page = await browser.newPage({
    javaScriptEnabled, viewport:narrow?{width:375,height:727}:{width:1280,height:720},
    reducedMotion:reduced?'reduce':'no-preference', serviceWorkers:'block'
  });
  const requests=[], failed=[], paths=[];
  let rejectSchool = !narrow;
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{
    if (e.type()==='warning' && e.text().includes('Could not load scene controls')) failed.push(e.text());
  });
  await page.route('**/*',async route=>{
    const u = new URL(route.request().url());
    if (u.origin!==origin || !u.pathname.startsWith(slug)) {
      errors.push('Unexpected network request to '+u.origin+u.pathname);
      return route.abort();
    }
    const path = u.pathname;
    const file = resolve(site,'.'+path+(path.endsWith('/')?'index.html':''));
    assert.ok(file.startsWith(site+sep));
    paths.push(path);
    if(path.includes('/motion/')) {
      const name = path.split('/').at(-1).split('.')[0];
      requests.push(name);
      if (name==='school' && rejectSchool) {
        rejectSchool=false;
        return route.abort();
      }
    }
    try { await route.fulfill({path:file}); }
    catch(error) { if(!page.isClosed()) errors.push(String(error)); }
  });
  await page.goto(url+route,{timeout:90000});
  if(javaScriptEnabled) {
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForSelector('html.enhanced');
  }
  return {page,requests,failed,paths};
}

async function place(page,key) {
  const el=page.locator('[data-motion="'+key+'"]').first();
  await el.evaluate(async root=>{
    root.scrollIntoView({block:'center',behavior:'instant'});
    for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
  });
}
const tick = page=>page.evaluate(async()=>{for(let i=0;i<5;i++)await new Promise(requestAnimationFrame)});
async function atLake(page) {
  await place(page,'lakecut');
  const lake=page.locator('[data-motion="lakecut"]');
  await page.waitForFunction(()=>document.querySelector('[data-motion="lakecut"]').style.getPropertyValue('--lc-ink'));
  const first=lake.locator('[data-lake-pick]').first();
  await first.evaluate(el=>el.click());
  await tick(page);
  assert.equal(await first.getAttribute('aria-pressed'),'true');
}
async function desktop() {
  const {page,requests,failed,paths}=await visit('');
  await tick(page);
  assert.deepEqual(requests,[],'the opening spread must not download the other chapters');
  assert.ok(!paths.some(path=>path.includes('/assets/')),'report plates must stay deferred');
  console.log('Cold requests',paths.map(p=>p.split('/').at(-1)));
  assert.ok(!paths.some(path=>path.includes('/silk/') && !path.endsWith('/leaves.webp')));
  await atLake(page);
  assert.deepEqual(requests,['lake']);
  const warning=page.waitForEvent('console',{predicate:e=>e.text().includes('Could not load scene controls')});
  await place(page,'school');
  await warning;
  assert.equal(failed.length,1);
  await place(page,'calling');
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await tick(page);
  assert.equal(requests.filter(k=>k==='school').length,1,'no offscreen recovery');
  await place(page,'school');
  await page.waitForSelector('.school-stage > svg[role=slider]');
  assert.equal(requests.filter(k=>k==='school').length,2,'retry on a new entry');
  for(const key of ['rooms','slate','meridian','waitcut','harbour','witness','school'])await place(page,key);
  await page.waitForSelector('.school-stage > svg[role=slider]');
  await atLake(page);
  assert.deepEqual([...new Set(requests)].sort(),[...chapters].sort());
  assert.equal(requests.length,10);
  assert.equal(failed.length,1);
  await verifyArt(page);
  console.log('Desktop, all chapters and one recovered failure',requests.join(' '));
  await page.close();
}

async function verifyArt(page) {
  await place(page,'petalglass');
  const painting = page.locator('#gp-watercolour');
  await page.waitForFunction(()=>document.querySelector('#gp-watercolour')?.hasAttribute('href'));
  assert.equal(await painting.count(),1);
  assert.ok(await painting.evaluate(el=>el.matches('[data-cafe-copy]')));
  assert.equal(await painting.getAttribute('href'),await page.locator('[data-motion="petalread"] .original img').getAttribute('src'));
  const covers = page.locator('.cover-group');
  await covers.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelectorAll('.cover-group img[src]').length===5);
  const sizes=await covers.evaluate(async el=>Promise.all([...el.querySelectorAll('img')].map(async img=>{
    await img.decode();
    return img.naturalWidth;
  })));
  assert.deepEqual(sizes,[2048,2048,2048,2048,2048]);
  await covers.locator('a').evaluate(link=>link.click());
  await page.waitForSelector('#loupe[open]');
  const width=async()=>page.locator('#enlargement').evaluate(el=>el.getBoundingClientRect().width);
  const initial=await width();
  await page.locator('#plus').click();
  assert.ok(await width()>initial);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#loupe[open]',{state:'detached'});
}

async function staticPage() {
  const {page,requests,paths}=await visit('en/#cafe-painting',true,false,false);
  assert.deepEqual(requests,[]);
  const image=page.locator('#gp-watercolour');
  assert.equal(await image.count(),1);
  assert.match(await image.getAttribute('href'),/source-static-122\.png$/);
  assert.ok(paths.some(path=>path.endsWith('/source-static-122.png')));
  assert.equal(await page.locator('.cover-group img').count(),1);
  await page.close();
  console.log('Script-free original painting and book covers');
}

async function mobile(reduced) {
  const {page,requests,failed}=await visit('en/#year-twenty-five',true,reduced);
  await page.waitForFunction(()=>document.getElementById('year-twenty-five').getBoundingClientRect().top<innerHeight);
  await atLake(page);
  assert.deepEqual(requests,['lake']);
  await place(page,'school');
  await page.waitForSelector('.school-stage > svg[role=slider]');
  assert.deepEqual(requests,['lake','school']);
  await place(page,'laketraces');
  await page.waitForFunction(()=>document.querySelector('[data-motion="laketraces"]').style.getPropertyValue('--lc-ink'));
  assert.deepEqual(requests,['lake','school']);
  assert.deepEqual(failed,[]);
  console.log('English deep link, reduced motion',reduced,requests);
  await page.close();
}
async function offline(name) {
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(resolve(copies,name+'.html')).href+'?studio',{timeout:90000});
  const duration=await page.evaluate(()=>window.sonnetDirectorFrame(0));
  assert.ok(duration>0);
  if (name.startsWith('sonnet-reader')) {
    assert.equal(await page.locator('.school-stage > svg[role=slider]').count(),1);
    await page.evaluate(t=>window.sonnetDirectorFrame(t-10),duration);
    await page.evaluate(()=>window.sonnetDirectorFrame(0));
    assert.ok(await page.locator('[data-motion="lakecut"]').evaluate(e=>e.style.getPropertyValue('--lc-ink')));
  }
  const plan=JSON.parse(readFileSync(resolve(copies,'preflight.json'),'utf8'));
  const edit=Object.values(plan.editions).find(e=>e.file===name);
  assert.equal(Math.ceil(duration*30/1000),edit.frames,'duration changed for '+name);
  console.log('Offline',name,edit.frames,'frames');
  await page.close();
}
try {
  await desktop();
  await mobile(false);
  await mobile(true);
  await staticPage();
  for(const [route,name] of [['','reader'],['en/','reader-en'],['short/','short'],['en/short/','short-en']]) {
    console.log(route||'root',statSync(resolve(site,'.'+slug+route+'index.html')).size,'HTML bytes');
    await offline('sonnet-'+name);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
