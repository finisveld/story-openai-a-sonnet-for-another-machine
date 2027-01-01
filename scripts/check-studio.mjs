// Check one real frame at the selected density before starting a long capture.
import assert from 'node:assert/strict';
import {existsSync, readFileSync, renameSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {localFile} from './chapter-files.mjs';
import {openStudio} from './chapter-studio.mjs';
import {probe} from './chapter-media.mjs';
import {checkJpeg} from '../src/lib/reel-size.mjs';
import {captureOptions, layout, picture, prepareCanvas, shortSource, studioDensity} from '../src/lib/film-format.mjs';
import {fps, reelCapacity, shortHash} from '../src/lib/chapter-record.mjs';

export async function checkStudio(root,stem) {
  assert.match(stem,/^sonnet-(?:reader|short)(?:-en)?$/);
  const file=stem+'.html';
  const html=localFile(root,'.renders/'+file);
  const clock=JSON.parse(readFileSync(localFile(root,'.renders/'+stem+'.chapters.json')));
  const controller=new AbortController();
  const job={signal:controller.signal,stop:error=>controller.abort(error)};
  const check=(timing,jpeg)=>{
    assert.equal(timing.durationMs,clock.durationMs);
    assert.deepEqual(timing.marks,clock.marks);
    assert.equal(Math.ceil(timing.durationMs*fps/1000),clock.frames);
    checkJpeg(jpeg,picture.width,picture.height);
    console.log(stem,'first frame',picture.width,picture.height,clock.frames,'scheduled frames');
  };
  if (stem.startsWith('sonnet-reader')) {
    // The chapter recorder decodes every candidate before placing it in the index.
    const studio=await openStudio(file,readFileSync(html),job.signal,job.stop);
    try {
      const page=await studio.visit('picture check');
      await page.seek(0);
      check(page.timing,await page.capture());
      await page.close();
      job.signal.throwIfAborted();
    } finally { await studio.close(); }
    return;
  }
  const browser=await chromium.launch({
    ...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'}),
    args:[studioDensity]});
  let source;
  try {
    source=shortSource(readFileSync(new URL('./record-short.mjs',import.meta.url)),browser.version());
    const page=await browser.newPage({viewport:layout,deviceScaleFactor:1,offline:true});
    await prepareCanvas(page);
    await page.goto(pathToFileURL(html).href+'?studio',{timeout:60000});
    const timing=await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all(Array.from(document.images,i=>{i.loading='eager';return i.decode()}));
      await window.sonnetDirectorFrame(0);
      return {...window.sonnetTiming(),marks:window.sonnetChapters(),y:scrollY};
    });
    const cdp=await page.context().newCDPSession(page);
    const {data}=await cdp.send('Page.captureScreenshot',captureOptions(timing.y));
    check(timing,Buffer.from(data,'base64'));
  } finally { await browser.close(); }

  // Do not trust the previous index, an MP4 header or a filename alone.
  const size=reelCapacity(clock.frames);
  const hash=shortHash(picture.scale,readFileSync(html),source,size);
  const folder='.renders/'+stem+'-'+hash;
  let ready=0;
  for (let first=0,i=0;first<clock.frames;first+=size,i++) {
    const path=folder+'/'+String(i).padStart(3,'0')+'.mp4';
    if (!existsSync(join(root,path))) continue;
    const reel=localFile(root,path);
    if (await probe(reel,Math.min(size,clock.frames-first),job)) ready++;
    else {
      // Preserve the failed candidate. Only this gap is recaptured.
      renameSync(reel,reel+'.rejected-'+randomUUID());
      console.warn('Rejected cached reel',i);
    }
  }
  console.log(stem,ready,'verified cached reels');
}

if (import.meta.main) await checkStudio(resolve(process.argv[2]),process.argv[3]);
