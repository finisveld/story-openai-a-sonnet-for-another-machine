// A local cutting-room index. It never enters dist or the offline reader zip.
// node scripts/print-desk.mjs [--inspect] [--complete] [--checksums]
import {createReadStream,readFileSync,writeFileSync,renameSync,existsSync,statSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';
import {localFile} from './chapter-files.mjs';
import {cutChapters,selectChapter} from '../src/lib/film-splice.mjs';
import {chapterFrames} from '../src/lib/press-cues.mjs';
import {screeningIndex} from '../src/lib/screening-index.mjs';
import {comparePrints,seriesIssues} from '../src/lib/print-match.mjs';
import {editionFrames} from '../src/lib/edition-audit.mjs';
import {titleBoundary} from '../src/lib/title-boundary.mjs';
import {reviewStereo} from '../src/lib/stereo-review.mjs';
import {compareVtt} from '../src/lib/text-roundtrip.mjs';
import {holdReview} from '../src/lib/hold-review.mjs';

import {picture,shortSource} from '../src/lib/film-format.mjs';
const {cacheName,planCut,timingOf,reelCapacity,shortHash}=await import('../src/lib/chapter-record.mjs');
const root=join(import.meta.dirname,'..');
const folder=join(root,'.renders');
const exists=name=>existsSync(join(folder,name));
const bytes=name=>readFileSync(localFile(root,name));
const data=name=>bytes('.renders/'+name);
const read=name=>JSON.parse(data(name+'.json'));
const meta=name=>statSync(localFile(root,'.renders/'+name),{bigint:true});
function save(name,contents){
  const file=join(folder,name);
  const tmp=file+'.'+process.pid+'.tmp';
  writeFileSync(tmp,contents,{flag:'wx'});
  renameSync(tmp,file);
}
const flags=process.argv.slice(2);
if(flags.some(f=>!['--complete','--inspect','--checksums'].includes(f)))throw Error('Use --inspect, --complete or --checksums');
const inspect=flags.includes('--inspect');
const checksums=flags.includes('--checksums');
const complete=checksums||flags.includes('--complete');
const {editions}=read('preflight');
const titles=[
  ['谁来读这首诗','Who will read the poem?'],
  ['一封家书','A letter home'],
  ['两种声音','Two voices'],
  ['名字和花','Names and flowers'],
  ['一所学校','A school'],
  ['等一条回音','Waiting for a reply'],
  ['湖上一年','A year on the lake'],
  ['别处的读者','Readers elsewhere'],
  ['留给后来的人','For those who come after']
];
const rows=Array.from({length:11},()=>({}));
const reports={},recaps={};
const browser=await chromium.launch({channel:'chrome'});
const version=browser.version();
await browser.close();
// Mirror the recorder's ordered source list. Any difference keeps old previews
// out of the current run, even if their filenames and timings still match.
const sources=['scripts/record-chapter.mjs','scripts/chapter-studio.mjs','scripts/chapter-media.mjs',
  'src/lib/chapter-record.mjs','src/lib/film-splice.mjs','src/lib/press-cues.mjs','src/lib/reel-queue.mjs'].map(bytes);

function currentCut(raw,part,html,lang){
  const from=part.chapters[0].id,to=part.chapters.at(-1).id;
  if(raw.lang!==lang||raw.from!==from||raw.to!==to)return false;
  const plan=planCut({lang,from,to},timingOf(raw),{cutChapters,selectChapter,chapterFrames});
  if(raw.endFrame-raw.startFrame!==part.frames||plan.chunks.length!==raw.paths.length)return false;
  const folder='.renders/'+cacheName(plan,version,[html,...sources])+'/';
  return raw.paths.every((path,i)=>path.startsWith(folder+String(i).padStart(7,'0')+'-'));
}
function currentShort(reader){
  const index=read(reader+'.reels');
  const size=reelCapacity(Math.ceil(index.durationMs*30/1000));
  const source=shortSource(bytes('scripts/record-short.mjs'),version);
  const hash=shortHash(picture.scale,data(reader+'.html'),source,size);
  return index.scale===picture.scale&&index.paths.length>0&&index.paths.every(p=>p.startsWith('.renders/'+reader+'-'+hash+'/'));
}
function review(stem,frames,openingAt){
  const file=stem+'.mp4';
  function load(){
    if(!exists(stem+'.review.json')||!exists(stem+'.review.html'))return;
    const record=read(stem+'.review');
    const {size,mtimeNs}=meta(file);
    if(record.film!==file||String(mtimeNs)!==record.print?.mtimeNs||Number(size)!==record.print?.bytes)return;
    if(openingAt!==undefined)assert.deepEqual(seriesIssues(record.chapters,openingAt),[],file+' series opening');
    assert.equal(record.frames,frames,file+' length changed');
    assert.equal(record.width,picture.width,file);
    assert.equal(record.height,picture.height,file);
    assert.equal(record.captions.issues.length,0,file+' caption errors');
    return record;
  }
  let report=load();
  if(!report&&inspect){
    execFileSync(process.execPath,['scripts/check-prints.mjs',stem],{cwd:root,windowsHide:true,stdio:'inherit'});
    report=load();
    assert.ok(report,'No current report for '+file);
  }
  if(report){
    const holds=holdReview(report.observations,report.chapters,30,{preserveCuts:true});
    reports[stem]={frames,holds,notes:report.observations.filter(o=>o.kind!=='hold')};
  }
  return report;
}
for(const [i,lang] of ['zh','en'].entries()){
  const {parts,file,frames}=editions[lang];
  assert.equal(parts.length,9);
  const html=data(file+'.html');
  const short=editions[i?'shortEn':'shortZh'];
  const attach=(n,title,stem,length,reader,match,openingAt)=>{
    const ready=Boolean(match&&exists(stem+'.mp4'));
    const report=ready?review(stem,length,openingAt):null;
    rows[n][lang]={title,stem,frames:length,reader,ready,review:Boolean(report)};
    return report;
  };
  const opening=titleBoundary(parts[0].chapters);
  const shortOpening=titleBoundary(editionFrames(read(short.file+'.chapters')));
  attach(0,i?'Year Seventy-Seven':'第七十七年',short.file+'-film',short.frames,
    short.file+'.html#sonnet-reader',currentShort(short.file),shortOpening);
  const prints=[];
  for(const [j,part] of parts.entries()){
    const stem=part.file.slice(0,-4);
    // The raw index is published before the final mux. Exclude that gap.
    const match=exists(part.file)&&exists(stem+'.json')&&meta(part.file).mtimeNs>=meta(stem+'.json').mtimeNs&&
      currentCut(read(stem),part,html,lang);
    prints.push(attach(j+2,String(j+1).padStart(2,'0')+'　'+titles[j][i],stem,part.frames,
      file+'.html#'+part.chapters[0].id,match,j===0?opening:undefined));
  }
  const film=file+'-film';
  const all=prints.every(Boolean)&&exists(film+'.mp4')&&prints.every(p=>meta(p.film).mtimeNs<=meta(film+'.mp4').mtimeNs);
  const full=attach(1,i?'A Sonnet for Another Machine':'给另一个机器的十四行诗',film,frames,
    file+'.html#sonnet-reader',all,opening);
  if(full){
    const timeline=comparePrints(prints.map(({film:file,frames,chapters})=>({file,frames,chapters})),full);
    const stereo=reviewStereo(prints.map(p=>p.audio),full.audio);
    recaps[lang]={timeline,stereo};
    assert.deepEqual(timeline.issues,[],lang+' chapter boundaries');
    assert.equal(prints.reduce((total,p)=>total+p.audio.frames,0),full.audio.frames);
  }
}
save('screening-desk.html',screeningIndex(rows));
save('screening-desk.json',JSON.stringify({rows,reports,recaps},null,2));
const ready=rows.flatMap(row=>[row.zh,row.en]).filter(r=>r.review).length;
console.log(ready+'/22 current review sheets in .renders/screening-desk.html');
if(complete)assert.equal(ready,22,'Not all prints have a current inspection');

if(checksums){
  const files=new Map();
  for(const {stem,frames} of rows.flatMap(row=>[row.zh,row.en])){
    const film=stem+'.mp4',sub=stem+'.vtt';
    const movie=localFile(root,'.renders/'+film);
    const original=read(stem+'.review').print;
    const sidecar=data(sub);
    const decoded=execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-protocol_whitelist','file',
      '-f','mov','-i',movie,'-map','0:s:0','-f','webvtt','pipe:1'],{windowsHide:true,encoding:'utf8'});
    const result=compareVtt(sidecar.toString('utf8'),decoded,{durationMs:frames*1000/30});
    assert.ok(result.decodedCount>0,film+' missing captions');
    assert.deepEqual(result.issues,[],sub+' does not match the embedded titles');
    const hash=createHash('sha256');
    for await(const chunk of createReadStream(movie))hash.update(chunk);
    const stat=meta(film);
    assert.equal(original.mtimeNs,String(stat.mtimeNs),film+' changed after review');
    assert.equal(original.bytes,Number(stat.size),film+' changed after review');
    assert.ok(sidecar.equals(data(sub)),sub+' changed while hashing');
    files.set(film,hash.digest('hex'));
    files.set(sub,createHash('sha256').update(sidecar).digest('hex'));
  }
  assert.equal(files.size,44,'Expected 22 separate movies and sidecars');
  const lines=[...files].map(([name,hash])=>hash.toUpperCase()+'  '+name);
  const list='sonnet-01-prints.sha256';
  if(exists(list))assert.deepEqual(data(list).toString('utf8').trimEnd().split(/\r?\n/),lines,
    'Prints differ from the saved list. Archive the previous manifest before accepting a new edition.');
  else save(list,lines.join('\n')+'\n');
  console.log('Verified '+files.size+' local files against .renders/'+list);
}
