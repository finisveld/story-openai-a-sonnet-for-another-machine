// FFmpeg uses a signed 32-bit time base denominator and signed 64-bit timestamps.
const MAX_FPS = 2_147_483_647;
const US_PER_SECOND = 1_000_000n;
const MAX_US = (1n << 63n) - 1n;

function isText(value) {
  return typeof value === 'string' && value.trim() !== '' && !/[\0\uD800-\uDFFF]/u.test(value);
}

function requireList(value, name) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new TypeError(`${name} must be a non-empty array`);
  }
}

function requireObject(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${name} must be an object`);
  }
}

function boundaryUs(frames, rate) {
  // Round each absolute boundary to the nearest microsecond, ties up.
  const count = BigInt(frames);
  const us = (count * US_PER_SECOND + rate / 2n) / rate;
  if (us > MAX_US) throw new RangeError('Timeline exceeds FFmpeg timestamp range');
  // At very high rates, even a positive timestamp can land on the wrong frame.
  if ((us * rate + US_PER_SECOND / 2n) / US_PER_SECOND !== count) {
    throw new RangeError('Part boundary cannot be represented in microseconds');
  }
  return us;
}

function durationText(us) {
  const fraction = String(us % US_PER_SECOND).padStart(6, '0');
  return `${us / US_PER_SECOND}.${fraction}`;
}

function registerFile(file, name, files) {
  if (typeof file !== 'string' || !/^[A-Za-z0-9-]+\.mp4$/.test(file)) {
    throw new TypeError(`${name}.file must be a local MP4 basename like episode-01.mp4`);
  }
  // Windows reserves device names even with an extension. Keep the original
  // spelling for FFmpeg and use the folded ASCII name only for validation.
  const key = file.toLowerCase();
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\.mp4$/.test(key)) {
    throw new RangeError(`${name}.file is a reserved Windows device name: ${file}`);
  }
  if (files.has(key)) throw new RangeError(`Duplicate file: ${file}`);
  files.add(key);
}

// Both operations validate the whole timeline, even after a frame is located.
function scanTimeline(parts, fps, { onChapter, onPart }) {
  requireList(parts, 'parts');
  if (!Number.isInteger(fps) || fps <= 0 || fps > MAX_FPS) {
    throw new RangeError('fps must be a positive signed 32-bit integer');
  }

  const rate = BigInt(fps);
  const files = new Set();
  const ids = new Set();
  let frames = 0;
  let elapsedUs = 0n;
  for (let i = 0; i < parts.length; i++) {
    const name = `parts[${i}]`;
    const part = parts[i];
    requireObject(part, name);
    const { file, frames: count, chapters: local } = part;
    registerFile(file, name, files);
    if (!Number.isSafeInteger(count) || count <= 0) {
      throw new RangeError(`${name}.frames must be a positive safe integer`);
    }
    const next = frames + count;
    if (!Number.isSafeInteger(next)) throw new RangeError('Total frame count exceeds the safe integer range');
    const endUs = boundaryUs(next, rate);

    requireList(local, `${name}.chapters`);
    let cursor = 0;
    for (let j = 0; j < local.length; j++) {
      const label = `${name}.chapters[${j}]`;
      const chapter = local[j];
      requireObject(chapter, label);
      const { id, title, start, end } = chapter;
      if (!isText(id) || !isText(title)) {
        throw new TypeError(`${label} needs a non-blank Unicode id and title without NUL`);
      }
      if (ids.has(id)) throw new RangeError(`Duplicate chapter ID: ${id}`);
      ids.add(id);
      if (start !== cursor || !Number.isSafeInteger(end) || end <= start || end > count) {
        throw new RangeError(`${label} must start at frame ${cursor} and end at a later frame up to ${count}`);
      }
      onChapter({ id, title, start: frames + start, end: frames + end }, file, frames);
      cursor = end;
    }
    if (cursor !== count) throw new RangeError(`${name}.chapters must cover all ${count} frames`);

    // Difference the rounded boundaries, never sum independently rounded durations.
    onPart?.(file, endUs - elapsedUs);
    elapsedUs = endUs;
    frames = next;
  }
  return frames;
}

/**
 * Plan a same-rate MP4 concatenation in input order. Local and global chapter
 * ranges are non-empty [start, end) frame intervals. Save the list beside the MP4s.
 */
export function masterPlan(parts, fps = 30) {
  const lines = ['ffconcat version 1.0'];
  const chapters = [];
  const frames = scanTimeline(parts, fps, {
    onChapter(chapter) {
      chapters.push(chapter);
    },
    onPart(file, durationUs) {
      lines.push(`file ${file}`, `duration ${durationText(durationUs)}`);
    },
  });
  return { frames, concat: lines.join('\n') + '\n', chapters };
}

/** Map a zero-based global frame to { file, localFrame, id } without rounding time. */
export function locatePart(parts, frame, fps = 30) {
  if (!Number.isSafeInteger(frame) || frame < 0) {
    throw new RangeError('frame must be a non-negative safe integer');
  }
  let location;
  const frames = scanTimeline(parts, fps, {
    onChapter({ id, start, end }, file, partStart) {
      if (start <= frame && frame < end) {
        location = { file, localFrame: frame - partStart, id };
      }
    },
  });
  if (!location) throw new RangeError(`frame must be in [0, ${frames})`);
  return location;
}

function readChapterInfo(value, label, ids) {
  requireObject(value, label);
  const { id, title } = value;
  if (!isText(id) || !isText(title)) {
    throw new TypeError(`${label} needs a non-blank Unicode id and title without NUL`);
  }
  if (ids.has(id)) throw new RangeError(`Duplicate chapter ID: ${id}`);
  ids.add(id);
  return { id, title };
}

function resumeId(id, ids) {
  const base = `${id}-resume`;
  let candidate = base;
  for (let n = 2; ids.has(candidate); n++) candidate = `${base}-${n}`;
  return candidate;
}

/**
 * Insert [at, at + count) into a global chapter sheet, including at either end.
 * A split keeps the original ID on the left and uses -resume, -resume-2, ...
 * on the right. No input chapters are changed or shared with the result.
 */
export function insertChapter(chapters, at, count, chapter) {
  requireList(chapters, 'chapters');
  if (!Number.isSafeInteger(at) || at < 0) {
    throw new RangeError('at must be a non-negative safe integer');
  }
  if (!Number.isSafeInteger(count) || count <= 0) {
    throw new RangeError('count must be a positive safe integer');
  }

  // Reserve all IDs, including those after the edit, before naming a split.
  const ids = new Set();
  const added = readChapterInfo(chapter, 'chapter', ids);
  const result = [];
  let frames = 0;
  let index = 0;
  for (let i = 0; i < chapters.length; i++) {
    const label = `chapters[${i}]`;
    const source = chapters[i];
    const { id, title } = readChapterInfo(source, label, ids);
    const { start, end } = source;
    if (start !== frames || !Number.isSafeInteger(end) || end <= start) {
      throw new RangeError(`${label} must start at frame ${frames} and end at a later safe integer frame`);
    }
    result.push({ id, title, start, end });
    if (end <= at) index = i + 1;
    frames = end;
  }
  if (at > frames) throw new RangeError(`at must be in [0, ${frames}]`);
  if (!Number.isSafeInteger(frames + count)) {
    throw new RangeError('Total frame count exceeds the safe integer range');
  }

  const insertions = [{ ...added, start: at, end: at + count }];
  const next = result[index];
  if (next && next.start < at) {
    // Leave the prefix in place and shift the remaining suffix with later chapters.
    insertions.unshift({ ...next, end: at });
    next.id = resumeId(next.id, ids);
    next.start = at;
  }
  for (let i = index; i < result.length; i++) {
    result[i].start += count;
    result[i].end += count;
  }
  result.splice(index, 0, ...insertions);
  return result;
}
