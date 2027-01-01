// Render a private screening mix against the exact picture, with one continuous score.
import {dialogueDuck, mixDialogue} from '@finisveld/web-film';
import {readFileSync, renameSync, writeFileSync, openSync, closeSync, readSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {scoreSampler} from './score-sampler.mjs';
import {editionFrames} from '../src/lib/edition-audit.mjs';

const rate = 48000;
const frameSize = 1600;
const seconds = t => Math.round(t * rate);

export function duck(takes) {
  return dialogueDuck(takes,{
    lead:seconds(.08), tail:seconds(.16), mergeGap:seconds(2.2),
    attack:seconds(.48), release:seconds(1.32), depth:.41
  });
}

export async function mix(dir,folder) {
  const plan = JSON.parse(readFileSync(join(folder,'timing.json')));
  const {stem,frames,takes} = plan;
  const picture = JSON.parse(readFileSync(join(dir,stem+'.chapters.json')));
  assert.equal(plan.first,0);
  assert.equal(plan.fps,30);
  assert.equal(plan.rate,rate);
  assert.equal(frames,picture.frames);
  assert.deepEqual(plan.scenes.map(({id,start,end}) => ({id,start,end})),editionFrames(picture,30));
  const music = scoreSampler(picture.marks,{short:stem.includes('short'),durationMs:frames*1000/30});
  const level = duck(takes);
  const count = frames * frameSize;
  const input = openSync(join(folder,'voice.wav'),'r');
  // This pipe accepts the mono RIFF PCM written by voice-master.py only.
  const head = Buffer.alloc(44);
  assert.equal(readSync(input,head),44);
  assert.equal(head.toString('ascii',0,4),'RIFF');
  assert.equal(head.toString('ascii',8,16),'WAVEfmt ');
  assert.equal(head.readUInt16LE(20),1);
  assert.equal(head.readUInt16LE(22),1);
  assert.equal(head.readUInt32LE(24),rate);
  assert.equal(head.readUInt16LE(34),24);
  assert.equal(head.toString('ascii',36,40),'data');
  assert.equal(head.readUInt32LE(40),count*3);
  const tmp = join(folder,'mix-'+process.pid);
  const enc = spawn('ffmpeg',['-nostdin','-v','error','-n','-f','f32le','-ar','48000','-ac','2',
    '-i','pipe:0','-c:a','pcm_s24le',tmp+'.wav','-c:a','aac','-b:a','256k',
    '-movie_timescale','48000','-movflags','+faststart',tmp+'.m4a'],
    {windowsHide:true,stdio:['pipe','ignore','inherit']});
  const done = once(enc,'close');
  let peak = 0, limited = 0;
  const data = Buffer.alloc(2 * rate * 3);
  try {
    for (let first = 0; first < count; first += rate*2) {
      const n = Math.min(rate*2,count-first);
      assert.equal(readSync(input,data,0,n*3),n*3);
      const voice = new Float32Array(n);
      for (let i = 0; i < n; i++) voice[i] = data.readIntLE(3*i,3) / 8388608;
      const block = mixDialogue(music(first,n),voice,{
        start:first, musicLevel:level, limiter:{threshold:.84,knee:.04}
      });
      peak = Math.max(peak,block.peak);
      limited += block.limited;
      const pcm = block.pcm;
      if (!enc.stdin.write(Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength))) await once(enc.stdin,'drain');
    }
  } finally {
    closeSync(input);
    enc.stdin.end();
  }
  if ((await done)[0] !== 0 || !(peak > 0 && peak < 1)) throw Error('Check the audio master');
  for (const ext of ['wav','m4a']) renameSync(tmp+'.'+ext,join(folder,'mix.'+ext));
  const result = {stem,frames,rate,samples:count,peak,limited};
  writeFileSync(join(folder,'mix.json'),JSON.stringify(result,null,2)+'\n');
  console.log(result);
}

if (import.meta.main) {
  const [dir,...folders] = process.argv.slice(2);
  if (!dir || !folders.length) throw Error('Pass the schedule directory followed by finished narration folders');
  for (const folder of folders) await mix(dir,folder);
}
