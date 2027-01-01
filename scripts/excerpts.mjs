import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';

export function readExcerpts(){
  const file='private/sonnet-excerpts.json';
  if (!existsSync(file)) return null;
  const bytes=readFileSync(file);
  const {sha256}=JSON.parse(readFileSync('scripts/excerpts.json'));
  if (createHash('sha256').update(bytes).digest('hex')!==sha256)
    throw Error('Unexpected text source. Check the private excerpts before building.');
  return JSON.parse(bytes);
}

export function narrationText(source){
  const data=readExcerpts();
  if (!data) return source;
  return source
    .replace('The employee said they could keep going as long as they liked.', '“'+data.messages[189].split('. ')[0]+'.”')
    .replace('The guest asked for translations so they could follow the Chinese conversation.', '“'+data.messages[648].replace("'",'’')+'”');
}
