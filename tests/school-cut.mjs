// Run after build; the ignored report archive enables a second, independent source check.
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
const source='research/archive/data/blocks.json';
const archive=existsSync(source)?JSON.parse(readFileSync(source,'utf8')).entries:null;
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try{
 for(const [edition,width,height] of [['reader',1280,720],['reader-en',320,568]]){
  const page=await browser.newPage({viewport:{width,height},offline:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(resolve('.renders/sonnet-'+edition+'.html')).href+'?studio');
  await page.evaluate(()=>window.sonnetDirectorFrame(0));
  const data=await page.evaluate(()=>{
    const marks=window.sonnetChapters();
    const begin=marks.find(m=>m.id==='schoolhouse').ms;
    const end=marks.find(m=>m.id==='missing-thread').ms;
    const table=[...document.querySelectorAll('.lesson-theme')].map(row=>[...row.querySelectorAll('output')].map(el=>el.textContent));
    return {count:marks.filter(m=>m.ms>=begin&&m.ms<end).length,duration:Math.round((end-begin)/1000),table,
      lights:document.querySelectorAll('.lesson-windows i').length,
      lines:[...document.querySelectorAll('.lesson-poems [data-lesson-row]')].map(column=>[...column.children].map(i=>i.style.width)),
      notes:[...document.querySelectorAll('.lesson-offer time')].map(el=>el.textContent)};
  });
  assert.equal(data.count,9);
  assert.equal(data.lights*4096,638976);
  assert.deepEqual(data.table,[['24.81%','28.63%'],['17.76%','10.97%'],['14.80%','12.93%'],['9.71%','11.12%']]);
  assert.deepEqual(data.notes,['15:11:07','15:11:21']);
  assert.equal(data.lines.length,3);
  assert.equal(data.lines[0].length,11);
  for(const row of data.lines)assert.deepEqual(row,data.lines[0]);
  if(archive){
    const block=pos=>archive.find(b=>b.pos===pos);
    const text=pos=>block(pos).text.replace(/\s+/g,' ');
    const names=['Time and memory','Nature and seasons','Song and sound','Love and feelings'];
    for(const [i,topic] of names.entries()){
      assert.ok(text(163).includes(topic+' '+data.table[i][0]),topic);
      assert.ok(text(166).includes(topic+' '+data.table[i][1]),topic);
    }
    for(const [i,stamp] of data.notes.entries())assert.equal(stamp,block(131+i).quote.time.slice(11,19));
    assert.ok(text(161).includes('638,976 parameters'));
    assert.ok(text(166).includes('Blank 6.02% 63,174'));
    assert.ok(text(165).includes('up to three turns'));
    assert.ok(text(347).includes('eleven lines'));
  }
  const pose=(motion,t)=>page.evaluate(async([name,t])=>{
    const el=document.querySelector('[data-motion="'+name+'"]'),stage=el.firstElementChild;
    scrollBy({top:el.getBoundingClientRect().top+(el.offsetHeight-stage.offsetHeight)*t,behavior:'instant'});
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const note=stage.querySelectorAll('.lesson-note p:not([hidden])');
    if(note.length!==1)throw Error('Missing or conflicting cue '+name);
    // A moving illustration may bleed outside the frame. The captions and
    // foreground must remain fully inside it, including after a reverse seek.
    const view=stage.getBoundingClientRect();
    for(const item of stage.querySelectorAll('.lesson-ground, .lesson-stage > figcaption, .lesson-note p:not([hidden])')){
      const rect=item.getBoundingClientRect();
      if(rect.top<view.top-1||rect.left<view.left-1||rect.right>view.right+1||rect.bottom>view.bottom+1)throw Error('Stage clips content '+name);
    }
    const grid=stage.querySelector('.lesson-windows');
    if(grid&&grid.querySelector('i:last-child').getBoundingClientRect().bottom>=grid.querySelector('strong').getBoundingClientRect().top)throw Error('Parameter label overlaps the windows');
    return {
      text:note[0].textContent,
      count:[...stage.querySelectorAll('[data-lesson-clock]')].map(el=>el.textContent),
      vote:[...stage.querySelectorAll('.lesson-votes b')].map(el=>Number(el.style.getPropertyValue('--fill'))).reduce((a,b)=>a+b,0),
      style:stage.style.cssText,
      reveal:[...stage.querySelectorAll('[data-lesson-row]')].map(row=>row.style.cssText)
    };
  },[motion,t]);
  for(const name of ['incense','homophones','twonotes','likelihood','archiveweight','twocopies','linebreak']){
    const first=await pose(name,.01),middle=await pose(name,.51),last=await pose(name,.99);
    assert.notEqual(first.text,last.text);
    assert.deepEqual(await pose(name,.51),middle);
    if(name==='likelihood'){assert.equal(first.vote,2);assert.equal(last.vote,6)}
    if(name==='incense')assert.deepEqual(last.count,['8.0','5.0']);
  }
  assert.deepEqual(errors,[]);
  console.log(edition,width,data.duration+' seconds, 9 sections, 7 reversible shots',archive?'report compared':'archive absent');
  await page.close();
 }
}finally{await browser.close()}
