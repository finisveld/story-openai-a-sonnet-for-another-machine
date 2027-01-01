// Audit the exact publication tree, then compare the self-contained reader against the edit.
import {readFileSync, readdirSync, lstatSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {strict as assert} from 'node:assert';
import {chromium} from 'playwright-core';
import {auditPayload} from '../src/lib/edge-layout.mjs';
import {reviewCredits} from '../src/lib/credit-links.mjs';
import {reviewBook} from '../src/lib/bound-pages.mjs';
import {auditEditions,editionFrames} from '../src/lib/edition-audit.mjs';
import {checkFrames,budgetFrames} from '../src/lib/seek-proof.mjs';
import {cutChapters} from '../src/lib/film-splice.mjs';
import {createReelClock} from '../src/lib/stage-cues.mjs';
import {masterPlan,locatePart} from '../src/lib/cut-master.mjs';

const [siteDir='dist', copies='.renders'] = process.argv.slice(2);
const root='/openai-a-sonnet-for-another-machine/';
const beginnings=['sonnet-reader','proofs','two-voices','two-letters','schoolhouse','missing-thread','translations','return-work','cafe-painting'];
const routes={zh:['reader',''],en:['reader-en','en/'],shortZh:['short','short/'],shortEn:['short-en','en/short/']};
const files=[];
for(const rel of readdirSync(siteDir,{recursive:true})){
  const stat=lstatSync(resolve(siteDir,rel));
  if(stat.isDirectory())continue;
  assert.ok(stat.isFile(),'Unexpected link or device '+rel);
  files.push({path:rel.replaceAll('\\','/'),size:stat.size});
}
const payload=auditPayload(files,root,{exclusiveRoot:true});
assert.deepEqual(payload.issues,[]);
const editions={},books=[[],[]],manuscripts=[[],[]],outputs={};
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try{
  for(const [key,[name,route]] of Object.entries(routes)){
    const local=resolve(copies,'sonnet-'+name);
    const page=await browser.newPage({viewport:{width:1280,height:720},offline:true,serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    // Read the same fields from static HTML and the running offline edition.
    // Ignore the footer navigation only. Malformed external links still need review.
    const inventory=(base,html)=>page.evaluate(({base,html,root})=>{
      const doc=html===undefined ? document : new DOMParser().parseFromString(html,'text/html');
      const credits=Array.from(doc.querySelectorAll('footer#sources a'),a=>({
        href:a.getAttribute('href'),text:a.textContent
      })).filter(({href})=>!href || !(href.startsWith('#') || href.startsWith(root) ||
        /^sonnet-(?:reader|short)(?:-en)?\.html(?:#.*)?$/.test(href)));
      return {base,ids:Array.from(doc.querySelectorAll('[id]'),el=>el.id),
        links:Array.from(doc.querySelectorAll('a[href]'),el=>el.getAttribute('href')),credits};
    },{base,html,root});
    const html=readFileSync(siteDir+root+route+'index.html','utf8');
    const site='https://story.finisveld.com'+root+route;
    const siteLinks=await inventory(site,html);
    books[0].push(siteLinks);
    const url=pathToFileURL(local+'.html').href;
    await page.goto(url+'?studio');
    const timing=await page.evaluate(async()=>{
      await document.fonts.ready;
      await window.sonnetDirectorFrame(0);
      return {...window.sonnetTiming(),marks:window.sonnetChapters()};
    });
    const offline=await inventory(url);
    books[1].push(offline);
    manuscripts[0].push(await inventory(site+'manuscript/',
      readFileSync(siteDir+root+route+'manuscript/index.html','utf8')));
    manuscripts[1].push(await inventory(pathToFileURL(local+'-manuscript.html').href,
      readFileSync(local+'-manuscript.html','utf8')));
    assert.deepEqual(reviewCredits(siteLinks.credits,offline.credits).slice(0,5),[]);
    console.log(key,siteLinks.credits.length,'matching end credits');
    await page.close();
    assert.deepEqual(errors,[]);
    const doc=editions[key]=JSON.parse(readFileSync(local+'.chapters.json'));
    assert.deepEqual(timing.marks,doc.marks);
    assert.equal(timing.durationMs,doc.durationMs);
    const sections=editionFrames(doc);
    assert.deepEqual(sections,cutChapters(doc.marks,doc.durationMs,30).map(({id,startFrame:start,endFrame:end})=>({id,start,end})));
    assert.equal(doc.frames,sections.at(-1).end);
    const clock=createReelClock(sections);
    const samples=budgetFrames(checkFrames(sections,timing.holds,30),sections.length+12);
    assert.equal(new Set(samples.map(s=>s.id)).size,sections.length);
    const proof=samples.map(({frame,id,reason})=>{
      assert.equal(clock.at(frame).id,id);
      assert.equal(clock.resolve(clock.describe(frame)),frame);
      return {id,frame,reason,time:clock.format(frame),href:site+'#'+id};
    });
    outputs[key]={file:'sonnet-'+name,frames:doc.frames,proof};
    console.log(key,sections.length,'sections',proof.length,'review points',doc.frames,'frames');
  }
}finally{await browser.close()}
// Translations may change the labels, but should point to the same editions.
const destinations=page=>page.credits.map(c=>c.href).sort();
for(const i of [0,2])assert.deepEqual(destinations(books[0][i]),destinations(books[0][i+1]));
for(const [index,book] of books.entries()){
  book.push(...manuscripts[index]);
  const {issues}=reviewBook(book);
  assert.deepEqual(issues.slice(0,6),[]);
  console.log(book.reduce((n,p)=>n+p.links.length,0),'links checked');
}
const {chapters}=auditEditions(editions,beginnings);
for(const lang of ['zh','en']){
  const sections=editionFrames(editions[lang]);
  const parts=chapters.map(({id,lastId})=>{
    const start=sections.find(s=>s.id===id).start;
    const end=sections.find(s=>s.id===lastId).end;
    return {file:'cut-'+lang+'-'+id+'-'+lastId+'.mp4',frames:end-start,chapters:sections.filter(s=>s.start>=start&&s.end<=end).map(s=>({
      id:s.id,title:s.id,start:s.start-start,end:s.end-start}))};
  });
  const plan=masterPlan(parts);
  assert.equal(plan.frames,editions[lang].frames);
  for(const point of outputs[lang].proof){
    const {id,file,localFrame}=locatePart(parts,point.frame);
    assert.equal(id,point.id);
    Object.assign(point,{file,localFrame});
  }
  outputs[lang].parts=parts;
}
writeFileSync(resolve(copies,'preflight.json'),JSON.stringify({payload,editions:outputs,chapters},null,2));
console.log('Verified',files.length,'static files,',payload.totalBytes,'bytes');
