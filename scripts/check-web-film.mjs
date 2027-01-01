// Compare all the new ranges with the chapter recorder and decode a hold in each cut.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import film from '../web-film.config.mjs';
import {planFrames} from '../src/lib/press-cues.mjs';

for (const variant of ['zh-full','en-full','zh-short','en-short']) {
  const {data,fps,frameCount,holds,shots} = await film({variant,quality:'preview'});
  const reference = planFrames(data.duration,fps,data.declared,frameCount);
  const expected = reference[0].runs.filter(run=>run.repeat>1)
    .map(({frame,repeat})=>({start:frame,end:frame+repeat}));
  assert.deepEqual(holds,expected,variant+' disagrees with the chapter recorder');
  const chapter = shots.find(s=>s.id==='textbook');
  const block = 2*fps;
  const sample = holds.find(h=>h.start>=chapter.start && h.end<=chapter.end && h.end-h.start>=2*block);
  assert.ok(sample,variant+' needs a new reference hold');
  const start = sample.start;
  const end = Math.min(frameCount,sample.end+fps);
  const json = execFileSync(process.execPath,[
    '../../tools/web-film/dist/cli.js','verify','--variant',variant,'--quality','preview',
    '--from',String(start),'--to',String(end),'--incremental','--json'
  ],{encoding:'utf8',stdio:['ignore','pipe','inherit'],windowsHide:true});
  const {repeatedFrames,comparison} = JSON.parse(json);
  assert.ok(repeatedFrames>0 && comparison.exact);
  console.log(variant,holds.length,'intervals matched and',comparison.frames,'decoded frames passed');
}
