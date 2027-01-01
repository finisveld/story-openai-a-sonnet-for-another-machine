import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {cp,mkdir,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import sharp from 'sharp';
import {readExcerpts} from './excerpts.mjs';
import {checkPlates} from '../src/lib/asset-proof.mjs';

export const slug='openai-a-sonnet-for-another-machine';
const digest=data=>createHash('sha256').update(data).digest('hex');
const art=slug+'/assets';

// Keep generated art outside public/ so a preview cannot replace a source image.
export function previewImage({width,height},n){
  const svg=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 600 400">
    <rect x="-2500" y="-2500" width="5000" height="5000" fill="#eee8d9"/>
    <g fill="none" stroke="#48675e" stroke-width="2">
      <path d="M215 148h-20v20m190-20h20v20m-210 65v20h20m170 0h20v-20"/>
      <path d="M218 218l48-48 54 54 33-33 30 30M218 235h164"/>
      <circle cx="322" cy="178" r="12" fill="#b16947" stroke="none"/>
    </g>
    <text x="300" y="293" text-anchor="middle" font-family="sans-serif" font-size="16" letter-spacing="3" fill="#48675e">FIG. ${String(n).padStart(2,'0')} · PREVIEW</text>
  </svg>`);
  return sharp(svg).flatten({background:'#eee8d9'});
}

export async function readingAssets({requireOriginals=false}={}){
  const images=JSON.parse(readFileSync('public/'+art+'/index.json'));
  const errors=checkPlates(images,images.map(i=>i.path));
  if (errors.length) throw Error(errors.join('\n'));
  const present=images.filter(i=>existsSync('public/'+art+'/'+i.path));
  const excerpts=readExcerpts();
  if (requireOriginals || present.length || excerpts){
    if (!excerpts || present.length!==images.length)
      throw Error('Incomplete production sources. Run yarn assets:pull to restore missing inputs.');
    for (const item of images){
      const bytes=readFileSync('public/'+art+'/'+item.path);
      if(digest(bytes)!==item.sha256)throw Error('Unexpected image data for '+item.path);
      const {width,height}=await sharp(bytes).metadata();
      if(width!==item.width || height!==item.height)throw Error('Unexpected size for '+item.path);
    }
    return 'public';
  }
  const root='.cache/source-preview';
  await mkdir(root,{recursive:true});
  await cp('public',root,{recursive:true,filter:file=>!file.replaceAll('\\','/').startsWith('public/'+art+'/')});
  for(const [i,item] of images.entries()){
    const file=join(root,art,item.path);
    await mkdir(dirname(file),{recursive:true});
    const image=previewImage(item,i+1);
    const data=await (item.path.endsWith('.png')?image.png():image.jpeg()).toBuffer();
    await writeFile(file,data);
    item.previewSha256=digest(data);
  }
  await writeFile(join(root,art,'index.json'),JSON.stringify(images));
  console.log('Building the source preview with numbered placeholders and abridged text.');
  return root;
}
