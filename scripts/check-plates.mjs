import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {checkPlates} from '../src/lib/asset-proof.mjs';

const root=(process.argv[2]||'dist')+'/openai-a-sonnet-for-another-machine/';
const images=JSON.parse(readFileSync(root+'assets/index.json'));
const preview=images.some(item=>item.previewSha256);
if (preview && !process.argv.includes('--allow-preview')) throw Error('Full edition requires yarn assets:pull');
const shortArt=['report/color-study.png','report/source-static-122.png','report/source-static-506.png','community/HaV8ztYaYAAbz8g.jpg'];

// Long editions use the entire catalogue. The short editions use the same
// four originals and must carry their own attribution even when read alone.
for(const locale of ['','en/','short/','en/short/']){
  const html=readFileSync(root+locale+'index.html','utf8');
  const paths=[...html.matchAll(/(?:src|href)="\/openai-a-sonnet-for-another-machine\/assets\/([^"]+)"/g)].map(m=>m[1]);
  const short=locale.includes('short/');
  const required=short ? images.filter(item=>shortArt.includes(item.path)) : images;
  if(short) assert.equal(required.length,shortArt.length,'Missing short edition original');
  const issues=checkPlates(required,paths);
  if(issues.length)throw Error(locale+' '+issues.join('\n'));

  const credits=html.match(/<section id="art-credits">([\s\S]*?)<\/section>/)?.[1];
  assert.ok(credits,'Missing end credits in '+locale);
  for(const item of required){
    const credit=item.path.startsWith('report/')?'OpenAI · A Sonnet for Another Machine':item.credit;
    if(!credits.includes('href="'+item.page+'"') || !credits.includes('href="'+item.source+'"') ||
       !credits.includes(credit))throw Error('Missing end credit in '+locale+' for '+item.path);
  }
  console.log(locale||'zh-Hans',required.length,preview?'placeholders and end credits verified':'originals and end credits verified');
}
for(const item of images){
  const hash=createHash('sha256').update(readFileSync(root+'assets/'+item.path)).digest('hex');
  if(hash!==(preview ? item.previewSha256 : item.sha256))throw Error(item.path+' differs from its original');
}
console.log(images.length,'image checksums verified');
