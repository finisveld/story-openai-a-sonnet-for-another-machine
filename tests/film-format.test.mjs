import assert from 'node:assert/strict';
import test from 'node:test';
import {captureOptions, checkFormat, filmFormat, layout, picture, prepareCanvas} from '../src/lib/film-format.mjs';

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
