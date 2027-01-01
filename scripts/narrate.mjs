// One private edition per run. No service call is made unless explicitly requested.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {localFile} from './chapter-files.mjs';
import {plan} from './voice-plan.mjs';
import {editionFrames} from '../src/lib/edition-audit.mjs';
import {masterPlan} from '../src/lib/cut-master.mjs';
import {encoderOptions, filmFormat} from '../src/lib/film-format.mjs';

const root = resolve(import.meta.dirname,'..');
const read = path => JSON.parse(readFileSync(path));
const recorder = ['scripts/record-chapter.mjs','scripts/chapter-studio.mjs','scripts/chapter-media.mjs',
  'src/lib/chapter-record.mjs','src/lib/film-format.mjs','src/lib/film-splice.mjs',
  'src/lib/press-cues.mjs','src/lib/reel-queue.mjs','src/lib/reel-size.mjs'];

export function selection(args) {
  const string = {type:'string'}, flag = {type:'boolean'};
  const {positionals,values} = parseArgs({args,allowPositionals:true,options:{
    'listen-only':flag,preview:flag,submit:flag,workers:string,encoder:string,studio:string,python:string,picture:string,candidate:flag,
  }});
  const [lang,cut] = positionals;
  if (positionals.length!==2 || !['zh','en'].includes(lang) || !['full','short'].includes(cut))
    throw Error('Usage: node scripts/narrate.mjs <zh|en> <short|full> [--picture web-film|legacy] [--candidate | --listen-only | --preview] [--submit]');
  const listen = !!values['listen-only'];
  if (listen && values.preview) throw Error('Choose listening or rehearsal');
  if (values.picture && !['web-film','legacy'].includes(values.picture)) throw Error('Choose web-film or legacy');
  if (values.candidate && (listen||values.preview)) throw Error('A candidate is a full-resolution screening');
  const workers = values.workers ?? '4';
  if (!/^(?:[1-9]|[12]\d|3[0-2])$/.test(workers)) throw Error('Select 1 to 32 picture workers');
  const encoder = values.encoder ?? 'x264';
  encoderOptions(encoder);
  const preview = values.preview ? '1' : '0';
  const stem = (cut==='short'?'sonnet-short':'sonnet-reader') + (lang==='en'?'-en':'');
  const names = cut==='short' ? ['short'] : Array.from({length:9},(_,i)=>'0'+(i+1));
  const python = join(root,'.cache/voice-tools',process.platform==='win32'?'Scripts/python.exe':'bin/python');
  return {lang,cut,stem,names,workers,encoder,preview,listen,submit:!!values.submit,
    ...(values.picture==='web-film'?{webFilm:true}:{}),...(values.candidate?{candidate:true}:{}),
    python:values.python ?? (existsSync(python)?python:'python'),
    studio:resolve(values.studio ?? root), edition:lang+'-'+cut,
    branch:listen?'listen-only':values.preview?'preview':'',
    movie:listen?null:values.preview?'preview-1080p.mp4':'film-4k.mp4'};
}

export function partsFor(config,clock,preflight) {
  const {parts,file,frames}=preflight.editions[config.lang];
  assert.equal(file,config.stem);
  assert.equal(frames,clock.frames);
  assert.equal(parts.length,9);
  const edit=masterPlan(parts);
  assert.equal(edit.frames,frames);
  assert.deepEqual(edit.chapters.map(({id,start,end})=>({id,start,end})),editionFrames(clock));
  return parts.map(part=>{
    const from=part.chapters[0].id,to=part.chapters.at(-1).id;
    assert.equal(part.file,'cut-'+config.lang+'-'+from+'-'+to+'.mp4');
    return [from,to];
  });
}

// Replace the movie last, on the same volume. A failed mix, capture, mux or
// verification never opens the previous screening copy for writing.
export function publishChecked(out,edition,movie,produce) {
  mkdirSync(out,{recursive:true});
  const work=mkdtempSync(join(out,'stage-'));
  const stage=join(work,edition),dest=join(out,edition);
  try {
    produce(work,stage);
    if (movie) localFile(stage,movie);
    mkdirSync(dest,{recursive:true});
    for (const name of readdirSync(stage)) {
      if (name!==movie) renameSync(localFile(stage,name),join(dest,name));
    }
    if (movie) renameSync(localFile(stage,movie),join(dest,movie));
  } finally {
    rmSync(work,{recursive:true,force:true,maxRetries:3});
  }
}

export function produce(config) {
  const {lang,cut,names,stem,workers,studio,preview,encoder,listen,python,edition,movie}=config;
  const target=join(root,config.candidate?'.web-film/screenings':'.renders/narration',config.branch);
  const source=join(studio,config.webFilm?'.web-film/editions':'.renders');
  const cache=join(root,'.cache/sonnet-voice');
  const env={...process.env,SONNET_PREVIEW:preview,SONNET_ENCODER:encoder,PYTHONUTF8:'1',OPENBLAS_NUM_THREADS:'1'};
  const run=(program,args,cwd=root)=>execFileSync(program,args,{env,cwd,windowsHide:true,stdio:'inherit'});
  const node=(script,...args)=>run(process.execPath,[join(root,'scripts',script+'.mjs'),...args]);
  const inputs=[localFile(source,stem+'.chapters.json')];
  const clock=read(inputs[0]);
  const chapters=[];
  if (!listen) {
    inputs.push(localFile(source,stem+'.html'));
    if (config.webFilm) {
      inputs.push(localFile(source,'picture-sources.json'),localFile(root,'web-film.config.mjs'),
        localFile(root,'scripts/web-film.browser.js'),localFile(root,'scripts/studio-clock.mjs'),localFile(root,'yarn.lock'));
      const verified=read(inputs[2]);
      assert.equal(verified.pages[stem],clock.studio.source);
      assert.equal(verified.pages[stem],createHash('sha256').update(readFileSync(inputs[1])).digest('hex'));
      if (verified.preview!==false && preview!=='1') throw Error('Production sources are required');
    }
    if (cut==='full') {
      const sheet=localFile(source,'preflight.json');
      inputs.push(sheet);
      chapters.push(...partsFor(config,clock,read(sheet)));
      // An isolated feature studio runs a snapshot of the same recorder.
      for (const name of config.webFilm?[]:recorder) {
        const file=localFile(studio,name);
        if (studio!==root) assert.ok(readFileSync(file).equals(readFileSync(join(root,name))),name+' changed');
        inputs.push(file);
      }
    } else if (!config.webFilm) inputs.push(join(root,'scripts/record-short.mjs'),join(root,'src/lib/film-format.mjs'));
  }
  const fingerprint=()=>inputs.map(file=>createHash('sha256').update(readFileSync(file)).digest('hex')).join('/');
  for (const name of names) plan(source,cache,lang,name);
  const plans=names.map(name=>join(cache,lang+'-'+name+'.json'));
  inputs.push(...plans);
  const original=fingerprint();
  const unchanged=()=>assert.equal(fingerprint(),original,'The studio or narration changed during the run');
  const missing=file=>read(file).scenes.flatMap(s=>s.cues).filter(c=>!existsSync(join(cache,lang,c.take+'.wav')));
  for (const file of plans) {
    const pending=missing(file);
    if (!pending.length) continue;
    if (!config.submit) throw Error(pending[0].key+' needs a recording. Use --submit only for paid synthesis.');
    run('pwsh',['-NoProfile','-File','scripts/record-narration.ps1','-Plan',file,'-Submit']);
    if (missing(file).length) throw Error('Incomplete recording. Check the service result before retrying.');
  }
  const format=filmFormat(preview);
  publishChecked(target,edition,movie,(work,stage)=>{
    unchanged();
    run(python,['scripts/voice-master.py',cache,work,lang,cut]);
    node('voice-mix',source,stage);
    const verify=['scripts/check-narration.py',cache,stage];
    run(python,verify);
    if (listen) return unchanged();
    console.log(edition,format.width+'x'+format.height,encoder,workers+' picture workers');
    unchanged();
    if (!config.webFilm) node('check-studio',studio,stem);
    if (config.webFilm) {
      node('dub-film',source,stage,'--web-film',workers);
    } else if (cut==='short') {
      run(process.execPath,[join(root,'scripts/record-short.mjs'),workers,stem],studio);
    } else {
      for (const [from,to] of chapters) {
        unchanged();
        run(process.execPath,['scripts/record-chapter.mjs',lang,from,to,workers],studio);
      }
    }
    unchanged();
    if (!config.webFilm) node('dub-film',studio,stage);
    run(python,['scripts/check-narration.py',cache,stage,'--movie',movie]);
    unchanged();
  });
  console.log('Verified',join(target,edition,movie??'listen.mp3'));
}

if (import.meta.main) {
  const config=selection(process.argv.slice(2));
  process.chdir(root);
  produce(config);
}
