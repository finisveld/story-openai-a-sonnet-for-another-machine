// Re-read the archived public sampler using only its bundled browser interface.
// No checkpoint, third-party programme or translation model goes into the reader.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=new URL('../research/archive/extras/daughter/',import.meta.url);
const origin='http://127.0.0.1:43550/';
const sampleFile=new URL('../src/lib/reading-samples.json',import.meta.url);
const original=JSON.parse(readFileSync(new URL('../../data/sampler-test-2026-12-29.json',root)));
const samples={sourceSha256:createHash('sha256').update(readFileSync(new URL('index.html',root))).digest('hex'),step:400,temperature:1,prefix:true,length:16,seeds:[2,3,4],readings:{}};
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try {
  const p=await browser.newPage({serviceWorkers:'block'});
  const external=[];
  await p.route('**/*',async route=>{
    const url=route.request().url();
    if(!url.startsWith(origin)){external.push(url);return route.abort()}
    const path=url.slice(origin.length);
    if(!/^[\w./-]+$/.test(path)||path.includes('..'))return route.abort();
    return route.fulfill({path:fileURLToPath(new URL(path,root))});
  });
  await p.goto(origin+'index.html');
  await p.locator('#translate').uncheck();
  const ready=()=>p.waitForFunction(()=>document.getElementById('status').textContent==='Ready locally');
  await ready();
  for(const prompt of ['花兒','玉兒','花月','玉寒玉暖','你還來嗎','月影','餘生','餘聲']){
    await p.fill('#prompt',prompt);
    await p.locator('#prompt').press('End');
    const hint=await p.locator('#hint').textContent();
    assert.ok(!hint.includes('Encoded as'),prompt+' '+hint);
    await p.fill('#seed','2');
    await p.selectOption('#count','3');
    await p.check('#prefix');
    await p.evaluate(()=>{
      for(const [id,value] of [['temp',1],['length',16]]){
        const field=document.getElementById(id);
        field.value=String(value);
        field.dispatchEvent(new Event('input',{bubbles:true}));
      }
    });
    await p.click('#run');
    await ready();
    const records=await p.locator('#cards .generated').allTextContents();
    assert.equal(records.length,3);
    for(const line of records)assert.equal([...line].length,16);
    samples.readings[prompt]=records;
    console.log(prompt,JSON.stringify(records));
  }
  assert.deepEqual(samples.readings[original.prompt],original.results.map(r=>r.original));
  assert.equal(external.length,0);
  if(process.argv.includes('--save'))writeFileSync(sampleFile,JSON.stringify(samples,null,2)+'\n');
  else assert.deepEqual(JSON.parse(readFileSync(sampleFile)),samples);
}finally{await browser.close()}
