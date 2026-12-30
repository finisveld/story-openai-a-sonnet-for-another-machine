// Audit recorder marks directly, before any frame or timecode conversion.

// Same signed 32-bit FFmpeg time base denominator as film-sheet.
const MAX_FPS = 2_147_483_647;

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isId(value) {
  // Match film-sheet's text rules, including support for paired surrogates.
  return typeof value === 'string' && value.trim() !== '' && !/[\0\uD800-\uDFFF]/u.test(value);
}

function label(id) {
  if (typeof id === 'string') return JSON.stringify(id);
  if (id === undefined) return '<missing>';
  if (typeof id === 'object' || typeof id === 'function') return '<invalid ID>';
  return String(id);
}

function indexMarks(name, edition) {
  if (!isObject(edition)) throw new TypeError(`${name} must be an edition object`);
  const { durationMs, marks } = edition;
  if (!Array.isArray(marks) || marks.length === 0) {
    throw new TypeError(`${name}.marks must be a non-empty array`);
  }
  if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(`${name}.durationMs (last ID ${label(marks.at(-1)?.id)}) must be positive and within the safe number range`);
  }

  const positions = new Map();
  for (let i = 0; i < marks.length; i++) {
    const mark = marks[i];
    if (!isObject(mark)) throw new TypeError(`${name}.marks[${i}] must be an object`);
    const { id, ms } = mark;
    if (!isId(id)) {
      throw new TypeError(`${name}.marks[${i}].id ${label(id)} must be a non-blank Unicode string without NUL`);
    }
    if (positions.has(id)) {
      throw new RangeError(`${name}.marks[${i}] duplicates ID ${label(id)}`);
    }
    if (i === 0 && ms !== 0) {
      throw new RangeError(`${name}.marks[0] ${label(id)} must start at 0 ms`);
    }
    if (i > 0 && (!Number.isFinite(ms) || ms <= marks[i - 1].ms || ms >= durationMs)) {
      throw new RangeError(`${name}.marks[${i}] ${label(id)} must be strictly after ${marks[i - 1].ms} ms and before ${durationMs} ms`);
    }
    positions.set(id, i);
  }
  return positions;
}

function checkPair(editions, zhName, enName) {
  const zh = editions[zhName];
  const en = editions[enName];
  const positions = indexMarks(zhName, zh);
  indexMarks(enName, en);

  // Compare the full sequences, including a missing tail on either side.
  const count = Math.max(zh.marks.length, en.marks.length);
  for (let i = 0; i < count; i++) {
    const a = zh.marks[i]?.id;
    const b = en.marks[i]?.id;
    if (a !== b) {
      throw new RangeError(`${zhName}.marks[${i}] ${label(a)} does not match ${enName}.marks[${i}] ${label(b)}`);
    }
  }
  return positions;
}

function chapterStarts(firstIds, positions, firstId) {
  if (!Array.isArray(firstIds) || firstIds.length === 0) {
    throw new TypeError(`zh/en firstIds must be a non-empty array starting with ${label(firstId)}`);
  }
  const starts = [];
  for (let i = 0; i < firstIds.length; i++) {
    const id = firstIds[i];
    if (!isId(id)) throw new TypeError(`zh/en firstIds[${i}] ${label(id)} is not a valid ID`);
    const position = positions.get(id);
    if (i === 0 && position !== 0) {
      throw new RangeError(`zh/en firstIds[0] ${label(id)} must be the first mark ${label(firstId)}`);
    }
    if (position === undefined || (i > 0 && position <= starts[i - 1])) {
      throw new RangeError(`zh/en firstIds[${i}] ${label(id)} must name a later mark`);
    }
    starts.push(position);
  }
  return starts;
}

/**
 * Check { zh, en, shortZh, shortEn }, each with { durationMs, marks: [{ id, ms }] }.
 * The short cut may reorder long-cut IDs, but both languages must agree per cut.
 * Return { chapters } for the long cut, in firstIds order. Each [startMs, endMs)
 * ends at the next chapter or that language's duration. All deltas are English
 * minus Chinese, in unrounded milliseconds.
 */
export function auditEditions(editions, firstIds) {
  if (!isObject(editions)) {
    throw new TypeError('editions must be an object with zh, en, shortZh and shortEn');
  }
  const longIds = checkPair(editions, 'zh', 'en');
  const shortIds = checkPair(editions, 'shortZh', 'shortEn');
  for (const [id, i] of shortIds) {
    if (!longIds.has(id)) {
      throw new RangeError(`shortZh/shortEn marks[${i}] ${label(id)} is absent from zh/en`);
    }
  }

  const { zh, en } = editions;
  const starts = chapterStarts(firstIds, longIds, zh.marks[0].id);
  const chapters = starts.map((start, i) => {
    const end = starts[i + 1] ?? zh.marks.length;
    const zhStartMs = zh.marks[start].ms;
    const enStartMs = en.marks[start].ms;
    const zhEndMs = zh.marks[end]?.ms ?? zh.durationMs;
    const enEndMs = en.marks[end]?.ms ?? en.durationMs;
    return {
      id: zh.marks[start].id,
      lastId: zh.marks[end - 1].id,
      zhStartMs, zhEndMs, enStartMs, enEndMs,
      startDeltaMs: enStartMs - zhStartMs,
      endDeltaMs: enEndMs - zhEndMs,
      durationDeltaMs: (enEndMs - enStartMs) - (zhEndMs - zhStartMs),
    };
  });
  return { chapters };
}

function firstFrame(ms, fps) {
  // The bounded product gives a close estimate, not a rounding decision.
  // Match readingSchedule's recorder clock even when reversing a timestamp
  // puts an exact frame slightly above its integer value.
  let frame = Math.round(ms * fps / 1000);
  while (frame * 1000 / fps < ms) frame++;
  while (frame > 0 && (frame - 1) * 1000 / fps >= ms) frame--;
  return frame;
}

/**
 * Map a single edition to contiguous, non-empty [start, end) frame ranges.
 * Each boundary, including the exclusive film end, is the first integer frame
 * whose recorder timestamp (frame * 1000 / fps) reaches the given milliseconds.
 */
export function editionFrames(edition, fps = 30) {
  indexMarks('edition', edition);
  if (!Number.isInteger(fps) || fps <= 0 || fps > MAX_FPS) {
    throw new RangeError('fps must be a positive signed 32-bit integer');
  }
  const { durationMs, marks } = edition;
  // Every mark precedes durationMs, so this also bounds every mark product.
  const product = durationMs * fps;
  if (!Number.isFinite(product) || product > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(`edition.durationMs * fps exceeds the safe number range (last ID ${label(marks.at(-1).id)})`);
  }

  const ranges = [];
  let start = 0;
  for (let i = 0; i < marks.length; i++) {
    const { id } = marks[i];
    const next = marks[i + 1];
    const end = firstFrame(next?.ms ?? durationMs, fps);
    if (end <= start) {
      if (!next) {
        throw new RangeError(`edition.marks[${i}] ${label(id)} has no frame before the exclusive film end ${end} at ${fps} fps`);
      }
      throw new RangeError(`edition.marks[${i}] ${label(id)} and marks[${i + 1}] ${label(next.id)} start in the same frame ${start} at ${fps} fps`);
    }
    ranges.push({ id, start, end });
    start = end;
  }
  return ranges;
}
