// Extract the guest names from the actual HD chapter print, in playback order.
// The last cell shows the return to the full count. Inspect lettering and
// counts visually, since sampling the planned frames cannot verify the text.
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createRollCall} from '../src/lib/ripple.mjs';
import {localFile} from './chapter-files.mjs';

const root=resolve(import.meta.dirname,'..');
const file=name=>localFile(root,'.renders/'+name);
const read=name=>JSON.parse(readFileSync(file(name+'.json'),'utf8'));
const lang=process.argv[2];
if(!['zh','en'].includes(lang)) throw Error('Supply zh or en');
const entry=read('screening-desk').rows[8][lang];
assert.ok(entry.review,'Refresh the seventh chapter at the screening desk first');
const {stem}=entry;
const report=read(stem+'.review');
const movie=file(stem+'.mp4');
const {size,mtimeNs}=statSync(movie,{bigint:true});
assert.deepEqual(report.print,{bytes:Number(size),mtimeNs:String(mtimeNs)});
const cut=read(stem);
const shot=report.chapters.find(c=>c.id==='wedding-rings');
const mark=cut.marks.find(m=>m.id===shot.id);
const origin=mark.ms*30/1000-cut.startFrame;
assert.equal(Math.ceil(origin),shot.start);
const duration=5667;
const roll=createRollCall(17,2);
const groups=new Map();
const release=Math.ceil(origin+duration*30/1000)-1;
assert.ok(release<shot.end);
for(let frame=shot.start;frame<=release;frame++){
  const {index}=roll((frame-origin)*1000/(30*duration));
  if(index===-1)continue;
  if(!groups.has(index))groups.set(index,[]);
  groups.get(index).push(frame-shot.start);
}
assert.equal(groups.size,17);
assert.equal([...groups.keys()].at(-1),2);
assert.equal(roll((release-origin)*1000/(30*duration)).index,-1);
const picks=[...groups.values()].map(frames=>frames[Math.floor(frames.length/2)]);
picks.push(release-shot.start);
const dir=resolve(root,'.checks');
mkdirSync(dir,{recursive:true});
const output=resolve(dir,'guests-'+lang+'.jpg');
const selection=picks.map(n=>'eq(n,'+n+')').join('+');
execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-threads','2','-ss',Math.floor(shot.start*1e6/30)+'us',
  '-protocol_whitelist','file','-i',movie,'-map','0:v:0','-vf',"select='"+selection+
    "',crop=850:360:120:355,scale=286:-2:flags=lanczos,tile=3x6",'-frames:v','1','-threads','1','-y',output],
  {windowsHide:true,stdio:'inherit'});
assert.ok(statSync(output).size);
console.log(stem,picks.map(n=>n+shot.start),output);
