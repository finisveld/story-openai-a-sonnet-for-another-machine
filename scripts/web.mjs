// Local packaging for the Story Worker. Upload and activation live in story-website.
import {build} from 'astro';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {readingAssets,slug} from './reading-assets.mjs';

const version=process.argv[2];
if(!/^v\d+\.\d+\.\d+$/.test(version))throw Error('Use yarn build:web v1.0.0');
const output=join('.release',slug,version);
if(existsSync(output))throw Error('Choose a new version. Already built '+output);
await readingAssets({requireOriginals:true});
const site='.cache/web';
await build({outDir:site});
execFileSync(process.execPath,['scripts/check-plates.mjs',site],{stdio:'inherit'});
mkdirSync(dirname(output),{recursive:true});
const stage=mkdtempSync(join(dirname(output),'.building-'));
const files={};
const root='/'+slug+'/';
const prefix=root+'_v/'+version+'/';
function write(path,bytes){
  const target=join(stage,path);
  mkdirSync(dirname(target),{recursive:true});
  writeFileSync(target,bytes);
  files[path]=createHash('sha256').update(bytes).digest('hex');
}

// Follow only reader references. Both press layouts occur in production checkouts.
function asset(url){
  const name=url.startsWith(root)?url.slice(root.length):url.slice(1);
  const path=name.startsWith('assets/')?name:'assets/'+name;
  if(!Object.hasOwn(files,path))write(path,readFileSync(join(site,url)));
  return prefix+path;
}
const media=new RegExp('/(?:'+slug+'/(?:assets/(?:report|community)|motion|silk|score|press|_astro)|press)/[\\w.-]+\\.(?:png|jpg|js|webp|mp3|woff2|css)\\b','g');
for(const lang of ['zh-Hans','en'])for(const cut of ['','short/'])for(const page of ['','manuscript/']){
  const entry=(lang==='en'?'en/':'')+cut+page+'index.html';
  let html=readFileSync(join(site,slug,entry),'utf8').replace(media,asset);
  for(const to of ['zh-Hans','en'])for(const length of ['','short/']){
    const local=root+(to==='en'?'en/':'')+length;
    const target='/'+to+root+length;
    html=html.replaceAll('href="'+local+'"','href="'+target+'"')
      .replaceAll('href="'+local+'#','href="'+target+'#')
      .replaceAll('href="'+local+'manuscript/"','href="'+target+'manuscript/"');
  }
  if((!page && !html.includes('SIL OPEN FONT LICENSE')) || /localhost|127\.0\.0\.1|file:\/\/\/|<video\b|data:audio\//i.test(html))
    throw Error('Unexpected reader content in '+entry);
  for(const [,url] of html.matchAll(/(?:src="|url\()(\/[^")]+)/g)){
    if(!url.startsWith(prefix)||!Object.hasOwn(files,url.slice(prefix.length)))throw Error('Missing asset '+url);
  }
  write(lang+'/'+cut+page+'index.html',html);
}
const catalogue=readFileSync(join(site,slug,'assets/index.json'));
for(const {path,sha256} of JSON.parse(catalogue)){
  if(files['assets/'+path]!==sha256)throw Error('Missing source plate '+path);
}
write('assets/index.json',catalogue);
writeFileSync(join(stage,'manifest.json'),JSON.stringify({slug,version,files},null,2)+'\n');
renameSync(stage,output);
console.log('Local release candidate',output);
