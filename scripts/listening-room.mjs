// Assemble a private, offline review copy. The regular reader and its preferences stay untouched.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {editionFrames} from '../src/lib/edition-audit.mjs';

const [studio,cache,out] = process.argv.slice(2);
if (!out) throw Error('Pass the offline reader directory, take cache and narration output directory');
const read = (base,file) => readFileSync(join(base,file),'utf8');
const json = (base,file) => JSON.parse(read(base,file+'.json'));
const source = file => readFileSync(new URL('../narration/'+file,import.meta.url),'utf8');
const copy = {en:JSON.parse(source('en/review.json')),zh:JSON.parse(source('zh-Hans/review.json'))};
assert.deepEqual(Object.keys(copy.en),Object.keys(copy.zh));

// A local iframe has an opaque origin. Exchange only a verified frame number and the expected clock.
function projection() {
  if (window.parent === window || location.protocol !== 'file:') return;
  addEventListener('load',async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images,image => {
      image.loading='eager';
      return image.decode();
    }));
    await window.sonnetDirectorFrame(0);
    const frames = Math.ceil(window.sonnetTiming().durationMs * 30 / 1000);
    addEventListener('message',event => {
      const frame = event.data?.frame;
      if (event.source === parent && Number.isInteger(frame) && frame >= 0 && frame < frames)
        window.sonnetDirectorFrame(frame * 1000 / 30,true);
    });
    parent.postMessage({frames,marks:window.sonnetChapters()},'*');
  },{once:true});
}

const editions = {};
for (const lang of ['zh','en']) for (const cut of ['short','full']) {
  const id = lang+'-'+cut;
  const folder = join(out,id);
  const timing = json(folder,'timing');
  const clock = json(studio,timing.stem+'.chapters');
  const names = cut === 'short' ? ['short'] : Array.from({length:9},(_,i)=>'0'+(i+1));
  const plans = names.map(name => json(cache,lang+'-'+name));
  const cues = plans.flatMap(p => p.scenes.flatMap(s => s.cues.map(c => ({...c,part:p.number}))));
  assert.equal(timing.frames,clock.frames);
  assert.equal(timing.frames,json(folder,'mix').frames);
  assert.equal(timing.takes.length,cues.length);
  assert.deepEqual(timing.scenes.map(({id,start,end}) => ({id,start,end})),editionFrames(clock));
  const lines = timing.takes.map(({key,start,end,listen,file},i) => {
    const cue = cues[i];
    assert.deepEqual([key,start,file],[cue.key,cue.start*1600,cue.take]);
    return {key,part:cue.part,text:cue.text,listen:listen/48000,watch:start/48000,duration:(end-start)/48000};
  });
  const files = {audio:'listen.mp3',mix:'mix.m4a',dry:'voice.wav',text:'narration.txt',
    log:'cues.csv',captions:'voice.srt'};
  for (const file of Object.values(files)) assert.ok(existsSync(join(folder,file)),file);
  if (existsSync(join(out,'recorded-script.pdf'))) files.paper='../recorded-script.pdf';
  for (const [name,file] of [['preview','preview-1080p.mp4'],['movie','film-4k.mp4']])
    if (existsSync(join(folder,file))) files[name]=file;
  const chapters = plans.map(({number,title,scenes})=>({
    number,title,watch:scenes[0].start/30,listen:lines.find(c=>c.part===number).listen
  }));
  editions[id]={frames:timing.frames,marks:clock.marks,lines,files,chapters};
  const original=read(studio,timing.stem+'.html');
  const end=original.lastIndexOf('</body>');
  assert.ok(end>0);
  const before='<script>window.sonnetRasterScale=3<\/script>';
  const script='<script>('+projection.toString()+')()<\/script>';
  const screen=original.slice(0,end).replace(/<head\b[^>]*>/,'$&'+before)
    .replace(/(<button\b[^>]*?) autofocus(?=[ >])/g,'$1');
  writeFileSync(join(folder,'screen.html'),screen+
    script+original.slice(end));
  console.log(id,lines.length,'lines,',chapters.length,'sections');
}
const data=JSON.stringify({copy,editions}).replaceAll('<','\\u003c');
writeFileSync(join(out,'index.html'),source('review.html').replace('<!--DATA-->',()=>data));
