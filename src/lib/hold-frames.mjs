function validateHolds(holds, frames) {
  if (!Array.isArray(holds)) throw new TypeError('holds must be an array');
  let previousEnd = 0;
  for (const hold of holds) {
    if (!hold || typeof hold !== 'object' || Array.isArray(hold)) {
      throw new TypeError('Each hold must be an object');
    }
    const { id, start, end, pick } = hold;
    if (!(typeof id === 'string' && id.trim()) && !Number.isSafeInteger(id)) {
      throw new TypeError('A hold id must be a nonblank string or a safe integer');
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start < previousEnd || end <= start || end > frames) {
      throw new RangeError('Holds must be sorted, nonempty, disjoint frame ranges within the film');
    }
    if (!Number.isSafeInteger(pick) || pick < start || pick >= end) {
      throw new RangeError('pick must be an absolute frame in [start, end)');
    }
    previousEnd = end;
  }
}

/**
 * Schedule one contact strip per [start, end) hold, using absolute frame indices.
 * Round half a second and two seconds to frame offsets from start and end.
 * Prefer two distinct frames in each immediately adjoining gap, even at low
 * rates. A single free frame serves both roles; a touching hold or film edge
 * leaves no shoulder on that side.
 */
export function holdFrames(holds, frames, fps = 30) {
  if (!Number.isSafeInteger(frames) || frames <= 0) {
    throw new RangeError('frames must be a positive safe integer');
  }
  if (!Number.isFinite(fps) || fps <= 0 || !Number.isSafeInteger(Math.round(2 * fps))) {
    throw new RangeError('fps must be positive and yield a safe two-second frame offset');
  }
  validateHolds(holds, frames);
  const shoulder = Math.round(fps / 2);
  const context = Math.round(2 * fps);

  function addSide(samples, boundary, direction, gap) {
    if (!gap) return;
    // start is held, but end itself is already free. Bound distances before
    // adding them to avoid overflowing on seeks near MAX_SAFE_INTEGER.
    const first = direction < 0 ? 1 : 0;
    const last = first + (gap - 1);
    // Even when both durations round to zero, reserve the first free frame
    // for the shoulder. Only a one-frame gap forces both views to coincide.
    const far = Math.min(last, Math.max(first + 1, context));
    const near = Math.max(first, Math.min(shoulder, far - 1));
    samples.add(boundary + direction * near);
    samples.add(boundary + direction * far);
  }

  return holds.map(({ id, start, end, pick }, index) => {
    const left = index === 0 ? 0 : holds[index - 1].end;
    const right = holds[index + 1]?.start ?? frames;
    const samples = new Set([start, pick, end - 1]);
    addSide(samples, start, -1, start - left);
    addSide(samples, end, 1, right - end);
    return { id, start, end, frames: [...samples].sort((a, b) => a - b) };
  });
}
