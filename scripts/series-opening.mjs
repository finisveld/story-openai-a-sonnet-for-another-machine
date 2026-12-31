// The reader has already performed the mark. Stage each captured reel intact
// and sample the same continuous score for masters, shorts and opening proofs.
import {FPS,RATE} from '../src/lib/chapter-finish.mjs';
import {stageReel} from './stage-reel.mjs';

export function stageCapture(work,reels) {
  reels.forEach((path,i)=>stageReel(work,path,i));
}

export function* scoreBlocks({frames,score,meter}) {
  const length=frames*(RATE/FPS);
  for(let start=0;start<length;start+=RATE){
    const count=Math.min(RATE,length-start);
    const pcm=score(start,count);
    if(pcm.length!==2*count)throw Error('Incomplete stereo score');
    meter.push(pcm);
    yield Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength);
  }
}
