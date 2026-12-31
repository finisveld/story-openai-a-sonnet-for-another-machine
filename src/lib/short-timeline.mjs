import {editionFrames} from './edition-audit.mjs';
import {chapterSheet} from './film-sheet.mjs';
import {titleBoundary} from './title-boundary.mjs';

export function shortTimeline({fps,marks,durationMs,titles}) {
  if(fps!==30) throw Error('Short film requires 30 fps');
  const chapters=editionFrames({marks,durationMs},fps).map(c=>({...c,title:titles[c.id]}));
  const cut=titleBoundary(chapters);
  const frames=chapters.at(-1).end;
  const finalMarks=chapters.map(({id,start})=>({id,ms:Math.ceil(start*1000/fps)}));
  const sheet=chapterSheet(finalMarks.map(({ms},i)=>({id:chapters[i].title,ms})),
    Math.floor(frames*1000/fps),fps);
  if(sheet.frames!==frames||sheet.chapters.length!==chapters.length||
    sheet.chapters.some(({start,end},i)=>start!==chapters[i].start||end!==chapters[i].end))
    throw Error('Short film chapter rounding changed the frame schedule');
  const scoreMarks=finalMarks.slice();
  return {cut,frames,finalMarks,scoreMarks,sheet};
}
