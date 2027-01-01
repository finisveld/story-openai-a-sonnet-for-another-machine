// Check local masters and map timecodes back to the corresponding reading edition.
import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {seriesIssues} from '../src/lib/print-match.mjs';
import {cutChapters,selectChapter} from '../src/lib/film-splice.mjs';

const slug='openai-a-sonnet-for-another-machine';
const out=join(import.meta.dirname,'..','.renders');
const editions=[
  ['short','第七十七年','Year Seventy-Seven'],
  ['same-address-same-address','原来的地址','The original address','silk'],
  ['five-stitches-five-stitches','答的礼服','Answer’s outfit','silk'],
  ['echo-on-the-lake-echo-on-the-lake','水上舞台','The floating stage','silk'],
  ['schoolhouse-teacher','一所学校','A school'],
  ['eight-initials-one-stitch','八行诗，一针衣','Eight lines, one stitch'],
  ['valley-valley','山谷里的读者','Readers in the valley'],
  ['cafe-painting-fifteen-marks','画里的十五个字','Fifteen characters'],
  ['three-strips-two-echoes','再写下花兒','Start with 花兒']
];
function check(path){
  const stat=lstatSync(path);
  if(!stat.isFile()||!stat.size) throw Error('Missing or unsafe input '+path);
  return path;
}
function entry([edit,zh,en,edition='study'],lang){
  const short=edit==='short';
  const name=short?(lang==='zh'?'sonnet-short-film':'sonnet-short-en-film'):'cut-'+lang+'-'+edit;
  const src=join(out,name);
  const file=name+'.mp4';
  const data=JSON.parse(readFileSync(check(src+'.json'),'utf8'));
  const {streams,chapters}=JSON.parse(execFileSync('ffprobe',['-v','error','-protocol_whitelist','file',
    '-show_chapters','-show_streams','-of','json',check(src+'.mp4')],{windowsHide:true,encoding:'utf8'}));
  const video=streams.find(s=>s.codec_type==='video');
  if(video?.tags.language!==(lang==='zh'?'zho':'eng')||video.avg_frame_rate!=='30/1'||data.fps!==30||
    !streams.some(s=>s.codec_type==='audio'))throw Error('Mismatched streams '+file);
  let marks=data.marks,frames=data.frames;
  if(!short){
    const all=cutChapters(data.marks,data.durationMs,30);
    const span=selectChapter(all,data.from,data.to);
    if(data.lang!==lang||data.from+'-'+data.to!==edit||span.startFrame!==data.startFrame||span.endFrame!==data.endFrame)
      throw Error('Wrong edit '+file);
    frames=span.endFrame-span.startFrame;
    marks=all.filter(c=>c.startFrame>=span.startFrame&&c.startFrame<span.endFrame)
      .map(c=>({id:c.id,ms:Math.ceil((c.startFrame-span.startFrame)*1000/30)}));
  }
  if(frames!==Number(video.nb_frames)||!marks.length||chapters.length!==marks.length)
    throw Error('Index does not match '+file);
  const indexed=marks.map(({id,ms},i)=>{
    const c=chapters[i];
    if(!/^[a-z][a-z0-9-]*$/.test(id)||!Number.isSafeInteger(ms)||
      Math.abs(ms-Number(c.start_time)*1000)>1.01||!c.tags?.title||
      (!short&&data.titles[id]!==c.tags.title))throw Error('Invalid mark '+id+' in '+file);
    return {id,ms,title:c.tags.title};
  });
  const captions=short?readFileSync(check(src+'.vtt'),'utf8'):undefined;
  if(short){
    const decoded=chapters.map((c,i)=>({id:indexed[i].id,start:Math.round(c.start_time*30),end:Math.round(c.end_time*30)}));
    const issues=seriesIssues(decoded,data.identFrame);
    if(!captions.startsWith('WEBVTT')||issues.length)throw Error('Check captions and series opening for '+file+' '+issues.join(', '));
  }
  return {file,short,edition,title:lang==='zh'?zh:en,frames,marks:indexed,captions};
}
const bills={zh:[],en:[]};
for(const edition of editions){
  if(edition[0]!=='short'&&!['zh','en'].every(lang=>existsSync(join(out,'cut-'+lang+'-'+edition[0]+'.mp4'))))continue;
  for(const lang of ['zh','en']) bills[lang].push(entry(edition,lang));
}
for(const [lang,films] of Object.entries(bills)){
  for(const film of films){
    const route='/'+slug+'/'+(lang==='en'?'en/':'')+(film.short?'short/':'');
    const page='sonnet-'+(film.short?'short':'reader')+(lang==='en'?'-en':'')+'.html';
    const html=readFileSync(check(join(import.meta.dirname,'../.web-film/editions',page)),'utf8');
    for(const mark of film.marks){
      const id=mark.id;
      if(!html.includes('id="'+id+'"'))throw Error('No reading anchor for '+id);
      mark.page=route+'#'+id;
    }
    delete film.captions;
  }
}
writeFileSync(join(out,'screenings.json'),JSON.stringify(bills,null,2)+'\n');
console.log('Local masters verified, '+bills.zh.length+' pairs indexed in .renders/screenings.json');
