// Capture real director poses in independent resumable reels. No external requests.
import {randomBytes} from 'node:crypto';
import {lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';
import * as splice from '../src/lib/film-splice.mjs';
import * as cues from '../src/lib/press-cues.mjs';
import * as reels from '../src/lib/reel-queue.mjs';
import {CutError, cacheName, checkpoints, checkQueues, fps, parseArgs, planCut} from '../src/lib/chapter-record.mjs';
import {checkState, openStudio} from './chapter-studio.mjs';
import {encode, probe} from './chapter-media.mjs';

const root = resolve(import.meta.dirname, '..');
const renders = join(root, '.renders');
const nonce = () => randomBytes(16).toString('hex');
const sequence = i => String(i).padStart(7, '0');

// All components below the project root are fixed or generated here. Also check
// on disk: in particular, a Windows directory junction must not redirect writes.
function location(path, directory = false, optional = false) {
  const info = lstatSync(path, {throwIfNoEntry: false});
  if (!info && optional) return false;
  if (!info || info.isSymbolicLink() || relative(path, realpathSync.native(path)) !== ''
    || (directory ? !info.isDirectory() : !info.isFile() || info.nlink !== 1)) {
    throw new CutError('Missing or unsafe recorder input/output location');
  }
  return true;
}

function unused(path) {
  if (location(path, false, true)) throw new CutError('Output name collision');
}

function sources(html) {
  return [html, ...['scripts/record-chapter.mjs', 'scripts/chapter-studio.mjs', 'scripts/chapter-media.mjs',
    'src/lib/chapter-record.mjs', 'src/lib/film-splice.mjs', 'src/lib/press-cues.mjs',
    'src/lib/reel-queue.mjs'].map(name => {
      const path = join(root, name);
      location(path);
      return readFileSync(path);
    })];
}

// Never use the previous index to find files. Only a previous publication by this
// recorder for this exact selection can be superseded at the fixed index name.
function oldIndex(target, {lang, from, to}) {
  if (!location(target, false, true)) return null;
  const data = readFileSync(target, 'utf8');
  let previous;
  try { previous = JSON.parse(data); } catch { /* not our output */ }
  if (previous?.lang !== lang || previous.from !== from || previous.to !== to || previous.fps !== fps
    || !Array.isArray(previous.paths) || !previous.paths.length
    || !previous.paths.every((path, i) => typeof path === 'string'
      && /^\.renders\/chapter-[0-9a-f]{64}\/\d{7}-[0-9a-f]{32}\.mp4$/.test(path)
      && path.split('/')[2].startsWith(sequence(i) + '-'))) {
    throw new CutError('Refusing to replace an unrelated index');
  }
  return data;
}

function publish(target, options, previous, index) {
  location(renders, true);
  const data = JSON.stringify(index, null, 2) + '\n';
  if (oldIndex(target, options) !== previous) throw new CutError('Index changed during recording');
  if (previous === data) return;
  const temp = join(renders, `${nonce()}.part.json`);
  writeFileSync(temp, data, {flag: 'wx', flush: true});
  location(temp);
  renameSync(temp, target);
}

async function findReels(cache, chunks, job) {
  const folder = join(renders, cache);
  location(renders, true);
  if (!location(folder, true, true)) mkdirSync(folder);
  location(folder, true);
  const candidates = chunks.map(() => []);
  for (const name of readdirSync(folder).sort()) {
    const match = /^(\d{7})-[0-9a-f]{32}\.mp4$/.exec(name);
    if (match) candidates[Number(match[1])]?.push(name);
  }
  const completed = [];
  const paths = [];
  for (const [i, chunk] of chunks.entries()) {
    job.signal.throwIfAborted();
    let chosen;
    for (const name of candidates[i]) {
      const file = join(folder, name);
      location(file);
      if (await probe(file, chunk.end - chunk.start, job)) {
        chosen = name;
        completed.push(i);
        break;
      }
    }
    // Never overwrite a bad reel or feed a partial to ffprobe on a later run.
    chosen ??= `${sequence(i)}-${nonce()}.mp4`;
    paths.push(`.renders/${cache}/${chosen}`);
  }
  return {completed, paths};
}

async function recordReel(path, chunk, page, references, job) {
  const file = join(root, path);
  const temp = file + '.part.mp4';
  location(renders, true);
  location(dirname(file), true);
  unused(file);
  unused(temp);
  await encode(temp, chunk, page, references, job);
  location(temp);
  if (!await probe(temp, chunk.end - chunk.start, job)) throw new CutError('New reel failed ffprobe');
  job.signal.throwIfAborted();
  location(temp);
  unused(file);
  renameSync(temp, file);
}

async function record(options, job) {
  const {file, workers, indexName} = options;
  const api = {cutChapters: splice.cutChapters, selectChapter: splice.selectChapter,
    chapterFrames: cues.chapterFrames, pendingReels: reels.pendingReels};
  for (const [name, method] of Object.entries(api)) {
    if (typeof method !== 'function') throw new CutError(`Missing chapter library API: ${name}`);
  }
  const input = join(renders, file);
  const target = join(renders, indexName);
  location(renders, true);
  location(input);
  const previous = oldIndex(target, options);
  const html = readFileSync(input);
  const inputs = sources(html);
  job.phase = 'headless Chrome / playwright-core';
  const studio = await openStudio(file, html, job.signal, job.stop);
  let index;
  try {
    job.phase = 'reader setup and planning';
    const setup = await studio.visit('reference');
    const timing = JSON.stringify(setup.timing);
    const plan = planCut(options, setup.timing, api);
    const {chunks, transitions} = plan;
    job.phase = 'cache validation';
    const cache = cacheName(plan, studio.version, inputs);
    const {completed, paths} = await findReels(cache, chunks, job);
    const queues = checkQueues(chunks, completed, workers, api.pendingReels(chunks, completed, workers));
    index = {...plan.index, paths};
    console.log(`Reused ${completed.length}/${chunks.length} reels`);

    // Approach each checkpoint across the preceding sample on the reference page.
    // Workers instead seek directly from their own prior (possibly distant) pose.
    job.phase = 'reference poses';
    const references = new Map();
    const pending = new Set(queues.flat());
    for (const [i, chunk] of chunks.entries()) {
      if (!pending.has(i)) continue;
      for (const {frame, pose} of checkpoints(chunk, transitions)) {
        if (frame > 0) await setup.seek(frame - 1);
        const state = await setup.seek(frame, true);
        if (references.has(pose)) checkState(references.get(pose), state, frame);
        else references.set(pose, state);
      }
    }
    await setup.close();
    job.phase = 'worker capture';
    let finished = completed.length;
    async function work(queue, worker) {
      if (!queue.length) return;
      // Pages in one browser contend for the same compositor during a UHD readback.
      // Reuse the reference browser for the first worker and isolate the others.
      const owner = worker === 0 ? studio : await openStudio(file, html, job.signal, job.stop);
      try {
        if (owner.version !== studio.version) throw new CutError('Browser version changed during recording');
        const page = await owner.visit(`worker ${worker}`);
        if (JSON.stringify(page.timing) !== timing) throw new CutError('Reader timing changed between pages');
        for (const i of queue) {
          job.signal.throwIfAborted();
          await recordReel(paths[i], chunks[i], page, references, job);
          console.log(`Ready ${++finished}/${chunks.length}, worker ${worker}, reel ${i}`);
        }
        await page.close();
      } finally {
        if (owner !== studio) await owner.close();
      }
    }
    // Stop siblings on the first error, but join *all* their cleanup paths.
    await Promise.all(queues.map((queue, i) => work(queue, i).catch(job.stop)));
    job.signal.throwIfAborted();
  } finally {
    await studio.close();
  }
  job.signal.throwIfAborted();
  job.phase = 'index publication';
  for (const path of index.paths) location(join(root, path));
  publish(target, options, previous, index);
  console.log(`Complete: [${index.startFrame}, ${index.endFrame})`);
}

const controller = new AbortController();
const job = {signal: controller.signal, stop: error => controller.abort(error), phase: 'arguments and inputs'};
const interrupt = () => job.stop(new CutError('Recording interrupted'));
const signals = ['SIGINT', 'SIGTERM', 'SIGHUP', ...(process.platform === 'win32' ? ['SIGBREAK'] : [])];
for (const signal of signals) process.on(signal, interrupt);
try {
  await record(parseArgs(process.argv.slice(2)), job);
} catch (error) {
  const cause = job.signal.reason ?? error;
  console.error(cause instanceof CutError ? cause.message : `Recording failed during ${job.phase}`);
  process.exitCode = 1;
} finally {
  for (const signal of signals) process.off(signal, interrupt);
}
