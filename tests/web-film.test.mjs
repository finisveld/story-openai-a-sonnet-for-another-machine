import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {captionStyle, digest, recordingCanvas} from '../scripts/studio-clock.mjs';
import film from '../web-film.config.mjs';

test('a recording uses a stable 2D surface only when the textbook contains a canvas', () => {
  const other='<section id="other"><canvas></canvas></section>';
  const chapter='<section id="textbook"><canvas></canvas></section>';
  const html='<body>'+other+chapter+'<script type="module"></script></body>';
  const staged=recordingCanvas(html);
  assert.ok(staged.includes('querySelector("#textbook canvas")'));
  assert.ok(staged.includes('willReadFrequently:true'));
  assert.equal(recordingCanvas(html.replace(chapter,'')),html.replace(chapter,''));
  assert.equal(recordingCanvas(html.replace(chapter,'<section id="textbook"></section>')),
    html.replace(chapter,'<section id="textbook"></section>'));
  assert.throws(()=>recordingCanvas(html.replace('</body>','')),/Incomplete/);
});

test('only measured studio captions get a fixed line height', () => {
  const style = captionStyle([28,null]);
  assert.match(style, /#heard .*line-height:28px/);
  assert.doesNotMatch(style, /#two-desks/);
  for (const invalid of [[1], [0,20], ['normal',null], null])
    assert.throws(()=>captionStyle(invalid),/caption/);
});

test('a prepared clock works without Chrome and rejects a different portable reader', async t => {
  const folder = mkdtempSync(join(tmpdir(),'sonnet-film-'));
  const prev = process.env.SONNET_READERS;
  t.after(()=>{
    if (prev === undefined) delete process.env.SONNET_READERS;
    else process.env.SONNET_READERS=prev;
    rmSync(folder,{recursive:true,force:true});
  });
  process.env.SONNET_READERS=folder;
  const input=join(folder,'sonnet-reader');
  const html='<!doctype html><head></head><body>Clock test</body>';
  writeFileSync(input+'.html',html);
  const studio={source:digest(html),heights:[27,20],holds:[{start:0,end:4000}]};
  writeFileSync(input+'.chapters.json',JSON.stringify({
    marks:[{id:'intro',ms:0},{id:'move',ms:4000}],frames:150,durationMs:5000,studio
  }));
  const result=await film({variant:'zh-full',quality:'preview'});
  assert.equal(result.width,1920);
  assert.deepEqual(result.holds,[{start:0,end:120}]);
  assert.deepEqual(result.shots.at(-1),{id:'move',start:120,end:150});
  const previousAudio=process.env.SONNET_AUDIO;
  process.env.SONNET_AUDIO=folder;
  t.after(()=>{
    if (previousAudio===undefined) delete process.env.SONNET_AUDIO;
    else process.env.SONNET_AUDIO=previousAudio;
  });
  const timing={stem:'sonnet-reader',rate:48000,frames:150,scenes:result.shots};
  writeFileSync(join(folder,'timing.json'),JSON.stringify(timing));
  const audition=await film({variant:'zh-full',quality:'preview',audio:true});
  assert.deepEqual(audition.shots,result.shots);
  assert.equal(audition.finish.timeline.cues[0].takes.voice,join(folder,'voice.wav'));
  assert.equal(audition.finish.timeline.cues[0].duration,5);
  assert.equal(result.finish,undefined);
  writeFileSync(join(folder,'timing.json'),JSON.stringify({...timing,stem:'sonnet-reader-en'}));
  await assert.rejects(film({audio:true}),/edition clock/);
  writeFileSync(input+'.html',html+' ');
  await assert.rejects(film(),/reader has changed/);
});
