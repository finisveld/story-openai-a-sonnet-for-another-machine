// A production sheet maps scrolling chapter marks to film frames.

// FFmpeg stores the time base denominator in a signed 32-bit integer.
const MAX_FPS = 2_147_483_647;

function escapeTitle(title) {
  // FFmetadata escapes a line break with a backslash followed by a literal LF.
  return title.replace(/\r\n?/g, '\n').replace(/[\\=;#\n]/g, '\\$&');
}

function isText(value) {
  // NUL terminates FFmpeg strings; lone surrogates cannot round-trip as UTF-8.
  return typeof value === 'string' && value.trim() !== '' && !/[\0\uD800-\uDFFF]/u.test(value);
}

function firstSample(ms, fps) {
  // Exact ceil(ms * fps / 1000) for whole milliseconds, even on long films.
  const rate = BigInt(fps);
  const scaled = BigInt(Math.floor(ms)) * rate;
  let lo = (scaled + 999n) / 1000n;
  if (Number.isInteger(ms)) return Number(lo);

  // Search only the enclosing millisecond. Compare in the recorder's order:
  // multiplying a fractional sample time back by fps can round it up a frame.
  let hi = (scaled + rate + 999n) / 1000n;
  while (lo < hi) {
    const mid = (lo + hi) / 2n;
    if (Number(mid) * 1000 / fps < ms) lo = mid + 1n;
    else hi = mid;
  }
  return Number(lo);
}

function frameCount(marks, durationMs, fps) {
  if (!Array.isArray(marks) || marks.length === 0) {
    throw new TypeError('marks must be a non-empty array');
  }
  if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > Number.MAX_SAFE_INTEGER) {
    throw new RangeError('durationMs must be positive and within the safe number range');
  }
  if (!Number.isInteger(fps) || fps <= 0 || fps > MAX_FPS) {
    throw new RangeError('fps must be a positive signed 32-bit integer');
  }
  const frames = firstSample(durationMs, fps);
  if (!Number.isSafeInteger(frames)) {
    throw new RangeError('Total frame count exceeds the safe integer range');
  }
  return frames;
}

function readMark(mark, i, previousMs, durationMs) {
  if (!mark || typeof mark !== 'object' || Array.isArray(mark)) {
    throw new TypeError(`marks[${i}] must be an object`);
  }
  const { id, ms } = mark;
  if (!isText(id)) {
    throw new TypeError(`marks[${i}].id must be a non-blank Unicode string without NUL`);
  }
  if (i === 0 && ms !== 0) {
    throw new RangeError('marks[0].ms must be 0');
  }
  if (!Number.isFinite(ms) || ms < previousMs || ms >= durationMs) {
    throw new RangeError(`marks[${i}].ms must be in [${previousMs}, ${durationMs})`);
  }
  return { id, ms };
}

/**
 * Map ordered integer millisecond offsets in [0, durationMs) to [start, end)
 * frame ranges. Marks in one frame share a title in their original order.
 */
export function chapterSheet(marks, durationMs, fps) {
  const frames = frameCount(marks, durationMs, fps);
  if (!Number.isInteger(durationMs)) {
    throw new RangeError('durationMs must be a positive safe integer');
  }
  const rate = BigInt(fps);
  const chapters = [];
  let previousMs = 0;
  for (let i = 0; i < marks.length; i++) {
    const { id, ms } = readMark(marks[i], i, previousMs, durationMs);
    if (!Number.isInteger(ms)) {
      throw new RangeError(`marks[${i}].ms must be an integer`);
    }
    previousMs = ms;

    // The export uses the containing frame, not the next recorder sample.
    const start = Number(BigInt(ms) * rate / 1000n);
    const previous = chapters.at(-1);
    if (previous?.start === start) {
      previous.ids.push(id);
    } else {
      if (previous) previous.end = start;
      chapters.push({ ids: [id], start, end: frames });
    }
  }

  const lines = [';FFMETADATA1'];
  for (const { ids, start, end } of chapters) {
    lines.push(
      '[CHAPTER]',
      `TIMEBASE=1/${fps}`,
      `START=${start}`,
      `END=${end}`,
      `title=${escapeTitle(ids.join(' / '))}`,
    );
  }
  return { frames, chapters, metadata: lines.join('\n') + '\n' };
}

function timecode(frame, fps) {
  const seconds = Math.floor(frame / fps);
  // Non-drop timecode counts every frame and never wraps the elapsed hours.
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60, frame % fps]
    .map(value => String(value).padStart(2, '0'))
    .join(':');
}

/**
 * Build a review schedule from recorder samples. Fractional milliseconds are
 * allowed. Each section needs a unique ID and its own title; titles may repeat.
 * Keep even unsampled sections and groups as [n, n) so none go missing in review.
 */
export function readingSchedule(marks, titles, firstIds, durationMs, fps) {
  const frames = frameCount(marks, durationMs, fps);
  if (!titles || typeof titles !== 'object' || Array.isArray(titles)) {
    throw new TypeError('titles must be an ID-to-title dictionary');
  }
  if (!Array.isArray(firstIds) || firstIds.length === 0) {
    throw new TypeError('firstIds must be a non-empty array');
  }

  const seen = new Set();
  const sectionGroups = [];
  let previousMs = 0;
  let previousSection;
  for (let i = 0; i < marks.length; i++) {
    const { id, ms } = readMark(marks[i], i, previousMs, durationMs);
    previousMs = ms;
    if (seen.has(id)) throw new RangeError(`Duplicate mark ID: ${id}`);
    seen.add(id);
    const title = Object.hasOwn(titles, id) ? titles[id] : undefined;
    if (!isText(title)) throw new TypeError(`Missing or invalid title for ${id}`);

    // Consume chapter starts in order, without sorting or deduplicating them.
    if (id === firstIds[sectionGroups.length]) sectionGroups.push([]);
    if (sectionGroups.length === 0) {
      throw new RangeError('firstIds must start with the first mark ID');
    }
    const startFrame = firstSample(ms, fps);
    if (previousSection) previousSection.endFrame = startFrame;
    previousSection = { id, title, startFrame, endFrame: frames };
    sectionGroups.at(-1).push(previousSection);
  }
  if (sectionGroups.length !== firstIds.length) {
    throw new RangeError(`firstIds[${sectionGroups.length}] must name a later mark`);
  }

  const groups = sectionGroups.map(sections => {
    const { id, title, startFrame: firstFrame } = sections[0];
    const { id: to, endFrame } = sections.at(-1);
    return {
      id, title, from: id, to, firstFrame, endFrame,
      startTime: timecode(firstFrame, fps),
      endTime: timecode(endFrame, fps),
      sections,
    };
  });
  return { frames, groups };
}
