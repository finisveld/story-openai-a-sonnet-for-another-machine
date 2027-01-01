// Package only self-contained, rendered reader pages. Local links stay together.
import fs from 'node:fs';
import {bindPortableChapters} from '../src/lib/chapter-bindings.mjs';
import {setTimeout as delay} from 'node:timers/promises';

const [site='dist', output='.renders'] = process.argv.slice(2);
const root='/openai-a-sonnet-for-another-machine/';
const pages=[
  [root,'sonnet-reader.html'],
  [root+'en/','sonnet-reader-en.html'],
  [root+'short/','sonnet-short.html'],
  [root+'en/short/','sonnet-short-en.html']
];
fs.mkdirSync(output,{recursive:true});
const manuscripts=pages.map(([route,file])=>[route+'manuscript/',file.replace('.html','-manuscript.html')]);
function localPage(route){
  let html=fs.readFileSync(site+route+'index.html','utf8');
  for(const [url,file] of [...pages,...manuscripts]){
    html=html.replaceAll('href="'+url+'"','href="'+file+'"')
      .replaceAll('href="'+url+'#','href="'+file+'#');
  }
  return html;
}
for(const [route,filename] of manuscripts)fs.writeFileSync(output+'/'+filename,localPage(route));
for(const [route,filename] of pages){
  let html=localPage(route);
  if (!route.endsWith('short/')) html=bindPortableChapters(html, file=>fs.readFileSync(site+file));
  for (const name of ['reader.woff2','paper.webp','quill.webp','valve.webp']) {
    const path=root+'press/'+name;
    const type=name.endsWith('.woff2')?'font/woff2':'image/webp';
    html=html.replaceAll(path,'data:'+type+';base64,'+fs.readFileSync(site+path).toString('base64'));
  }
  const sheet=html.match(/<script[^>]*id="score-files"[^>]*>([^<]+)<\/script>/);
  if(!sheet)throw Error('Missing music catalogue');
  for(const path of Object.values(JSON.parse(sheet[1]))){
    if(!/^\/openai-a-sonnet-for-another-machine\/score\/[a-z]+\.mp3$/.test(path))throw Error('Unexpected audio source');
    html=html.replaceAll(path,'data:audio/mpeg;base64,'+fs.readFileSync(site+path).toString('base64'));
  }
  // Story paintings live outside the source-plate catalogue.
  for(const file of fs.readdirSync(site+root+'silk/')){
    if(!/^[a-z-]+\.webp$/.test(file))continue;
    const key=root+'silk/'+file;
    if(html.includes(key))html=html.replaceAll(key,'data:image/webp;base64,'+fs.readFileSync(site+key).toString('base64'));
  }
  const directory=site+root+'assets/';
  for(const {path} of JSON.parse(fs.readFileSync(directory+'index.json','utf8'))){
    const key=root+'assets/'+path;
    if(!html.includes(key))continue;
    const format=path.endsWith('.png')?'png':'jpeg';
    html=html.replaceAll('href="'+key+'" target="_blank"','href="#art-credits"');
    html=html.replaceAll(key,'data:image/'+format+';base64,'+fs.readFileSync(directory+path).toString('base64'));
  }
  if (/<(?:script|img|audio|video)\b[^>]*\bsrc=["'](?!data:)|<link\b[^>]*rel=["'](?:stylesheet|modulepreload)|url\(["']?(?:https?:|\.?\/)/i.test(html)) {
    throw Error('An external dependency would break '+filename);
  }
  // A reader can switch editions while a build is replacing a 30 MB page.
  // Publish only a closed, complete file so its final script cannot be truncated.
  const target=output+'/'+filename;
  const temp=target+'.'+process.pid+'.tmp';
  try {
    fs.writeFileSync(temp,html);
    // On Windows an open browser read can briefly deny replacement.
    for(let attempt=0;;attempt++){
      try { fs.renameSync(temp,target); break; }
      catch(error){
        if(!['EPERM','EBUSY','EACCES'].includes(error.code)||attempt>=20)throw error;
        await delay(250);
      }
    }
  } finally {
    fs.rmSync(temp,{force:true});
  }
  console.log('Local edition '+target);
}
