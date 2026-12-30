// One local encode at a time. Each chapter independently resumes validated reels.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {localFile} from './chapter-files.mjs';
import {masterPlan} from '../src/lib/cut-master.mjs';
import {editionFrames} from '../src/lib/edition-audit.mjs';
import assert from 'node:assert/strict';

const [lang,what='plan',workers='4']=process.argv.slice(2);
if(!['zh','en'].includes(lang)||! /^(plan|all|join|[1-9])$/.test(what)||! /^(?:[1-9]|[12][0-9]|3[0-2])$/.test(workers))
  throw Error('Usage: node scripts/feature.mjs <zh|en> [plan|all|join|1-9] [workers]');
const root=fileURLToPath(new URL('../',import.meta.url));
const data=name=>readFileSync(localFile(root,'.renders/'+name));
const get=name=>JSON.parse(data(name+'.json'));
const {parts,file,frames}=get('preflight').editions[lang];
assert.equal(file,lang==='zh'?'sonnet-reader':'sonnet-reader-en');
assert.equal(parts.length,9);
const plan=masterPlan(parts);
assert.equal(plan.frames,frames);
assert.deepEqual(plan.chapters.map(({id,start,end})=>({id,start,end})),editionFrames(get(file+'.chapters')));
const fingerprint=()=>createHash('sha256').update(data('preflight.json')).update(data(file+'.html')).digest('hex');
const before=fingerprint();
function run(script,...args){
  assert.equal(fingerprint(),before,'Reader or preflight changed, rerun on one consistent revision');
  execFileSync(process.execPath,['scripts/'+script+'.mjs',lang,...args],{
    cwd:root,env:{...process.env,SONNET_HD:'1'},windowsHide:true,stdio:'inherit'
  });
}
for(const [i,{file,chapters,frames}] of parts.entries()){
  const from=chapters[0].id,to=chapters.at(-1).id;
  assert.match(from,/^[a-z][a-z0-9-]*$/);
  assert.match(to,/^[a-z][a-z0-9-]*$/);
  assert.equal(file,'cut-'+lang+'-'+from+'-'+to+'.mp4');
  if(what==='plan')console.log(i+1,file,frames+(i?0:48),'frames');
  if(what==='all'||Number(what)===i+1){
    run('record-chapter',from,to,workers);
    if(i===0)run('finish-feature','opening');
    else run('finish-chapter',from,to);
  }
}
if(what==='join'||what==='all')run('finish-feature','all');
if(what==='plan')console.log(file+'-film.mp4',frames+48,'frames at 30 fps including the ident');
