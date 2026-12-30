import {masterPlan,insertChapter} from './cut-master.mjs';
import {titleCards,prioritizeMessages,mapCaptions,captionsVtt} from './press-map.mjs';
import {chapterSheet} from './film-sheet.mjs';
import {mapSamples} from './seek-proof.mjs';

export function masterTimeline(parts,index,proof){
  const plan=masterPlan(parts);
  const at=Math.floor(index.holds[1].end*30/1000);
  const count=48;
  if(!(at>0&&at<plan.frames&&at<900))throw Error('Ident must interrupt the first reel');
  const source=plan.chapters.map(c=>({...c,title:index.titles[c.id]}));
  const chapters=insertChapter(source,at,count,{id:'ident',title:'Finisveld Story'});
  const frames=plan.frames+count;
  const marks=chapters.map(c=>({id:c.title,ms:Math.ceil(c.start*1000/30)}));
  const sheet=chapterSheet(marks,Math.floor(frames*1000/30),30);
  if(sheet.frames!==frames||sheet.chapters.length!==chapters.length)throw Error('Chapter rounding');
  const cards=titleCards(source.filter(c=>c.start>=at));
  const messages=index.events.map(({second,text},i)=>{
    const start=Math.ceil((index.epoch+second*1000)*30/1000);
    const next=index.events[i+1]?.second;
    return {start,end:start+Math.min(195,next===undefined?195:Math.floor((next-second)*30)-5),text};
  });
  const captions=captionsVtt(mapCaptions(prioritizeMessages(cards,messages),0,plan.frames,at,count));
  const samples=mapSamples(proof.filter(p=>p.frame<plan.frames),at,count);
  return {frames,at,count,sheet,captions,chapters,samples};
}
