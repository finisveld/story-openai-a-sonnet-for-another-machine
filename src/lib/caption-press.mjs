function pad(value, width = 2) {
  return String(value).padStart(width, '0');
}

function timestamp(ms) {
  // WebVTT hours are elapsed time, not a wrapping clock.
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor(ms / 60_000) % 60;
  const seconds = Math.floor(ms / 1_000) % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(ms % 1_000, 3)}`;
}

function escapeLine(line) {
  // A blank source line would end the cue. Keep its place in the display.
  if (!line.trim()) return '&nbsp;';

  // Escape literal input before adding character references for block keywords.
  return line
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/^(\s*)(WEBVTT|NOTE|STYLE|REGION)\b/, (_, indent, word) =>
      `${indent}&#${word.charCodeAt(0)};${word.slice(1)}`);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function checkInterval(start, end, label) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start) {
    throw new RangeError(`${label} requires safe integer milliseconds with 0 <= start < end`);
  }
}

function checkText(text, label) {
  if (typeof text !== 'string' || !text.trim() || text.includes('\0')) {
    throw new TypeError(`${label} requires nonblank text without NUL`);
  }
}

function* checkedCues(entries, { allowEmpty = false } = {}) {
  if (!Array.isArray(entries)) throw new TypeError('Expected an array of cues');
  if (!allowEmpty && !entries.length) throw new RangeError('At least one cue is required');

  let previousEnd = 0;
  for (const [index, entry] of entries.entries()) {
    if (!isRecord(entry)) throw new TypeError(`Cue ${index} must be an object`);
    const { start, end, text } = entry;
    checkInterval(start, end, `Cue ${index}`);
    if (start < previousEnd) {
      throw new RangeError(`Cue ${index} overlaps a previous cue or is out of order`);
    }
    checkText(text, `Cue ${index}`);
    previousEnd = end;
    yield { start, end, text };
  }
}

// Format a chronological cue list for a film, using literal multilingual titles.
export function asVtt(entries) {
  const blocks = ['WEBVTT'];
  for (const { start, end, text } of checkedCues(entries)) {
    const payload = text.split(/\r\n|[\r\n\u2028\u2029]/).map(escapeLine).join('\n');
    blocks.push(`${timestamp(start)} --> ${timestamp(end)}\n${payload}`);
  }
  return blocks.join('\n\n') + '\n\n';
}

// Intersect with [startMs, endMs) and move the window origin, not the first cue, to zero.
export function trimCues(entries, startMs, endMs) {
  checkInterval(startMs, endMs, 'Window');
  const result = [];
  // Validate the whole track, including cues outside the window.
  for (const { start, end, text } of checkedCues(entries, { allowEmpty: true })) {
    if (end <= startMs || start >= endMs) continue;
    result.push({
      start: Math.max(start, startMs) - startMs,
      end: Math.min(end, endMs) - startMs,
      text,
    });
  }
  return result;
}

function readChapter(chapter, index) {
  if (!isRecord(chapter)) throw new TypeError(`Chapter ${index} must be an object`);
  const { id, startMs, endMs } = chapter;
  if (!Number.isSafeInteger(id) && (typeof id !== 'string' || !id.trim())) {
    throw new TypeError(`Chapter ${index} requires a nonblank string or integer id`);
  }
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) ||
      startMs < 0 || endMs < startMs || endMs > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(`Chapter ${index} requires 0 <= startMs <= endMs in the safe millisecond range`);
  }
  return { id, startMs, start: Math.ceil(startMs), end: Math.ceil(endMs) };
}

// Build a track from one language's title dictionary without changing the chapter list.
export function chapterCues(chapters, titles, maxMs) {
  if (!Array.isArray(chapters)) throw new TypeError('Expected an array of chapters');
  if (!isRecord(titles) || ![null, Object.prototype].includes(Object.getPrototypeOf(titles))) {
    throw new TypeError('Expected a plain title dictionary');
  }
  if (!Number.isSafeInteger(maxMs) || maxMs <= 0) {
    throw new RangeError('maxMs must be a positive safe integer');
  }

  // Empty chapters must not truncate their neighbors. Keep raw times to break rounding ties.
  const ordered = Array.from(chapters, readChapter)
    .filter(({ start, end }) => start < end)
    .sort((a, b) => a.startMs - b.startMs);
  const result = [];
  for (const [index, { id, start, end: chapterEnd }] of ordered.entries()) {
    const limit = Math.min(chapterEnd, ordered[index + 1]?.start ?? chapterEnd);
    if (limit === start) continue;
    // Cap the duration before adding it to avoid unsafe intermediate timestamps.
    const end = start + Math.min(maxMs, limit - start);

    // Only own data properties are titles, even for keys such as "__proto__".
    const property = Object.getOwnPropertyDescriptor(titles, id);
    if (!property || !Object.hasOwn(property, 'value')) {
      throw new TypeError(`Missing own title for chapter "${id}"`);
    }
    const text = property.value;
    checkText(text, `Chapter "${id}"`);
    result.push({ start, end, text });
  }
  return result;
}

// Index local, zero-based frame starts, not the independently rounded subtitle times.
export function createScreenIndex(marks, frames, fps = 30) {
  if (!Array.isArray(marks)) throw new TypeError('Expected an array of screen marks');
  if (!marks.length) throw new RangeError('At least one screen mark is required');
  if (!Number.isSafeInteger(frames) || frames <= 0) {
    throw new RangeError('frames must be a positive safe integer');
  }
  if (!Number.isFinite(fps) || fps <= 0 || fps > 1_000) {
    throw new RangeError('fps must be positive and at most 1000 for millisecond marks');
  }

  const encode = frame => Math.ceil(frame * 1_000 / fps);
  if (!Number.isSafeInteger(encode(frames))) throw new RangeError('Unsafe film duration');

  // Invert the monotone encoder, including at fractional rates. Never snap an invalid
  // millisecond to a nearby frame, or accept the exclusive end of the film.
  function decode(ms, index) {
    let lo = 0;
    let hi = frames;
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo) / 2);
      if (encode(mid) < ms) lo = mid + 1;
      else hi = mid;
    }
    if (lo === frames || encode(lo) !== ms || (lo + 1 < frames && encode(lo + 1) === ms)) {
      throw new RangeError(`Mark ${index} must identify exactly one frame`);
    }
    return lo;
  }

  const starts = new Map();
  const sections = [];
  let previousMs = -1;
  for (let i = 0; i < marks.length; i++) {
    const mark = marks[i];
    if (!isRecord(mark) || !Object.hasOwn(mark, 'id') || !Object.hasOwn(mark, 'ms')) {
      throw new TypeError(`Mark ${i} requires an id and ms`);
    }
    const { id, ms } = mark;
    if (typeof id !== 'string' || !id || /[\s\0]/.test(id)) {
      throw new TypeError(`Mark ${i} requires a nonempty section id without whitespace or NUL`);
    }
    if (starts.has(id)) throw new RangeError(`Duplicate screen id "${id}"`);
    if (id === 'ident' && (i === 0 || i === marks.length - 1)) {
      throw new RangeError('ident must be between two sections');
    }
    if (!Number.isSafeInteger(ms) || ms <= previousMs || (i === 0 && ms !== 0)) {
      throw new RangeError('Mark times must be strictly increasing integer milliseconds starting at zero');
    }
    previousMs = ms;
    const frame = decode(ms, i);
    const start = frame / fps;
    const gap = start - (frame - 1) / fps;
    if (gap <= 0) throw new RangeError(`Mark ${i} has an indistinguishable frame start`);
    starts.set(id, start);

    // The insert has its own seek point but does not change the current book section.
    if (id === 'ident') continue;
    // Chrome can report the frame start floored to whole microseconds. Derive that
    // sample from the frame, not the ceiling milliseconds or a rounded seek time.
    const sampled = Math.floor(frame * 1_000_000 / fps) / 1_000_000;
    const limit = start - 1e-6;
    // Keep the floating-point guard, but never accept a full microsecond early.
    const guarded = start - Math.min(gap / 4, Math.max(1e-9, 4 * Number.EPSILON * start));
    let boundary = guarded > limit ? guarded : start;
    if (sampled > limit) boundary = Math.min(boundary, sampled);
    sections.push({ id, boundary });
  }

  function at(seconds) {
    if (!Number.isFinite(seconds)) throw new TypeError('Expected finite playback seconds');
    // Search from scratch on every call, including backwards seeks. The first and
    // last sections also cover playback times outside the film.
    let lo = 0;
    let hi = sections.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (sections[mid].boundary <= seconds) lo = mid;
      else hi = mid;
    }
    return sections[lo].id;
  }

  function seek(id) {
    if (!starts.has(id)) throw new RangeError('Unknown screen id');
    return starts.get(id);
  }

  return { at, seek };
}
