// First index satisfying a monotone predicate, or high if none does.
// The exclusive upper bound itself is never probed.
function lowerBound(low, high, reached) {
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    if (reached(mid)) high = mid;
    else low = mid + 1;
  }
  return low;
}

/**
 * Locate passages on the rendered, nondecreasing Math.round(at(ms).y) clock.
 * Frame f is sampled at f * 1000 / fps, strictly before durationMs.
 * [start, end) uses the frame count for an unreached boundary. The five
 * spatial picks include the end crossing if visible, and use null for each
 * missing crossing. A jump can give several picks the same real frame.
 * Uses O(spans.length * log(frameCount + 1)) calls to at, without playback.
 */
export function passageFrames(at, durationMs, spans, fps = 30) {
  if (typeof at !== 'function') throw new TypeError('at must be a function');
  if (!Array.isArray(spans)) throw new TypeError('spans must be an array');
  if (!Number.isFinite(durationMs)) throw new TypeError('durationMs must be finite');
  if (durationMs < 0) throw new RangeError('durationMs must be nonnegative');
  if (!Number.isFinite(fps)) throw new TypeError('fps must be finite');
  if (fps <= 0) throw new RangeError('fps must be positive');

  // Use the same timestamp expression for counting and sampling. A rounded
  // ceil(durationMs * fps / 1000) can add a phantom frame at an exact cut.
  const msAt = frame => frame * 1000 / fps;
  if (msAt(Number.MAX_SAFE_INTEGER) < durationMs) {
    throw new RangeError('frame count exceeds Number.MAX_SAFE_INTEGER');
  }
  const frames = lowerBound(0, Number.MAX_SAFE_INTEGER, frame => msAt(frame) >= durationMs);

  function firstAt(target, low, high = frames) {
    return lowerBound(low, high, frame => {
      const y = at(msAt(frame))?.y;
      if (!Number.isFinite(y)) throw new TypeError('at(ms).y must be finite');
      return Math.round(y) >= target;
    });
  }

  const passages = [];
  let previousY = -Infinity;
  let previousEnd = 0;
  for (const span of spans) {
    if (!span || typeof span !== 'object' || Array.isArray(span)) {
      throw new TypeError('each span must be an object');
    }
    const {id, startY, endY} = span;
    if (!(typeof id === 'string' && id.trim()) && !Number.isSafeInteger(id)) {
      throw new TypeError('span.id must be a nonempty string or safe integer');
    }
    if (!Number.isSafeInteger(startY) || !Number.isSafeInteger(endY)) {
      throw new TypeError('span coordinates must be safe integer pixels');
    }
    if (startY < previousY || startY >= endY) {
      throw new RangeError('spans must be ordered, non-overlapping and of positive height');
    }

    const start = startY === previousY ? previousEnd : firstAt(startY, previousEnd);
    const end = firstAt(endY, start);
    // The first frame crossing endY also crosses any remaining interior
    // target. If end is the sentinel, the same search detects truncation.
    const picks = [start];
    for (let i = 1; i < 4; i += 1) {
      const target = startY + (endY - startY) * (i / 4);
      picks.push(firstAt(target, picks[i - 1], end));
    }
    picks.push(end);
    passages.push({id, start, end, picks: picks.map(frame => frame === frames ? null : frame)});
    previousY = endY;
    previousEnd = end;
  }
  return passages;
}
