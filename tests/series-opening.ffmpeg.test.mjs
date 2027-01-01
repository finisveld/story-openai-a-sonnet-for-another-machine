// Exercise continuous muxing on generated plates and stereo test samples.
// No reader renders, project media, network or production folders are used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scoreBlocks} from '../scripts/series-opening.mjs';
import {muxChapter} from '../scripts/chapter-mux.mjs';
import {createScoreMeter} from '../src/lib/score-meter.mjs';
import {asVtt} from '../src/lib/caption-press.mjs';
import {chapterSheet} from '../src/lib/film-sheet.mjs';
import {seriesIssues} from '../src/lib/print-match.mjs';

const skip=process.env.RUN_CHAPTER_FFMPEG==='1'?false:'Set RUN_CHAPTER_FFMPEG=1 to test uninterrupted muxing';
const at=17,frames=71;
import {createScoreBed} from '../src/lib/score-bed.mjs';

test('one 76,800-sample mark replaces the bed on the reader clock',()=>{
  const tracks={bed:new Float32Array([.25,.25]),ident:new Float32Array(76800*2).fill(.5)};
  const score=createScoreBed({tracks,cues:[
    {id:'report-title',key:'bed',startMs:0},
    {id:'ident',key:'ident',gain:.29,startMs:300,loop:false},
    {id:'textbook',key:'bed',startMs:1900}
  ]});
  const meter=createScoreMeter();
  const raw=Buffer.concat([...scoreBlocks({frames,score,meter})]);
  assert.equal(raw.length,frames*1600*8);
  assert.equal(meter.finish().frames,frames*1600);
  const left=frame=>raw.readFloatLE(frame*8);
  const start=300*48,end=1900*48;
  assert.equal(left(start-1),.25);
  assert.equal(left(start),Math.fround(.5*.29));
  assert.equal(left(end-1),left(start));
  assert.equal(left(end),.25);
});

for (const [width,height,short] of [[1280,720,true],[1920,1080,false],[3840,2160,true]]) {
  test('the reader mark follows the full title and yields exactly 48 frames at '+width+' px',{skip},async t=>{
    const work=mkdtempSync(join(tmpdir(),'series-join-'));
    t.after(()=>rmSync(work,{recursive:true,force:true,maxRetries:3}));
    const run=(...args)=>execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-n',...args],
      {cwd:work,windowsHide:true});
    // Black question, grey quote, white title, black assignment. At the
    // title cut the red mark is already present in the captured reel.
    const source='color=c=black:s='+width+'x'+height+":r=30,drawbox=c=gray:t=fill:enable='between(n,5,10)',"+
      "drawbox=c=white:t=fill:enable='between(n,11,16)',drawbox=c=red:t=fill:enable='between(n,17,64)'";
    const encoder=['-c:v','libx264','-preset','ultrafast','-threads','2','-pix_fmt','yuv420p','-video_track_timescale','90000'];
    run('-f','lavfi','-i',source,'-frames:v',String(frames),...encoder,'reel-0.mp4');
    const ids=['sonnet-reader','reply','report-title','ident','textbook'];
    const names=['Question','Reply','Title','Finisveld Story','Assignment'];
    const sheet=chapterSheet([0,5,11,17,65].map((frame,i)=>({id:names[i],ms:Math.ceil(frame*1000/30)})),
      Math.floor(frames*1000/30),30);
    const captions=asVtt([{start:2167,end:2350,text:'Assignment'}]);
    const meter=createScoreMeter();
    const pcm=scoreBlocks({frames,score:(_,n)=>new Float32Array(n*2),meter});
    const request=short?{lang:'en',iso:'eng',captionLabel:'Nine messages',title:'Short cut'}:{lang:'zh',iso:'zho'};
    const {report,movie}=await muxChapter(work,{request,reelCount:1,sheet,captions,pcm,format:{width,height}});
    assert.equal(meter.finish().frames,frames*1600);
    assert.deepEqual(seriesIssues(report.chapters.map((c,i)=>({
      id:ids[i],start:c.start/1600,end:c.end/1600,
    })),at),[]);
    const samples=run('-i',movie,'-map','0:v:0','-vf','crop=4:4,format=rgb24','-f','rawvideo','pipe:1');
    const stride=4*4*3;
    assert.equal(samples.length,frames*stride);
    for(let i=0;i<frames;i++){
      const rgb=samples.subarray(i*stride,i*stride+3);
      const expected=i<5?[0,0,0]:i<11?[128,128,128]:i<17?[255,255,255]:i<65?[255,0,0]:[0,0,0];
      // Allow the small matrix difference between SD and HD YUV conversions.
      assert.ok(rgb.every((value,c)=>Math.abs(value-expected[c])<28),
        'Incorrect picture at frame '+i+' ('+Array.from(rgb)+')');
    }
  });
}
