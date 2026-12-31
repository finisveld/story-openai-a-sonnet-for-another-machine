export function titleBoundary(chapters) {
  if(!Array.isArray(chapters)||chapters.length===0)
    throw Error('Invalid chapter layout: expected a non-empty chapter list');

  const ids=new Set();
  let previousEnd;
  for(let i=0;i<chapters.length;i++){
    const chapter=chapters[i];
    if(!chapter||typeof chapter.id!=='string'||chapter.id.length===0||
      !Number.isSafeInteger(chapter.start)||!Number.isSafeInteger(chapter.end)||
      chapter.start<0||chapter.end<=chapter.start)
      throw Error(`Invalid chapter layout at index ${i}`);
    if(i===0&&chapter.start!==0)
      throw Error('Invalid chapter layout: first chapter must start at frame 0');
    if(ids.has(chapter.id))
      throw Error(`Invalid chapter layout: duplicate chapter ${chapter.id}`);
    if(i>0&&chapter.start!==previousEnd)
      throw Error(`Invalid chapter layout: chapters are not contiguous at index ${i}`);
    ids.add(chapter.id);
    previousEnd=chapter.end;
  }

  const reportIndex=chapters.findIndex(({id})=>id==='report-title');
  const textbookIndex=chapters.findIndex(({id})=>id==='textbook');
  if(reportIndex<0||textbookIndex<0)
    throw Error('Missing report-title or textbook marker');
  if(reportIndex>textbookIndex)
    throw Error('Title boundary markers are reversed');
  const mark=chapters[reportIndex+1];
  if(textbookIndex!==reportIndex+2||mark?.id!=='ident')
    throw Error('Expected adjacent report-title, ident and textbook in the reader. Refresh the capture.');
  if(mark.end-mark.start!==48)throw Error('Expected a 48-frame reader ident');
  return mark.start;
}
