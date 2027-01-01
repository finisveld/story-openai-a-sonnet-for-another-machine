import {readFileSync} from 'node:fs';
import {parseChapter,firstIds} from '../../scripts/narration.mjs';
import {narrationText} from '../../scripts/excerpts.mjs';
import {contents} from '../lib/contents.mjs';

export function manuscript(en,short){
  const {entries,chapters}=contents(en,short);
  const menu=short?entries:chapters;
  const numbers=short?['short']:firstIds.map((_,i)=>'0'+(i+1));
  const scenes=numbers.flatMap((number,i)=>{
    const path='narration/'+(en?'en':'zh-Hans')+'/'+number+'.md';
    const chapter=parseChapter(narrationText(readFileSync(path,'utf8')),path);
    if(chapter.number!==(short?'S':number)||chapter.scenes[0]?.id!==menu[i][0])
      throw Error('Unexpected chapter in '+path);
    return chapter.scenes;
  });
  if(scenes.length!==entries.length || scenes.some(({id},i)=>id!==entries[i][0]))
    throw Error('The manuscript must match the reader in scene order');
  const sharedIds=new Set(contents(en,!short).entries.map(([id])=>id));
  let shared,chapter;
  const pages=scenes.map(({id,cues},index)=>{
    if(sharedIds.has(id))shared=id;
    const start=menu.find(([key])=>key===id);
    if(start)chapter=start[1];
    return {id,shared,chapter,title:entries[index][1],voice:cues.map(c=>c.text)};
  });
  return {pages,menu};
}
