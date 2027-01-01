// Contracts shared by the chapter recorder and its offline tests. No browser or disk I/O.
import {createHash} from 'node:crypto';
import {captureOptions,layout,picture,pictureEncoder,studioDensity} from './film-format.mjs';

export const fps = 30;
// Keep CSS layout and chapter timing identical across review and master captures.
export const captureScale = picture.scale;
export const viewport = layout;
export const maxFrames = 900;
export class CutError extends Error {}

function requireCut(ok, message) {
  if (!ok) throw new CutError(message);
}

function validId(id) {
  return typeof id === 'string' && id.length <= 64 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id);
}

export function parseArgs(args) {
  const [lang, from, to, count] = args;
  requireCut(args.length === 4 && (lang === 'zh' || lang === 'en') && validId(from) && validId(to)
    && typeof count === 'string' && /^(?:[1-9]|[12][0-9]|3[0-2])$/.test(count),
    'Usage: node scripts/record-chapter.mjs <zh|en> <from> <to> <workers:1-32>');
  return {
    lang, from, to, workers: Number(count),
    file: lang === 'zh' ? 'sonnet-reader.html' : 'sonnet-reader-en.html',
    indexName: `cut-${lang}-${from}-${to}.json`,
  };
}

// Only these fields cross the studio/index boundary. None are relative to the cut.
export function timingOf(raw) {
  const {durationMs, epoch, marks, titles, events, holds} = raw ?? {};
  requireCut(Number.isFinite(durationMs) && durationMs > 0 && durationMs <= 86_400_000
    && Number.isFinite(epoch) && Array.isArray(marks) && marks.length > 0
    && titles && typeof titles === 'object' && !Array.isArray(titles)
    && Array.isArray(events) && Array.isArray(holds), 'Invalid reader timing (maximum 24 hours)');
  const seen = new Set();
  let last = 0;
  const chapters = marks.map(mark => {
    const {id, ms} = mark ?? {};
    requireCut(validId(id) && !seen.has(id) && Number.isFinite(ms) && ms >= last && ms <= durationMs,
      'Invalid reader chapter marks');
    requireCut(Object.hasOwn(titles, id) && typeof titles[id] === 'string' && titles[id].trim(),
      'Missing local chapter title');
    seen.add(id);
    last = ms;
    return {id, ms};
  });
  let previous = -Infinity;
  return {
    durationMs, epoch, marks: chapters,
    titles: Object.fromEntries(chapters.map(({id}) => [id, titles[id]])),
    events: events.map(event => {
      const {second, text} = event ?? {};
      requireCut(Number.isFinite(second) && typeof text === 'string', 'Invalid reader event');
      return {second, text}; // seconds relative to the original epoch
    }),
    holds: holds.map(hold => {
      const {start, end} = hold ?? {};
      requireCut(Number.isFinite(start) && Number.isFinite(end) && start >= previous && end >= start,
        'Invalid static holds');
      previous = end;
      return {start, end};
    }),
  };
}

// Check the neighbours using the actual sampling expression, not ceil(ms * fps / 1000).
function isBoundary(frame, ms) {
  return Number.isSafeInteger(frame) && frame >= 0 && frame * 1000 / fps >= ms
    && (frame === 0 || (frame - 1) * 1000 / fps < ms);
}

// One- and two-frame x264 tails lack the two-frame decode delay of earlier
// reels. Use the same frame budget for the full cut and the short.
export function reelCapacity(count) {
  requireCut(Number.isSafeInteger(count) && count > 0, 'Invalid frame budget');
  let size = maxFrames;
  while (count > size && count % size > 0 && count % size < 3) size--;
  return size;
}

export function shortHash(scale, html, script, size) {
  return createHash('sha256').update(String(scale)).update(html).update(script)
    .update(String(size)).digest('hex').slice(0, 14);
}

export function planCut({lang, from, to}, timing, {cutChapters, selectChapter, chapterFrames}) {
  const {marks, durationMs, holds} = timing;
  const first = marks.findIndex(m => m.id === from);
  const last = marks.findIndex(m => m.id === to);
  requireCut(first >= 0 && last >= first, 'Unknown or reversed chapter range');
  const chapters = cutChapters(marks, durationMs, fps);
  const {startMs, endMs, startFrame, endFrame} = selectChapter(chapters, from, to);
  requireCut(startMs === marks[first].ms && endMs === (marks[last + 1]?.ms ?? durationMs)
    && isBoundary(startFrame, startMs) && isBoundary(endFrame, endMs) && startFrame < endFrame,
    'Empty cut or inconsistent chapter boundaries');
  const chunks = chapterFrames(durationMs, fps, holds, reelCapacity(endFrame - startFrame), startMs, endMs);
  let cursor = startFrame;
  for (const {start, end, runs} of chunks) {
    requireCut(start === cursor && Number.isSafeInteger(end) && end > start && end <= endFrame
      && end - start <= maxFrames, 'Inconsistent absolute chunk range');
    for (const {frame, repeat} of runs) {
      requireCut(frame === cursor && Number.isSafeInteger(repeat) && repeat > 0 && repeat <= end - cursor,
        'Inconsistent static frame run');
      cursor += repeat;
    }
    requireCut(cursor === end, 'Incomplete frame runs');
  }
  requireCut(cursor === endFrame, 'Incomplete cut');
  const transitions = chapters.slice(first, last + 1).map((c, i) => {
    const mark = marks[first + i];
    requireCut(c.id === mark.id && isBoundary(c.startFrame, mark.ms), 'Inconsistent chapter transition');
    return c.startFrame;
  });
  return {index: {lang, from, to, fps, ...timing, startFrame, endFrame}, chunks, transitions};
}

// A checkpoint inside a hold must agree with the one pose that will be photographed.
export function checkpoints(chunk, transitions) {
  const frames = new Set([chunk.start]);
  for (const frame of transitions) if (chunk.start < frame && frame < chunk.end) frames.add(frame);
  let i = 0;
  return Array.from(frames, frame => {
    while (chunk.runs[i].frame + chunk.runs[i].repeat <= frame) i++;
    return {frame, pose: chunk.runs[i].frame};
  });
}

export function checkQueues(chunks, completed, workers, queues) {
  const remaining = new Set(chunks.map((_, i) => i));
  for (const i of completed) requireCut(remaining.delete(i), 'Invalid completed chunk');
  requireCut(Array.isArray(queues) && queues.length <= workers, 'Invalid worker count');
  for (const queue of queues) {
    requireCut(Array.isArray(queue), 'Invalid reel queue');
    for (const i of queue) requireCut(remaining.delete(i), 'Repeated or invalid reel assignment');
  }
  requireCut(!remaining.size, 'Missing reel assignment');
  return queues;
}

// Frame counts from decoded frames, not duration estimates or just the container header.
export function matchesProbe(json, frames) {
  let streams;
  try { ({streams} = JSON.parse(json)); } catch { return false; }
  if (!Array.isArray(streams) || streams.length !== 1 || !Number.isSafeInteger(frames) || frames < 1) return false;
  const s = streams[0];
  return s?.codec_name === 'h264' && s.pix_fmt === 'yuv420p' && s.color_range === 'tv'
    && s.width === viewport.width * captureScale && s.height === viewport.height * captureScale && s.avg_frame_rate === `${fps}/1`
    && s.nb_read_frames === String(frames) && (s.nb_frames === undefined || s.nb_frames === String(frames));
}

// Hash each byte sequence separately: neither concatenation boundaries nor absolute host
// paths should affect correctness. Scheduling (workers/completed) is not render context.
export function cacheName(plan, browserVersion, sources) {
  const hashes = sources.map(bytes => createHash('sha256').update(bytes).digest('hex'));
  const context = JSON.stringify({viewport, captureScale, pictureEncoder, paint: captureOptions(0),
    studioDensity, fps, maxFrames, plan, browserVersion, hashes});
  return 'chapter-' + createHash('sha256').update(context).digest('hex');
}
