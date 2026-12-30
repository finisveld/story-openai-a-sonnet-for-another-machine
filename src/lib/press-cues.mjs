// Compact film frames with exact static holds and independently renderable chunks.

// Return the first sample at or after ms, or the exclusive frame limit.
function firstFrameAtOrAfter(ms, fps, limit) {
  if (ms <= 0) return 0;
  let frame = Math.min(limit, Math.ceil((ms * fps) / 1000));

  // A sample time converted back to frames can round across an integer.
  // Check actual timestamps, without an epsilon that would erase small gaps.
  while (frame > 0 && ((frame - 1) * 1000) / fps >= ms) frame--;
  while (frame < limit && (frame * 1000) / fps < ms) frame++;
  return frame;
}

/**
 * Frame i is sampled at i * 1000 / fps ms. Holds use half-open intervals
 * in milliseconds; chunks use half-open intervals of absolute frame indices.
 * Each repeat count includes the sampled frame itself.
 */
export function planFrames(durationMs, fps, holds, maxFrames) {
  return chapterFrames(durationMs, fps, holds, maxFrames, 0, durationMs);
}

/**
 * Plan [startMs, endMs) clipped to the film, retaining absolute frame indices.
 * Each chapter starts a fresh chunk even if a hold spans the cut.
 */
export function chapterFrames(durationMs, fps, holds, maxFrames, startMs, endMs) {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    throw new RangeError('durationMs must be finite and nonnegative');
  }
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new RangeError('fps must be finite and positive');
  }
  if (!Number.isSafeInteger(maxFrames) || maxFrames <= 0) {
    throw new RangeError('maxFrames must be a positive safe integer');
  }
  const total = Math.ceil((durationMs * fps) / 1000);
  if (!Number.isSafeInteger(total)) {
    throw new RangeError('Frame count exceeds the safe integer range');
  }

  if (!Array.isArray(holds)) throw new TypeError('holds must be an array');
  let previousEnd = -Infinity;
  for (const { start, end } of holds) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < previousEnd || end < start) {
      throw new RangeError('Holds must be finite, sorted, non-overlapping ranges');
    }
    previousEnd = end;
  }

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs > endMs) {
    throw new RangeError('Chapter bounds must be finite and ordered');
  }

  // Use the same cut for both neighbors. At the film boundary the original
  // ceil-based frame count is authoritative, even on a floating-point tie.
  const cut = (ms) => ms >= durationMs ? total : firstFrameAtOrAfter(ms, fps, total);
  let frame = cut(startMs);
  const stop = cut(endMs);

  // Advance once per run, not once per frame of a long hold.
  const chunks = [];
  let holdIndex = 0;
  while (frame < stop) {
    const start = frame;
    const end = Math.min(start + maxFrames, stop);
    const runs = [];
    while (frame < end) {
      const timeMs = (frame * 1000) / fps;
      while (holdIndex < holds.length && holds[holdIndex].end <= timeMs) holdIndex++;
      const hold = holds[holdIndex];
      const next = hold && hold.start <= timeMs
        ? firstFrameAtOrAfter(hold.end, fps, end)
        : frame + 1;
      runs.push({ frame, repeat: next - frame });
      frame = next;
    }
    chunks.push({ start, end, runs });
  }
  return chunks;
}
