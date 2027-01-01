import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';
import {readingAssets,slug} from '../scripts/reading-assets.mjs';

test('a clean checkout previews both image formats but cannot package a release',async t=>{
  const root=mkdtempSync(join(tmpdir(),'sonnet-preview-'));
  const before=process.cwd();
  const images=JSON.parse(readFileSync('public/'+slug+'/assets/index.json'));
  const sample=['png','jpg'].map(ext=>images.find(row=>row.path.endsWith('.'+ext)));
  t.after(()=>{
    process.chdir(before);
    rmSync(root,{recursive:true,force:true});
  });
  process.chdir(root);
  const folder=slug+'/assets/';
  mkdirSync('public/'+folder,{recursive:true});
  writeFileSync('public/'+folder+'index.json',JSON.stringify(sample));
  await assert.rejects(readingAssets({requireOriginals:true}),/assets:pull/);
  const dir=await readingAssets();
  assert.notEqual(dir,'public');
  const catalogue=JSON.parse(readFileSync(join(dir,folder,'index.json')));
  for(const [i,row] of catalogue.entries()){
    const {width,height,format}=await sharp(join(dir,folder,row.path)).metadata();
    assert.deepEqual([width,height,format],[row.width,row.height,i?'jpeg':'png']);
    assert.equal(row.sha256,sample[i].sha256);
    assert.notEqual(row.previewSha256,row.sha256);
  }
  const file='public/'+folder+sample[0].path;
  mkdirSync('public/'+folder+'report/',{recursive:true});
  writeFileSync(file,'incomplete');
  await assert.rejects(readingAssets(),/assets:pull/);
  assert.equal(readFileSync(file,'utf8'),'incomplete');
});
