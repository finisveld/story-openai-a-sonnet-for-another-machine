// Compare the Web Film ranges with the reader clock and decode a hold in each cut.
import assert from 'node:assert/strict';
import {render,plan} from '@finisveld/web-film';
import {checkPartitions} from '@finisveld/web-film/story';
import film from '../web-film.config.mjs';
import {planFrames} from '../src/lib/press-cues.mjs';

// Match the raster setting used by film-picture, film-smoke and the CLI.
process.env.SEEK2MP4_GPU_RASTER ??= '0';

for (const variant of ['zh-full','en-full','zh-short','en-short']) {
  const project = await film({variant,quality:'preview'});
  const {data,fps,frameCount,holds,shots} = project;
  console.log(variant,checkPartitions(project));
  const reference = planFrames(data.duration,fps,data.declared,frameCount);
  const expected = reference[0].runs.filter(run=>run.repeat>1)
    .map(({frame,repeat})=>({start:frame,end:frame+repeat}));
  assert.deepEqual(holds,expected,variant+' disagrees with the reader clock');
  const chapter = shots.find(s=>s.id==='textbook');
  const grid = plan(project,{shot:chapter.id});
  const repeated = grid.blocks.find(b=>b.source!==b.start);
  assert.ok(repeated,variant+' needs a new reference hold');
  const start = repeated.source;
  const sample = holds.find(h=>h.start<=start && h.end>=repeated.end);
  const end = Math.min(frameCount,sample.end+fps);
  assert.ok(end-start<=240,variant+' needs a shorter hold check');
  const {repeatedFrames,comparison,fallback} = await render(project,{
    output:'.web-film/check-'+variant+'.mp4',from:start,to:end,check:true,deferReview:true
  },{quality:'preview'});
  assert.ok(repeatedFrames>0 && comparison?.exact,
    JSON.stringify({variant,start,end,repeatedFrames,comparison,fallback}));
  console.log(variant,holds.length,'intervals matched and',comparison.frames,'decoded frames passed');
}
