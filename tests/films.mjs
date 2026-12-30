import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

for(const [name,language] of [['sonnet-short-film','zho'],['sonnet-short-en-film','eng']]){
  const base='.renders/'+name;
  const {fps,scale=1,frames,identFrame,epoch,marks}=JSON.parse(readFileSync(base+'.json'));
  const file=base+'.mp4';
  const {streams,chapters}=JSON.parse(execFileSync('ffprobe',['-v','error','-of','json','-show_streams','-show_chapters',file],{windowsHide:true}));
  const [v,a,s]=streams;
  assert.deepEqual([v.codec_name,v.width,v.height,v.r_frame_rate,Number(v.nb_frames)],['h264',1280*scale,720*scale,fps+'/1',frames]);
  assert.equal(a.codec_name,'aac');
  assert.equal(a.time_base,'1/48000');
  assert.equal(a.start_pts,0);
  assert.equal(a.duration_ts,frames*48000/fps);
  assert.equal(s.tags.language,language);
  assert.equal(s.disposition.default,0);
  assert.equal(chapters.length,marks.length);
  for(const [i,ch] of chapters.entries())assert.ok(Math.abs(Number(ch.start_time)*1000-marks[i].ms)<1.6);
  assert.equal(chapters.find(c=>c.tags.title==='Finisveld Story').start_time*fps,identFrame);
  const subtitles=execFileSync('ffmpeg',['-v','error','-i',file,'-map','0:s:0','-f','srt','pipe:1'],{windowsHide:true,encoding:'utf8'});
  const starts=[...subtitles.matchAll(/^(\d+):(\d+):(\d+),(\d+) -->/gm)].map(([,h,m,s,ms])=>h*3600000+m*60000+s*1000+Number(ms));
  assert.deepEqual(starts,[0,6,41,50,71,127,158,179,213].map(sec=>Math.ceil(epoch+sec*1000)));
  const peak=(ms,duration)=>{
    const b=execFileSync('ffmpeg',['-v','error','-ss',String(ms/1000),'-i',file,'-t',String(duration),'-vn','-ar','16000','-ac','1','-f','f32le','pipe:1'],{windowsHide:true,maxBuffer:4*1024*1024});
    const data=new Float32Array(b.buffer,b.byteOffset,b.length/4);
    assert.ok(data.length>=duration*15980);
    return data.reduce((amp,sample)=>Math.max(Math.abs(sample),amp),0);
  };
  assert.ok(peak(0,5)>.003, 'Newsprint should be audible during the unvoiced cold open');
  assert.ok(peak(identFrame*1000/fps,1.6)>.01);
  assert.ok(peak(11500,12)>.01);
  assert.ok(peak(epoch+179080,33.8)<.0001);
  assert.ok(peak(epoch+218000,22)>.005);
  console.log(name,frames,'frames,',chapters.length,'chapters, local captions, ident, score and silent interval OK');
}
