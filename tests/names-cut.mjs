// Run after build. Uses the local archive when present; otherwise checks the two readers independently.
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const data=resolve('research/archive/data');
const report=existsSync(data+'/blocks.json')?JSON.parse(readFileSync(data+'/blocks.json','utf8')).entries:null;
function compareArchive({pairs,slips,uses,poem,note}){
  const block=n=>report.find(r=>r.pos===n);
  const line=n=>block(n).quote.versions[0].text;
  const compact=s=>s.replace(/\s/g,'');
  assert.equal(compact(note),compact(line(93)));
  for(const [i,n] of [384,386,387,388].entries()){
    assert.equal(slips[i][0],block(n).quote.time.slice(11,19));
    assert.ok(line(n).includes(slips[i][1]),'Missing source words in B'+n);
  }
  const chart=block(389).text;
  const source=chart.split('Embedded names')[1].split('Line 3')[0].split(/\n\s*\n/).filter(s=>s.includes('。'));
  assert.equal(source.length,9);
  for(let i=0;i<8;i++){
    const [verse,,names]=source[i].split('\t');
    assert.equal(compact(verse),poem[i]+'。');
    assert.equal(names.trim().split('\n').map(line=>line.trim()[0]).join(''),pairs[i]);
  }
  const first=readFileSync(data+'/first-uses.csv','utf8').trim().split(/\r?\n/).slice(1);
  assert.equal(first.length,uses.length);
  first.forEach((entry,i)=>{
    const [time,who]=entry.split(',');
    assert.equal(time.slice(11,19),uses[i][0]);
    if(who!=='Lead agent')assert.equal(who,uses[i][1]);
    else assert.match(uses[i][1],/^(主智能体|Lead)$/);
  });
}
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
try{
  for(const [edition,width,height] of [['reader',1280,720],['reader-en',320,568]]){
    const page=await browser.newPage({viewport:{width,height},offline:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(pathToFileURL(resolve('.renders/sonnet-'+edition+'.html')).href+'?studio');
    await page.evaluate(()=>window.sonnetDirectorFrame(0));
    const transcript=await page.evaluate(()=>{
      const items=s=>[...document.querySelectorAll(s)];
      const glyphs=items('.name-letterform');
      const rows=Array.from({length:8},(_,i)=>glyphs.slice(4*i,4*i+4));
      return {
        pairs:rows.map(row=>row.filter(el=>el.classList.contains('paired')).map(el=>el.textContent).join('')),
        poem:rows.map(row=>row.map(el=>el.textContent).join('')),
        slips:items('.name-slips li').map(el=>[el.querySelector('time').textContent,el.querySelector('strong').textContent]),
        uses:items('.name-voices li').map(el=>[el.querySelector('time').textContent,el.querySelector('small').textContent]),
        note:document.querySelector('.name-summary blockquote').innerText
      };
    });
    assert.equal(transcript.uses.length,17);
    assert.equal(transcript.pairs.join(''),'聲聽歌樂間梨影月點返候答藍衣枝暖');
    if(report)compareArchive(transcript);
    for(const part of ['nightnames','scratch','danceink','keepsake','petalread']){
      const snapshot=async fraction=>page.evaluate(async([part,t])=>{
        const el=document.querySelector('[data-motion="'+part+'"]');
        const rect=el.getBoundingClientRect(),stage=el.firstElementChild;
        const y=rect.top+scrollY+(rect.height-stage.offsetHeight)*t;
        scrollTo({top:y,behavior:'instant'});
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))));
        const calls=el.querySelectorAll('.name-lines p[aria-hidden=false]');
        const visible=[...el.querySelectorAll('.name-lines p')].filter(line=>Number(getComputedStyle(line).opacity)>0);
        if(calls.length!==1||visible.length!==1||calls[0]!==visible[0])throw Error('One spoken line required per frame');
        return {
          text:calls[0].textContent,
          height:stage.scrollHeight,
          pose:[...stage.querySelectorAll('.name-voices li,.name-slips li,.name-letterform,.name-summary,img')].map(n=>n.style.cssText),
          clock:stage.querySelector('.name-first')?.textContent
        };
      },[part,fraction]);
      const start=await snapshot(.06),mid=await snapshot(.5),end=await snapshot(.98);
      assert.notEqual(start.text,end.text);
      assert.notDeepEqual(start.pose,end.pose);
      assert.equal(mid.height,height,part+' fits viewport');
      assert.deepEqual(await snapshot(.5),mid,part+' reverses');
      if(part==='nightnames'){
        assert.match(start.clock,/Laplace/);
        assert.match(end.clock,/Beauvoir/);
      }
    }
    assert.deepEqual(errors,[]);
    console.log(edition,width,'5 continuous shots, forward and reverse, 16 names, 17 uses',report?'archive compared':'archive absent');
    await page.close();
  }
}finally{await browser.close()}
