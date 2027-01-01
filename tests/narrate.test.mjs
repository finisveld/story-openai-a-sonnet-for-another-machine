import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {selection, publishChecked, partsFor} from '../scripts/narrate.mjs';

test('Web Film can finish an isolated full-resolution candidate without paid speech', () => {
  for(const cut of ['short','full']){
    const choose=(...args)=>selection(['en',cut,'--picture','web-film','--candidate',...args]);
    const selected=choose();
    assert.equal(selected.webFilm,true);
    assert.equal(selected.candidate,true);
    assert.equal(selected.submit,false);
    assert.equal(selected.movie,'film-4k.mp4');
    assert.throws(()=>choose('--preview'));
    assert.throws(()=>choose('--listen-only'));
  }
  assert.equal(selection(['en','short']).webFilm,true);
  assert.equal(selection(['en','short','--listen-only']).webFilm,false);
  assert.equal(selection(['zh','full']).workers,'2');
  for(const provider of ['legacy','missing','']) assert.throws(()=>selection(['en','short','--picture',provider]));
});

test('the ordinary run finishes exactly one UHD edition without purchasing speech', () => {
  for (const language of ['zh','en']) for (const cut of ['short','full']) {
    const entry=selection([language,cut]);
    assert.equal(entry.submit,false);
    assert.equal(entry.listen,false);
    assert.equal(entry.preview,'0');
    assert.equal(entry.branch,'');
    assert.equal(entry.movie,'film-4k.mp4');
    assert.equal(entry.edition,language+'-'+cut);
    assert.equal(entry.stem,(cut==='short'?'sonnet-short':'sonnet-reader')+(language==='en'?'-en':''));
    assert.deepEqual(entry.names,cut==='short'?['short']:['01','02','03','04','05','06','07','08','09']);
  }
});

test('listening, rehearsal, and paid synthesis are separate choices', () => {
  const listen=selection(['en','full','--listen-only']);
  assert.equal(listen.movie,null);
  assert.equal(listen.branch,'listen-only');
  assert.equal(listen.submit,false);
  const preview=selection(['zh','short','--preview','--workers','2','--encoder','nvenc']);
  assert.equal(preview.branch,'preview');
  assert.equal(preview.movie,'preview-1080p.mp4');
  assert.equal(preview.preview,'1');
  assert.equal(preview.workers,'2');
  assert.equal(preview.encoder,'nvenc');
  assert.equal(preview.submit,false);
  assert.equal(selection(['zh','short','--submit']).submit,true);
  for (const invalid of [['--submit=false'],['--workers','0'],['--encoder','other'],
    ['--listen-only','--preview'],['extra'],['--listen']]) {
    assert.throws(()=>selection(['zh','full',...invalid]));
  }
  assert.throws(()=>selection(['en','01']));
  assert.throws(()=>selection(['fr','short']));
  assert.throws(()=>partsFor(selection(['zh','full']),{frames:2},
    {editions:{zh:{file:'sonnet-reader-en',parts:[],frames:2}}}));
});

test('last verified edition survives incomplete work and a failed post-mux check', t=>{
  const root=mkdtempSync(join(tmpdir(),'sonnet-delivery-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const edition='en-short',movie='film-4k.mp4',dest=join(root,edition);
  function put(folder,text,withMovie=true) {
    mkdirSync(folder);
    if (withMovie) writeFileSync(join(folder,movie),text);
    writeFileSync(join(folder,'voice.vtt'),text);
  }
  put(dest,'old');
  assert.throws(()=>publishChecked(root,edition,movie,()=>{throw Error('take failed')}),/take failed/);
  assert.throws(()=>publishChecked(root,edition,movie,(_,stage)=>put(stage,'incomplete',false)));
  assert.throws(()=>publishChecked(root,edition,movie,(_,stage)=>{
    put(stage,'bad');
    throw Error('failed verification');
  }),/failed verification/);
  for (const name of [movie,'voice.vtt']) assert.equal(readFileSync(join(dest,name),'utf8'),'old');
  publishChecked(root,edition,movie,(_,stage)=>put(stage,'new'));
  for (const name of [movie,'voice.vtt']) assert.equal(readFileSync(join(dest,name),'utf8'),'new');
  assert.deepEqual(readdirSync(root),[edition]);
});
