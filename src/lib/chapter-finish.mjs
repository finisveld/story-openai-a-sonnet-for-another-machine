import {chapterSheet} from './film-sheet.mjs';
import {quietSpace} from './quiet-space.mjs';

export const FPS = 30;
export const RATE = 48000;
const samplesPerFrame = RATE / FPS;
const fadeMs = 3200;
const isId = s => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(s);

export function cutRequest(args) {
  const [lang, from, to] = args;
  if (args.length !== 3 || !['zh', 'en'].includes(lang) || !isId(from) || !isId(to)) {
    throw Error('Usage: node scripts/finish-chapter.mjs <zh|en> <from> <to>');
  }
  return {lang, from, to, stem: `cut-${lang}-${from}-${to}`, iso: lang === 'en' ? 'eng' : 'zho'};
}

// Normalize only Windows separators. Never resolve dot segments, change case
// or sort: recorder position, not the random suffix, identifies each chunk.
const reelName = /^\.renders\/chapter-([0-9a-f]{64})\/([0-9]{7})-[0-9a-f]{32}\.mp4$/;
function orderedReels(paths) {
  const reels = [];
  let cache;
  for (const [i, value] of paths.entries()) {
    const path = typeof value === 'string' ? value.replaceAll('\\', '/') : '';
    const match = reelName.exec(path);
    if (!match) throw Error(`Invalid recorder path at index ${i}`);
    cache ??= match[1];
    if (cache !== match[1]) throw Error(`Mixed chapter caches at index ${i}`);
    if (Number(match[2]) !== i) throw Error(`Expected reel sequence ${i}, got ${match[2]}`);
    reels.push(path);
  }
  return reels;
}

export function checkIndex(index, request) {
  if (!index || ['lang', 'from', 'to'].some(k => index[k] !== request[k])) {
    throw Error('Cut index does not match the requested selection');
  }
  const {fps, durationMs, epoch, marks, titles, events, holds, paths, from, to} = index;
  if (fps !== FPS || !Number.isFinite(durationMs) || durationMs <= 0 ||
      durationMs > Number.MAX_SAFE_INTEGER / RATE || !Number.isFinite(epoch) || epoch < 0 || epoch > durationMs ||
      !Array.isArray(marks) || !Array.isArray(events) || !Array.isArray(holds) ||
      !titles || typeof titles !== 'object' || Array.isArray(titles) || !Array.isArray(paths) || !paths.length) {
    throw Error('Invalid cut index or frame rate');
  }
  const ids = new Set();
  let previous = -1;
  for (const mark of marks) {
    if (!isId(mark?.id) || ids.has(mark.id) || !Number.isFinite(mark.ms) ||
        mark.ms < 0 || mark.ms <= previous || mark.ms >= durationMs) throw Error('Invalid chapter marks');
    ids.add(mark.id);
    previous = mark.ms;
  }
  if (marks[0]?.id === from) throw Error('Cannot export the opening chapter without the series ident');
  if (!ids.has(from) || !ids.has(to) || marks.findIndex(m => m.id === from) > marks.findIndex(m => m.id === to)) {
    throw Error('Unknown or reversed chapter selection');
  }
  previous = -1;
  for (const event of events) {
    if (!Number.isFinite(event?.second) || event.second < 0 || event.second < previous ||
        typeof event.text !== 'string') throw Error('Invalid timed event');
    previous = event.second;
  }
  return orderedReels(paths);
}

// At 30 fps, a fractional mark belongs to the first sample at or after it.
function firstSample(ms, frame) {
  return (frame - 1) * 1000 / FPS < ms && ms <= frame * 1000 / FPS;
}

// chapters and span are the full-film cutChapters and inclusive selectChapter
// results. The reels already contain precisely this interval: never seek again.
export function cutTimeline(index, chapters, span) {
  const {startFrame, endFrame, from, to, titles} = index;
  const first = chapters.findIndex(c => c.id === from);
  const last = chapters.findIndex(c => c.id === to);
  if (first <= 0 || last < first || !Number.isSafeInteger(startFrame) || startFrame <= 0 ||
      !Number.isSafeInteger(endFrame) || endFrame <= startFrame ||
      startFrame !== span.startFrame || endFrame !== span.endFrame) {
    throw Error('Selection does not match recorded frame bounds');
  }
  const frames = endFrame - startFrame;
  const local = [];
  const marks = [];
  let cursor = startFrame;
  for (const c of chapters.slice(first, last + 1)) {
    if (c.startFrame !== cursor || !Number.isSafeInteger(c.endFrame) || c.endFrame <= cursor ||
        !firstSample(c.startMs, cursor) || !firstSample(c.endMs, c.endFrame)) {
      throw Error('Empty, discontinuous or misaligned chapter');
    }
    const {id} = c;
    if (!Object.hasOwn(titles, id) || typeof titles[id] !== 'string' || !titles[id].trim()) {
      throw Error(`Missing localized title for ${id}`);
    }
    const start = (cursor - startFrame) * 1000 / FPS;
    const end = (c.endFrame - startFrame) * 1000 / FPS;
    // chapterSheet floors marks to frames: ceil is its inverse. For VTT the
    // first sample at or after a cue boundary must be that very frame instead.
    marks.push({id: titles[id], ms: Math.ceil(start)});
    local.push({id, startMs: Math.floor(start), endMs: Math.floor(end)});
    cursor = c.endFrame;
  }
  if (cursor !== endFrame) throw Error('Incomplete final chapter');
  const sheet = chapterSheet(marks, Math.floor(frames * 1000 / FPS), FPS);
  if (sheet.frames !== frames || sheet.chapters.length !== local.length) throw Error('Chapter rounding error');
  return {frames, local, sheet};
}

export function bedPlan({durationMs, epoch, events, startFrame, endFrame}) {
  const start = startFrame * samplesPerFrame;
  const count = (endFrame - startFrame) * samplesPerFrame;
  const intervals = [];
  if (events.length) {
    // Use the reader's message span, not the short film's hard-coded seconds.
    // A lone message has no closing mark; use the short's 6.5s display cap.
    const left = epoch + events[0].second * 1000;
    const right = epoch + events.at(-1).second * 1000;
    const end = Math.min(durationMs, right === left ? left + 6500 : right);
    if (left < end) intervals.push({start: left, end});
  }
  // The sample budget is fixed by the video. Silence replaces the missing
  // tail INSIDE that budget; it doesn't extend the fade or the AAC timeline.
  const available = Math.min(count, Math.max(0, Math.floor(durationMs * RATE / 1000) - start));
  // The mix and events stay absolute. Anchor the independent cut envelope
  // at the first and last real samples (both zero), before any silent fill.
  const edge = available > 1 ? quietSpace((available - 1) * 1000 / RATE, [], fadeMs) : () => 0;
  const levelAt = ms => {
    const offset = Math.round(ms * RATE / 1000) - start;
    return 0.8 * edge(offset * 1000 / RATE);
  };
  return {start, count, available, durationMs, intervals, fadeMs, crossfadeMs: 1000, levelAt};
}

export function* pcmBlocks(sample, {start, count, available}) {
  for (let offset = 0; offset < count; offset += RATE) {
    const size = Math.min(RATE, count - offset);
    const read = Math.min(size, Math.max(0, available - offset));
    const data = read ? sample(start + offset, read) : new Float32Array();
    if (!(data instanceof Float32Array) || data.length !== read * 2 ||
        data.some(x => !Number.isFinite(x) || Math.abs(x) > 1)) throw Error(`Invalid PCM at ${start + offset}`);
    if (read === size) yield data;
    else {
      const padded = new Float32Array(size * 2);
      padded.set(data);
      yield padded;
    }
  }
}
