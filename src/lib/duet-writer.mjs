function normalizeProgress(progress) {
  if (!Number.isFinite(progress)) {
    throw new RangeError('progress must be finite');
  }
  return Math.min(1, Math.max(0, progress));
}

function snapshotPaths(paths) {
  if (paths == null || typeof paths[Symbol.iterator] !== 'function') {
    throw new TypeError('paths must be iterable');
  }
  const snapshot = Array.from(paths);
  if (snapshot.some(path => !path || typeof path.setAttribute !== 'function')) {
    throw new TypeError('each path must provide setAttribute');
  }
  return Object.freeze(snapshot);
}

function readTraces(frame, count) {
  if (!frame || !Array.isArray(frame.traces) || frame.traces.length !== count) {
    throw new TypeError('sample must return the expected traces array');
  }
  for (let i = 0; i < count; i++) {
    if (typeof frame.traces[i] !== 'string') {
      throw new TypeError('each sampled trace must be a string');
    }
  }
  return frame.traces;
}

/**
 * Write sampled duet geometry to an owned set of SVG path elements.
 * The sampler remains the source of truth for animation and its own caches.
 */
export function createDuetWriter(paths, sample) {
  if (typeof sample !== 'function') {
    throw new TypeError('sample must be a function');
  }
  const ownedPaths = snapshotPaths(paths);
  const committed = Array(ownedPaths.length).fill(null);
  let hasProgress = false;
  let lastProgress;

  return function draw(progress = 0) {
    const normalized = normalizeProgress(progress);
    if (hasProgress && normalized === lastProgress) return 0;

    // Validate the complete frame before touching any element.
    const traces = readTraces(sample(normalized), ownedPaths.length);
    let writes = 0;
    let writingIndex = -1;
    try {
      for (let i = 0; i < ownedPaths.length; i++) {
        const trace = traces[i];
        if (committed[i] === trace) continue;
        writingIndex = i;
        // Do not mark this path committed until its write returns. If it throws,
        // the next draw retries it while retaining any earlier successful writes.
        ownedPaths[i].setAttribute('d', trace);
        committed[i] = trace;
        writes++;
      }
    } catch (error) {
      // A failed frame may have partially changed the DOM. Do not let an old
      // equal-progress shortcut hide that partial state on the next draw.
      hasProgress = false;
      // A host setter may assign before throwing. Invalidate only that path so
      // the next seek repairs it without discarding successful earlier writes.
      if (writingIndex >= 0) committed[writingIndex] = null;
      throw error;
    }
    hasProgress = true;
    lastProgress = normalized;
    return writes;
  };
}
