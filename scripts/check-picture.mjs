// Compare the complete feature with its chapter prints, or one
// chapter print with all its source reels. This does not sample or re-encode.
import {spawn,execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {readFileSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {localFile} from './chapter-files.mjs';
import {picture} from '../src/lib/film-format.mjs';
import {comparePackets} from '../src/lib/print-packets.mjs';

const root=resolve(import.meta.dirname,'..');
const input=name=>localFile(root,'.renders/'+name);
const read=name=>JSON.parse(readFileSync(input(name+'.json'),'utf8'));

async function* packets(file) {
  const before=statSync(file,{bigint:true});
  // The concat demuxer can add parameter sets to a keyframe when moving
  // between MP4 files. Compare both streams using the same Annex B framing.
  const child=spawn('ffmpeg',['-nostdin','-v','error','-xerror','-protocol_whitelist','file',
    '-copyts','-i',file,'-map','0:v:0','-c:v','copy','-bsf:v','h264_mp4toannexb',
    '-f','framehash','-hash','sha256','pipe:1'],{windowsHide:true,stdio:['ignore','pipe','inherit']});
  const done=new Promise(resolve=>{
    child.once('error',error=>resolve(error));
    child.once('close',resolve);
  });
  const reader=createInterface({input:child.stdout,crlfDelay:Infinity});
  const required=new Set(['#tb 0: 1/90000','#codec_id 0: h264','#hash: SHA256','#dimensions 0: '+picture.width+'x'+picture.height]);
  try {
    for await (const line of reader) {
      if (line.startsWith('#')) {required.delete(line.trim()); continue}
      assert.equal(required.size,0,'Missing movie metadata '+[...required].join(', '));
      const fields=line.split(',').map(field=>field.trim());
      assert.equal(fields.length,6,'Malformed frame checksum');
      const [stream,dts,pts,duration,size,hash]=fields;
      assert.equal(stream,'0');
      assert.match(size,/^[1-9]\d*$/);
      yield [pts,dts,duration,'SHA256:'+hash].join(',');
    }
    const status=await done;
    if (status instanceof Error) throw status;
    assert.equal(status,0,'Video packet scan failed for '+file);
    const after=statSync(file,{bigint:true});
    assert.ok(before.mtimeNs===after.mtimeNs && before.size===after.size,'Video changed during inspection');
  } finally {
    reader.close();
    if (child.exitCode===null) child.kill();
    await done;
  }
}

const [lang,chapter='all']=process.argv.slice(2);
if (!['zh','en'].includes(lang)||! /^(all|[1-9])$/.test(chapter))
  throw Error('Use node scripts/check-picture.mjs zh|en [all|1-9]');
const {parts,file,frames}=read('preflight').editions[lang];
assert.equal(parts.length,9);
const desk=read('screening-desk');
function inspected(stem) {
  const row=desk.rows.find(row=>row[lang].stem===stem)?.[lang];
  assert.ok(row?.review,'Run print-desk.mjs --inspect for '+stem);
  const movie=input(stem+'.mp4');
  const {size,mtimeNs}=statSync(movie,{bigint:true});
  const report=read(stem+'.review');
  assert.equal(report.film,stem+'.mp4');
  assert.equal(report.frames,row.frames);
  assert.deepEqual(report.print,{bytes:Number(size),mtimeNs:String(mtimeNs)},'Stale inspection for '+stem);
  return {file:report.film,frames:row.frames,lines:packets(movie)};
}
let sources,output;
if (chapter==='all') {
  sources=parts.map(part=>inspected(part.file.slice(0,-4)));
  output=inspected(file+'-film');
  assert.equal(output.frames,frames);
} else {
  const stem=parts[Number(chapter)-1].file.slice(0,-4);
  output=inspected(stem);
  sources=read(stem).paths.map(path=>{
    assert.match(path,/^\.renders\/chapter-[0-9a-f]{64}\/\d{7}-[0-9a-f]{32}\.mp4$/);
    const reel=localFile(root,path);
    const count=Number(execFileSync('ffprobe',['-v','error','-protocol_whitelist','file',
      '-select_streams','v:0','-show_entries','stream=nb_frames','-of','default=nw=1:nk=1',reel],
      {encoding:'utf8',windowsHide:true}).trim());
    return {file:path,frames:count,lines:packets(reel)};
  });
}
const checked=await comparePackets(sources,output.lines);
assert.equal(checked.frames,output.frames);
assert.equal(checked.parts,sources.length);
console.log(output.file,checked.frames,'video packets matched across',checked.parts,'inputs');
