import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {checkPlates} from '../src/lib/asset-proof.mjs';
const root=(process.argv[2]||'dist')+'/openai-a-sonnet-for-another-machine/';
const images=JSON.parse(readFileSync(root+'assets/index.json'));
for(const locale of ['','en/']){
  const html=readFileSync(root+locale+'index.html','utf8');
  const paths=[...html.matchAll(/(?:src|href)="\/openai-a-sonnet-for-another-machine\/assets\/([^"]+)"/g)].map(m=>m[1]);
  const issues=checkPlates(images,paths);
  if(issues.length)throw Error(issues.join('\n'));
  for(const item of images){
    const hash=createHash('sha256').update(readFileSync(root+'assets/'+item.path)).digest('hex');
    if(hash!==item.sha256)throw Error(item.path+' differs from its original');
    if(!html.includes('href="'+item.page+'"')||!html.includes('href="'+item.source+'"'))throw Error('Missing source for '+item.path);
  }
  console.log(locale||'zh-Hans',images.length,'originals, links and checksums verified');
}
