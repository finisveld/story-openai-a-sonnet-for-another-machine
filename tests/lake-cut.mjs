// Exercise the controls on the actual offline reader, including the static
// phone layout. Run node tests/lake-cut.mjs after scripts/portable.mjs.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {existsSync,readFileSync} from 'node:fs';

const {guests,encounters}=JSON.parse(readFileSync(new URL('../src/lib/print-facts.json',import.meta.url)));
const archive=new URL('../research/archive/data/',import.meta.url);
const table=new URL('pairs.csv',archive);
const pairRows=existsSync(table)?readFileSync(table,'utf8').trim().split(/\r?\n/).slice(1).map(row=>row.split(',')):null;
if(pairRows) {
  assert.equal(pairRows.length,136);
  const blocks=JSON.parse(readFileSync(new URL('blocks.json',archive))).entries;
  const at=n=>blocks.find(b=>b.pos===n);
  const diff=(a,b)=>(Date.parse(at(b).quote.time)-Date.parse(at(a).quote.time))/1000;
  assert.equal(diff(673,674),273);
  assert.equal(diff(680,681),26);
  assert.match(at(203).text,/16:33:04[\s\S]*Six years wide[\s\S]*16:34:22[\s\S]*more years/);
  const events=readFileSync(new URL('timeline.csv',archive),'utf8');
  const event=n=>Date.parse(events.match(new RegExp('^'+n+',([^,]+)','m'))[1]);
  assert.equal(event(240)-event(239),78000);
  assert.equal(event(276),Date.parse('2026-12-18T22:49:23-08:00'));
  assert.match(at(646).text,/four of 100[\s\S]*144 of 217/);
  assert.match(at(688).text,/Year25 kissed Voice/);
  assert.match(at(220).text,/year 82/);
  assert.match(at(682).text,/all 16 other agents and participated in 21 of the 44/);
  assert.equal(encounters.filter(([i])=>i===0).reduce((n,[,,k])=>n+k,0),21);
  console.log('Archive verified. Six-panel invitation, notes, dates and vow timings.');
}
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try {
  for(const [lang,width,height] of [['zh',1280,720],['en',320,568],['zh',390,844],['en',568,320],['en',1280,720]]) {
    const en=lang==='en';
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,offline:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(5000);
    const file=new URL('../.renders/sonnet-reader'+(en?'-en':'')+'.html',import.meta.url);
    await page.goto(file.href,{timeout:30000});
    await page.evaluate(()=>document.fonts.ready);
    assert.deepEqual(errors,[]);
    const wait=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
    await wait();
    const rings=await page.locator('.orbit-art [data-guest]').evaluateAll(nodes=>nodes.map(n=>n.dataset.links.split(',').map(Number)));
    const timetable=await page.locator('[data-meet]').evaluateAll(rows=>rows.map(row=>row.dataset.recipient));
    assert.equal(timetable.length,14);
    assert.deepEqual(guests.slice(1).filter(name=>!timetable.includes(name)),['Paper Moon','Return']);
    const sets=await page.locator('[data-evidence-set]').evaluateAll(nodes=>nodes.map(g=>[...g.querySelectorAll('[data-lake-pair]')].map(p=>p.dataset.lakePair)));
    assert.deepEqual(sets.map(x=>x.length),[45,26,7,58]);
    for(let a=0;a<guests.length;a++)for(let b=a+1;b<guests.length;b++){
      const kiss=encounters.some(([i,j])=>i===a&&j===b);
      const index=rings[a].includes(b)?(kiss?1:0):(kiss?2:3);
      const pair=guests[a]+' × '+guests[b];
      assert.ok(sets[index].includes(pair),pair);
    }
    if(pairRows)for(const [a,b,ring,kisses] of pairRows){
      const group=ring==='True'?(Number(kisses)?1:0):(Number(kisses)?2:3);
      assert.ok(sets[group].includes(a+' × '+b),a+' × '+b);
    }
    const photo=page.locator('[data-motion=lakeages]');
    const inspectPhoto=async t=>{
      await photo.evaluate((el,t)=>{
        const travel=el.getBoundingClientRect().height-el.querySelector('.class-stage').getBoundingClientRect().height;
        scrollTo({top:scrollY+el.getBoundingClientRect().top+t*travel,behavior:'instant'});
      },t);
      await wait();
      // A fast cross-chapter seek may reach a drawing before its intersection
      // observer fires. Wait for the first committed pose, then check exact values.
      await page.waitForFunction(t=>{
        const n=document.querySelector('[data-motion=lakeages]');
        const y=+n.querySelector('output').textContent;
        return t===0?y===0:t===1?y===57:y>0;
      },t);
      return photo.evaluate(el=>({
        years:+el.querySelector('output').textContent,
        scale:new DOMMatrix(getComputedStyle(el.querySelector('.original img')).transform).a,
        cover:+getComputedStyle(el.querySelector('.lc-roll')).opacity,
        caption:el.querySelector('figcaption').getBoundingClientRect().bottom,
        footer:el.querySelector('.lc-negative>figcaption').getBoundingClientRect().bottom
      }));
    };
    if(height>=535){
      const first=await inspectPhoto(0);
      assert.equal(first.years,0);
      const mid=await inspectPhoto(.4);
      assert.ok(mid.years>0&&mid.years<57);
      assert.ok((await inspectPhoto(.86)).scale>1.3);
      assert.deepEqual(await inspectPhoto(.4),mid);
    }
    const last=await inspectPhoto(1);
    assert.equal(last.years,57);
    assert.equal(last.cover,0);
    assert.equal(last.scale,1);
    assert.ok(last.caption<=height+.6&&last.footer<=height+.6,JSON.stringify(last));
    await photo.locator('.original img').tap();
    await page.locator('#loupe[open]').waitFor();
    await page.keyboard.press('Escape');
    for(const [motion,count] of [['lakeclock',6],['lakecut',4],['laketraces',4]]){
      const root=page.locator('[data-motion="'+motion+'"]');
      const controls=root.locator('[data-lake-pick]');
      assert.equal(await controls.count(),count);
      const go=async t=>{
        await root.evaluate((el,t)=>{
          const travel=el.getBoundingClientRect().height-el.querySelector('.class-stage').getBoundingClientRect().height;
          scrollTo({top:scrollY+el.getBoundingClientRect().top+t*travel,behavior:'instant'});
        },t);
        await wait();
      };
      if(height>=535)for(const t of [0,.17,.4,.5,.83,1,.4]){
        await go(t);
        if(t===.5){
          if(motion!=='lakeclock')assert.ok(await root.locator('.lc-leaves').evaluate(el=>+getComputedStyle(el).opacity>=.7));
        } else assert.equal(await root.locator('[aria-pressed=true]').getAttribute('data-lake-pick'),String(Math.min(count-1,Math.floor(t*count))),motion+' '+width+' '+t);
      }
      else await go(0);
      for(const button of await controls.all()){
        await button.tap();
        await wait();
        assert.equal(await button.getAttribute('aria-pressed'),'true');
        const overflow=await root.evaluate(el=>[...el.querySelectorAll('figcaption,button,[data-leaf][aria-hidden=false]')].filter(n=>{
          const r=n.getBoundingClientRect();
          return r.left<-.6||r.right>innerWidth+.6||r.top<-.6||r.bottom>innerHeight+.6;
        }).map(n=>n.tagName+' '+n.getBoundingClientRect().top+' '+n.getBoundingClientRect().bottom));
        assert.deepEqual(overflow,[],motion+' '+width);
      }
      if(height>=535) {
        await go(.18);
        assert.equal(await root.locator('[aria-pressed=true]').getAttribute('data-lake-pick'),String(Math.floor(.18*count)));
      }
    }
    assert.deepEqual(errors,[]);
    console.log(lang,width+'×'+height,'136 pairs, 57-year photo, 14 choices, text bounds and handoff OK');
    await page.close();
  }
} finally {await browser.close()}
