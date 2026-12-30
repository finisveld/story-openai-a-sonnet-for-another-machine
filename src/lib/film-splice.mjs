function frameValue(name, value, max) {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) {
    throw new RangeError(`${name} is out of range or not a safe integer`);
  }
  return value === 0 ? 0 : value; // Normalize negative zero.
}

// Assign screen frames and inserted ident frames to final output.
// Frame indices are zero-based. Inserting at total appends the ident.
export function spliceFrames(total, insertAt, count) {
  const sourceLength = frameValue('total', total, Number.MAX_SAFE_INTEGER);
  const start = frameValue('insertAt', insertAt, sourceLength);
  // Bound the sum before adding, so both length and the ident end stay exact.
  const identLength = frameValue('count', count, Number.MAX_SAFE_INTEGER - sourceLength);
  const length = sourceLength + identLength;
  const end = start + identLength;

  return {
    length,
    at(outputFrame) {
      const index = frameValue('outputFrame', outputFrame, length - 1);
      if (index < start) return { kind: 'source', frame: index };
      if (index < end) return { kind: 'ident', frame: index - start };
      return { kind: 'source', frame: index - identLength };
    },
    output(sourceFrame) {
      const index = frameValue('sourceFrame', sourceFrame, sourceLength - 1);
      return index < start ? index : index + identLength;
    },
  };
}

function requireChapterList(entries, name) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new RangeError(`${name} must be a non-empty array`);
  }
}

function isChapterId(id) {
  return typeof id === 'string' && id.trim().length > 0;
}

function checkChapterId(entry, seen) {
  const id = entry?.id;
  if (typeof entry !== 'object' || Array.isArray(entry) || !isChapterId(id)) {
    throw new TypeError('Each chapter needs a non-empty string id');
  }
  if (seen.has(id)) throw new RangeError(`Duplicate chapter id: ${id}`);
  return id;
}

// Find the first matching frame using the playback comparison itself. Inverting
// the calculation with Math.ceil(ms * fps / 1000) can round past an exact hit.
function firstFrameAtOrAfter(ms, fps, high) {
  let low = 0;
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    if (mid * 1000 / fps >= ms) high = mid;
    else low = mid + 1;
  }
  return low;
}

export function cutChapters(marks, durationMs, fps) {
  requireChapterList(marks, 'marks');
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new RangeError('durationMs must be positive and finite');
  }
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new RangeError('fps must be positive and finite');
  }
  const max = Number.MAX_SAFE_INTEGER;
  if (max * 1000 / fps < durationMs) {
    throw new RangeError('The exclusive frame limit exceeds the safe integer range');
  }

  const chapters = new Array(marks.length);
  const seen = new Set();
  let endMs = durationMs;
  let endFrame = firstFrameAtOrAfter(durationMs, fps, max);
  // Work backwards so each exclusive end is exactly the next start, even
  // when several distinct times share a frame boundary.
  for (let i = marks.length - 1; i >= 0; i--) {
    const mark = marks[i];
    const id = checkChapterId(mark, seen);
    seen.add(id);
    const { ms } = mark;
    if (!Number.isFinite(ms) || ms < 0 || ms >= endMs || (i === 0 && ms !== 0)) {
      throw new RangeError('Marks must start at zero and increase strictly before durationMs');
    }
    const startMs = i === 0 ? 0 : ms;
    const startFrame = i === 0 ? 0 : firstFrameAtOrAfter(startMs, fps, endFrame);
    chapters[i] = { id, startMs, endMs, startFrame, endFrame };
    endMs = startMs;
    endFrame = startFrame;
  }
  return chapters;
}

// Validate the full timeline once, even when exporting many ranges.
function indexChapters(chapters) {
  requireChapterList(chapters, 'chapters');
  const positions = new Map();
  for (let i = 0; i < chapters.length; i++) {
    const chapter = chapters[i];
    const id = checkChapterId(chapter, positions);
    positions.set(id, i);
    const { startMs, endMs, startFrame, endFrame } = chapter;
    if (!Number.isFinite(startMs) || startMs < 0 || !Number.isFinite(endMs) || endMs <= startMs) {
      throw new RangeError('Invalid chapter time interval');
    }
    frameValue('endFrame', endFrame, Number.MAX_SAFE_INTEGER);
    frameValue('startFrame', startFrame, endFrame);
    const prev = chapters[i - 1];
    if (i > 0 && (prev.endMs !== startMs || prev.endFrame !== startFrame)) {
      throw new RangeError('Chapter intervals must be contiguous and ordered');
    }
  }
  return positions;
}

export function selectChapter(chapters, from, to) {
  const positions = indexChapters(chapters);
  const first = positions.get(from);
  const last = positions.get(to);
  if (first === undefined || last === undefined) throw new RangeError('Unknown chapter id');
  // Equal frame boundaries do not imply equal chapter positions.
  if (first > last) throw new RangeError('from must not follow to');
  const { startMs, startFrame } = chapters[first];
  const { endMs, endFrame } = chapters[last];
  return { startMs, endMs, startFrame, endFrame };
}

// Skip the prefix before the first requested start. IDs are inclusive, but
// frame and time intervals remain half-open, including at the end of the book.
export function chapterRanges(chapters, firstIds) {
  requireChapterList(firstIds, 'firstIds');
  const positions = indexChapters(chapters);
  const starts = [];
  for (let i = 0; i < firstIds.length; i++) {
    const id = firstIds[i];
    if (!isChapterId(id)) throw new TypeError(`firstIds[${i}] must be a non-empty string id`);
    const start = positions.get(id);
    if (start === undefined) throw new RangeError(`Unknown chapter id at firstIds[${i}]: ${id}`);
    if (start === 0) throw new RangeError(`firstIds[${i}] cannot name the first chapter: ${id}`);
    if (i > 0 && start <= starts[i - 1]) {
      const reason = starts.includes(start) ? 'Duplicate' : 'Out-of-order';
      throw new RangeError(`${reason} id at firstIds[${i}]: ${id}; chapter order must be strictly increasing`);
    }
    starts.push(start);
  }

  return starts.map((start, i) => {
    const limit = starts[i + 1] ?? chapters.length;
    const { id: from, startFrame, startMs } = chapters[start];
    const { id: to, endFrame, endMs } = chapters[limit - 1];
    // Empty sections are allowed inside a group, but the recorder needs a frame.
    if (endFrame <= startFrame) throw new RangeError(`Empty frame range from ${from} to ${to}`);
    return { from, to, startFrame, endFrame, startMs, endMs };
  });
}
