import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {captureOptions, checkFormat, encoderOptions, filmFormat, layout, picture, prepareCanvas,
  shortSource} from '../src/lib/film-format.mjs';

test('native UHD is the default and only an explicit preview selects full HD', () => {
  const uhd = {width:3840,height:2160,scale:3};
  for (const input of [undefined,'','0']) assert.deepEqual(filmFormat(input),uhd);
  const preview = filmFormat('1');
  assert.deepEqual(preview,{width:1920,height:1080,scale:1.5});
  assert.throws(()=>filmFormat('yes'),/SONNET_PREVIEW/);
  assert.throws(()=>checkFormat(preview,uhd),/Expected 3840x2160/);
  assert.throws(()=>checkFormat(uhd,preview),/Expected 1920x1080/);
});

test('paint the same viewport at the requested density, including the canvas backing stores', async () => {
  assert.deepEqual(layout,{width:1280,height:720});
  const clip = captureOptions(765).clip;
  assert.deepEqual(clip,{...layout,x:0,y:765,scale:picture.scale});
  assert.equal(clip.width*clip.scale,picture.width);
  assert.equal(clip.height*clip.scale,picture.height);
  let density;
  await prepareCanvas({addInitScript(_fn,value){ density=value; }});
  assert.equal(density,clip.scale);
});

test('encoding changes sample range and matrix without resizing the captured image', () => {
  for (const encoder of ['x264','nvenc']) {
    const args = encoderOptions(encoder);
    assert.equal(args[args.indexOf('-vf')+1],
      'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p');
    assert.equal(args[args.indexOf('-c:v')+1],encoder === 'nvenc' ? 'h264_nvenc' : 'libx264');
  }
  assert.throws(()=>encoderOptions('hevc'));
  const script=Buffer.from('recorder');
  assert.notDeepEqual(shortSource(script,'A'),shortSource(script,'B'));
});

test('neither cut can reuse preview reels for a master or mix encoder settings', () => {
  const source = `
    import {cacheName} from './src/lib/chapter-record.mjs';
    import {shortSource} from './src/lib/film-format.mjs';
    const bytes = Buffer.from('same input');
    console.log(JSON.stringify([cacheName({},'Chrome',[bytes]),shortSource(bytes,'Chrome').toString()]));
  `;
  const run = (preview,encoder) => JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',source],{
    cwd:new URL('../',import.meta.url),windowsHide:true,encoding:'utf8',
    env:{...process.env,SONNET_PREVIEW:preview,SONNET_ENCODER:encoder},
  }));
  const keys=[run('0','x264'),run('1','x264'),run('0','nvenc'),run('1','nvenc')];
  for(const i of [0,1]) assert.equal(new Set(keys.map(k=>k[i])).size,4);
});
