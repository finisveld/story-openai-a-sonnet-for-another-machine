// node scripts/finish-chapter.mjs zh schoolhouse teacher
import {
  lstatSync, mkdtempSync,
  readFileSync, renameSync, rmSync,
} from 'node:fs';
import {join} from 'node:path';
import {cutChapters, selectChapter} from '../src/lib/film-splice.mjs';
import {scoreSampler} from './score-sampler.mjs';
import {asVtt, chapterCues} from '../src/lib/caption-press.mjs';
import {RATE, cutRequest, checkIndex, cutTimeline, bedPlan, pcmBlocks} from '../src/lib/chapter-finish.mjs';
import {localFile} from './chapter-files.mjs';
import {stageReel} from './stage-reel.mjs';
import {verifyPicture} from './film-picture.mjs';
import {muxChapter} from './chapter-mux.mjs';

const root = join(import.meta.dirname, '..');

function* audio(plan, index) {
  const sample = scoreSampler(index.marks, {durationMs:plan.durationMs, levelAt:plan.levelAt});
  for (const block of pcmBlocks(sample, plan)) {
    yield Buffer.from(block.buffer, block.byteOffset, block.byteLength);
  }
}

async function main(args) {
  const request = cutRequest(args);
  const base = `.renders/${request.stem}`;
  const index = JSON.parse(readFileSync(localFile(root, `${base}.json`), 'utf8'));
  const paths = checkIndex(index, request);
  const verify = () => verifyPicture(index,request.lang+'-full',request.from,request.to);
  verify();
  const chapters = cutChapters(index.marks, index.durationMs, index.fps);
  const span = selectChapter(chapters, request.from, request.to);
  const {frames, local, sheet} = cutTimeline(index, chapters, span);
  const captions = asVtt(chapterCues(local, index.titles, 4000));
  const out = join(root, `${base}.mp4`);
  const vtt = join(root, `${base}.vtt`);
  for (const output of [out, vtt]) {
    const existing = lstatSync(output, {throwIfNoEntry: false});
    if (existing && (!existing.isFile() || existing.isSymbolicLink())) throw Error('Unsafe output path');
  }

  const work = mkdtempSync(join(root, '.renders', 'finish-'));
  try {
    paths.forEach((path, i) => stageReel(work, path, i));
    const {movie, subtitle} = await muxChapter(work, {
      request, reelCount: paths.length, sheet, captions, pcm: audio(bedPlan(index),index),
    });
    verify();
    renameSync(subtitle, vtt);
    renameSync(movie, out);
    console.log(`${base}.mp4: ${frames} frames, ${local.length} chapters`);
  } finally {
    rmSync(work, {recursive: true, force: true, maxRetries: 3});
  }
}

await main(process.argv.slice(2));
