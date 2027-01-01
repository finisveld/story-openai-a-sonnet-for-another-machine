// Inspect motion and text just before, during and after a flagged still.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,statSync,mkdirSync,renameSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {readerHref} from '../src/lib/projection-sheet.mjs';
import {holdFrames} from '../src/lib/hold-frames.mjs';
import {holdReview} from '../src/lib/hold-review.mjs';

const read = path=>JSON.parse(readFileSync(resolve('.renders',path),'utf8'));
const desk = read('screening-desk.json');
const selected = new Set(process.argv.slice(2));
const out = resolve('.checks','holds');
mkdirSync(out,{recursive:true});
const filtered = selected.size > 0;
const indexName = filtered ? 'selection' : 'index';
const items = [];
function save(file, text) {
  const target=resolve(out,file);
  const tmp=target+'.'+process.pid+'.tmp';
  writeFileSync(tmp,text,{flag:'wx'});
  renameSync(tmp,target);
}
for (const row of desk.rows) for (const lang of ['zh','en']) {
  const {stem,review,reader,frames} = row[lang];
  if (!review || (filtered && !selected.has(stem))) continue;
  assert.match(stem,/^[a-z0-9-]+$/);
  const report = read(stem+'.review.json');
  const film = resolve('.renders',stem+'.mp4');
  const fingerprint = statSync(film,{bigint:true});
  assert.equal(report.film,stem+'.mp4');
  assert.equal(report.frames,frames);
  assert.deepEqual(report.print,{bytes:Number(fingerprint.size),mtimeNs:String(fingerprint.mtimeNs)},'Refresh the review for '+stem);
  const cacheName=stem+'-picks.json';
  const cachePath=resolve(out,cacheName);
  const old=existsSync(cachePath) ? JSON.parse(readFileSync(cachePath,'utf8')) : null;
  const cache={version:1,print:report.print,sizes:{}};
  const current=old?.version===cache.version && old.print?.mtimeNs===report.print.mtimeNs &&
    old.print.bytes===report.print.bytes;
  const holds = holdReview(report.observations,report.chapters,30,{preserveCuts:true});
  const strips = holdFrames(holds,frames);
  for (const {id,start,end,frames:picks} of strips) {
    const shot = report.chapters.find(ch=>ch.id===id && ch.start<=start && ch.end>=end);
    assert.ok(shot);
    const target=readerHref(id,shot.page);
    assert.equal(target.split('#')[0],reader.split('#')[0]);
    const samples = [];
    for (const index of picks) {
      const name = stem+'-'+index+'.jpg';
      const destination=resolve(out,name);
      if (current && old.sizes?.[index]>0 && existsSync(destination) &&
          statSync(destination).size===old.sizes[index]) {
        cache.sizes[index]=old.sizes[index];
        samples.push({name,index});
        continue;
      }
      const temporary=destination+'.'+process.pid+'.jpg';
      // Seek to the frame timestamp, rounded down so that a non-integral
      // microsecond cannot advance to the next frame.
      execFileSync('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-threads','2','-ss',
        Math.floor(index*1e6/30)+'us','-i',film,'-map','0:v:0','-frames:v','1',
        '-vf','scale=576:-2:flags=lanczos','-q:v','2','-threads','1','-n',temporary],
        {windowsHide:true,stdio:'inherit'});
      cache.sizes[index]=statSync(temporary).size;
      assert.ok(cache.sizes[index]);
      renameSync(temporary,destination);
      samples.push({name,index});
    }
    items.push({stem,id,title:shot.title,reader:target,start,end,samples});
  }
  assert.equal(statSync(film,{bigint:true}).mtimeNs,fingerprint.mtimeNs,'Film changed during inspection');
  save(cacheName,JSON.stringify(cache));
  console.log(stem,strips.length,'strips');
  selected.delete(stem);
}
assert.equal(selected.size,0,'No current review for '+[...selected].join(', '));
const escape = text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const clock = frame=>[Math.floor(frame/108000),Math.floor(frame/1800)%60,Math.floor(frame/30)%60,frame%30].map(n=>String(n).padStart(2,'0')).join(':');
const html=items.map(({stem,id,title,reader,start,end,samples})=>{
  const strip=samples.map(({name,index})=>`<a href="${name}"><img loading="lazy" alt="Frame ${index}" src="${name}"><small>${clock(index)}</small></a>`).join('');
  return `<section><h2><a href="../../.renders/${escape(reader)}">${escape(title)}</a> <span>${escape(stem)} · ${escape(id)}</span></h2>
  <a href="../../.renders/${stem}.mp4#t=${samples[0].index/30},${(samples.at(-1).index+1)/30}">Play ${clock(start)} · ${((end-start)/30).toFixed(1)} s hold</a><div>${strip}</div></section>`;
}).join('\n');
save(indexName+'.json',JSON.stringify(items,null,2));
save(indexName+'.html',`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Reading holds</title>
<style>body{margin:4vw;background:#131a17;color:#f3ecd4;font:16px Georgia,serif}a{color:#e9bf88;text-decoration:none}a:hover{text-decoration:underline}span,small{font:13px monospace;color:#bdc6b5}div{display:flex;gap:12px;overflow:auto;margin:1em 0 3em;padding-bottom:.7em}img{display:block;width:clamp(245px,24vw,576px);margin-bottom:.5em}h2{font-weight:400;margin-bottom:8px}</style>
<h1>Reading holds</h1><p>Open the heading in the offline reader. Play the surrounding passage or open any frame. Times use 30 fps.</p>${html}</html>`);
console.log(items.length,'holds in .checks/holds/'+indexName+'.html');
