// Inspect motion and text just before, during and after a flagged still.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,statSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {holdFrames} from '../src/lib/hold-frames.mjs';
import {holdReview} from '../src/lib/hold-review.mjs';

const read = path=>JSON.parse(readFileSync(resolve('.renders',path),'utf8'));
const desk = read('screening-desk.json');
const selected = new Set(process.argv.slice(2));
const out = resolve('.checks','holds');
mkdirSync(out,{recursive:true});
const items = [];
for (const row of desk.rows) for (const lang of ['zh','en']) {
  const {stem,review,reader,frames} = row[lang];
  if (!review || (selected.size && !selected.has(stem))) continue;
  assert.match(stem,/^[a-z0-9-]+$/);
  const report = read(stem+'.review.json');
  const film = resolve('.renders',stem+'.mp4');
  const fingerprint = statSync(film,{bigint:true});
  assert.equal(report.film,stem+'.mp4');
  assert.equal(report.frames,frames);
  assert.deepEqual(report.print,{bytes:Number(fingerprint.size),mtimeNs:String(fingerprint.mtimeNs)},'Refresh the review for '+stem);
  const holds = holdReview(report.observations,report.chapters);
  const strips = holdFrames(holds,frames);
  for (const {id,start,end,frames:picks} of strips) {
    const shot = report.chapters.find(ch=>ch.id===id && ch.start<=start && ch.end>=end);
    assert.ok(shot);
    const samples = [];
    for (const index of picks) {
      const name = stem+'-'+index+'.jpg';
      // Seek to the frame timestamp, rounded down so that a non-integral
      // microsecond cannot advance to the next frame.
      execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-threads','2','-ss',
        Math.floor(index*1e6/30)+'us','-i',film,'-map','0:v:0','-frames:v','1',
        '-vf','scale=576:-2:flags=lanczos','-q:v','2','-threads','1','-y',resolve(out,name)],
        {windowsHide:true,stdio:'inherit'});
      assert.ok(statSync(resolve(out,name)).size);
      samples.push({name,index});
    }
    items.push({stem,id,title:shot.title,reader:reader.split('#')[0]+'#'+id,start,end,samples});
  }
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
writeFileSync(resolve(out,'index.json'),JSON.stringify(items,null,2));
writeFileSync(resolve(out,'index.html'),`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Reading holds</title>
<style>body{margin:4vw;background:#131a17;color:#f3ecd4;font:16px Georgia,serif}a{color:#e9bf88;text-decoration:none}a:hover{text-decoration:underline}span,small{font:13px monospace;color:#bdc6b5}div{display:flex;gap:12px;overflow:auto;margin:1em 0 3em;padding-bottom:.7em}img{display:block;width:clamp(245px,24vw,576px);margin-bottom:.5em}h2{font-weight:400;margin-bottom:8px}</style>
<h1>Reading holds</h1><p>Open the heading in the offline reader. Play the surrounding passage or open any frame. Times use 30 fps.</p>${html}</html>`);
console.log(items.length,'holds in .checks/holds/index.html');
