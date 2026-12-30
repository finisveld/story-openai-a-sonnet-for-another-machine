// Turn millisecond hold observations into sparse, chapter-local frame ranges.

function middle(start, end) {
  return start + Math.floor((end - start) / 2);
}

// Lower bound for the global frame timestamps in [low, high]. There is no
// epsilon: a frame exactly on a half-open boundary belongs to the interval on
// its right, never to the one on its left.
function firstFrameAtOrAfter(ms, fps, low, high) {
  while (low < high) {
    const frame = middle(low, high);
    if ((frame * 1000) / fps < ms) low = frame + 1;
    else high = frame;
  }
  return low;
}

function orderedChapters(chapters) {
  if (!Array.isArray(chapters)) throw new TypeError('chapters must be an array');
  const result = [];
  for (const chapter of chapters) {
    if (!chapter || typeof chapter !== 'object') {
      throw new TypeError('Each chapter must be an object');
    }
    const { id, start, end } = chapter;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)
      || start < 0 || end < start) {
      throw new RangeError('Chapter bounds must be nonnegative, ordered safe integers');
    }
    if (start < end) result.push({ id, start, end });
  }
  result.sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 1; i < result.length; i++) {
    if (result[i].start !== result[i - 1].end) {
      throw new RangeError('Chapters must form one continuous frame range');
    }
  }
  return result;
}

function holdRanges(observations, chapters, fps) {
  if (!Array.isArray(observations)) throw new TypeError('observations must be an array');
  // Validate hold records even when there is no film coverage to clip against.
  for (const observation of observations) {
    if (!observation || typeof observation !== 'object') {
      throw new TypeError('Each observation must be an object');
    }
    if (observation.kind !== 'hold') continue;
    const { startMs, endMs } = observation;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      throw new RangeError('Hold observation times must be finite and ordered');
    }
  }
  if (!chapters.length) return [];
  const filmStart = chapters[0].start;
  const filmEnd = chapters.at(-1).end;
  const ranges = [];
  for (const observation of observations) {
    if (!observation || typeof observation !== 'object') {
      throw new TypeError('Each observation must be an object');
    }
    if (observation.kind !== 'hold') continue;
    const { startMs, endMs } = observation;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      throw new RangeError('Hold observation times must be finite and ordered');
    }
    if (startMs === endMs) continue;
    const start = firstFrameAtOrAfter(startMs, fps, filmStart, filmEnd);
    const end = firstFrameAtOrAfter(endMs, fps, filmStart, filmEnd);
    if (start < end) ranges.push({ start, end });
  }
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);

  // Adjacency means no unowned frame remains between observations. A tiny
  // millisecond gap can therefore disappear, while a real frame gap cannot.
  const merged = [];
  for (const range of ranges) {
    const previous = merged.at(-1);
    if (!previous || range.start > previous.end) merged.push(range);
    else if (range.end > previous.end) previous.end = range.end;
  }
  return merged;
}

/**
 * Convert hold observations to actual, absolute frame ranges and split them
 * at chapter boundaries. Observation intervals are half-open in milliseconds;
 * only sampled frames owned by a hold are retained. Non-hold observations are
 * ignored. The returned pick is the middle sampled frame of each output range.
 */
export function holdReview(observations, chapters, fps = 30) {
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new RangeError('fps must be finite and positive');
  }
  const ordered = orderedChapters(chapters);
  const merged = holdRanges(observations, ordered, fps);
  const result = [];
  for (const range of merged) {
    for (const chapter of ordered) {
      if (chapter.end <= range.start) continue;
      if (chapter.start >= range.end) break;
      const start = Math.max(range.start, chapter.start);
      const end = Math.min(range.end, chapter.end);
      if (start < end) {
        result.push({ id: chapter.id, start, end, pick: middle(start, end) });
      }
    }
  }
  return result;
}
