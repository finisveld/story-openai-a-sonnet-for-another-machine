// A chapter boundary projects onto an entrance and exit on the document.
// A reader can move either way across this span. There is no scroll lock.
// Tolerance is in CSS pixels. Only round near an anchor; don't rescale the
// interior. If the two bands overlap, use the nearer anchor (exit on ties).
export function crossing(entrance, exit, position, tolerance = 0) {
  if (tolerance > 0) {
    const toEntrance = Math.abs(position - entrance);
    const toExit = Math.abs(position - exit);
    if (Math.min(toEntrance, toExit) <= tolerance) {
      return toEntrance < toExit ? 0 : 1;
    }
  }
  return Math.min(1, Math.max(0, (position - entrance) / (exit - entrance)));
}

// Fractions of the crossing span, not deltas per scroll event.
const ENTRY = 0.06;
const RETREAT = 0.03;

function nearest(position) {
  return position < 0.5 ? 0 : 1;
}

/**
 * One controller per crossing. Sample with a nondecreasing clock in ms.
 * On first layout or sample(position, nowMs, true) for a jump, discard
 * playback and show the nearest scene (ties go to the next).
 * On resize, reflow(position, nowMs) keeps the current destination and
 * clock inside the span. Both methods settle immediately at either edge.
 * While running, keep sampling on frames even if position hasn't changed.
 */
export function createHandoff(durationMs) {
  const { sample, reflow } = createHandoffCore(durationMs);
  return { sample, reflow };
}

// Share the read trajectory and hysteresis without exposing director state
// through the original createHandoff API.
function createHandoffCore(durationMs) {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    throw new RangeError('durationMs must be finite and non-negative');
  }

  let target; // 0 or 1; keep the direction even after playback finishes.
  let extreme;
  let startPhase, startProgress, startedAt;

  function setLeg(position, nowMs, destination, phase = destination, progress = destination) {
    target = destination;
    extreme = position;
    startPhase = phase;
    startProgress = progress;
    startedAt = nowMs;
  }

  function resume(progress, nowMs, direction) {
    if (progress === 0 || progress === 1) {
      setLeg(progress, nowMs, progress);
      return;
    }
    // Invert smoothstep once at release: director supplied a rendered value,
    // not a playhead phase. Time spent holding that frame must not count.
    const phase = 0.5 - Math.sin(Math.asin(1 - 2 * progress) / 3);
    setLeg(progress, nowMs, direction ?? target ?? nearest(progress), phase, progress);
  }

  function sample(position, nowMs, snap = false) {
    if (target === undefined || snap || durationMs === 0 || position <= 0 || position >= 1) {
      setLeg(position, nowMs, nearest(position));
      return { progress: target, running: false };
    }

    // Evaluate the old trajectory *before* turning. A partial rewind takes
    // only the time already played, independent of the number of samples.
    const endAt = startedAt + Math.abs(target - startPhase) * durationMs;
    let phase = target;
    if (nowMs < endAt) {
      const distance = Math.max(0, nowMs - startedAt) / durationMs;
      phase = startPhase + (target === 1 ? distance : -distance);
    }

    // A slow retreat accumulates from the furthest point. Oscillating in
    // place does not, and neither does sampling a stationary scroll offset.
    extreme = target === 1 ? Math.max(extreme, position) : Math.min(extreme, position);
    const turn = target === 1
      ? position <= 1 - ENTRY && position <= extreme - RETREAT
      : position >= ENTRY && position >= extreme + RETREAT;
    // Ease the playhead, not each leg. Keep the exact rendered value at the
    // start, including repeated samples in the director's release frame.
    const progress = phase === startPhase ? startProgress : phase * phase * (3 - 2 * phase);
    if (turn) setLeg(position, nowMs, 1 - target, phase, progress);
    return { progress, running: phase !== target };
  }

  function reflow(position, nowMs) {
    // Layout movement isn't scroll. Rebase before sampling so the measured
    // retreat is zero, without restarting the trajectory or skipping time.
    extreme = position;
    return sample(position, nowMs);
  }

  return { sample, reflow, resume };
}

/**
 * Create one passage per chapter boundary. Call passage(position, nowMs, mode)
 * with a crossing in [0, 1] and a nondecreasing clock. Render progress and
 * keep sampling on frames while running, even after scrolling stops.
 *
 * - read (default): createHandoff motion. First placement, jump and reduced
 *   all select the nearest endpoint immediately; exactly 0.5 selects 1.
 * - director: show position exactly (even 0.5), without autonomous playback.
 *   Returning to read continues from that frame in the last movement direction.
 *   Without movement, retain the prior target or, on first use, the nearer
 *   endpoint (0.5 heads toward 1). Zero-duration reads always snap.
 *
 * For resize use passage.reflow(position, nowMs) in the current mode. Layout
 * changes don't count as scroll direction. Use jump for anchor navigation.
 */
export function createChapterPassage(durationMs) {
  const motion = createHandoffCore(durationMs);
  let lastMode = 'read';
  let lastPosition, direction;

  function passage(position, nowMs, mode = 'read') {
    position = Math.min(1, Math.max(0, position));
    let frame;
    if (mode === 'director') {
      if (lastPosition !== undefined && position !== lastPosition) {
        direction = position > lastPosition ? 1 : 0;
      }
      frame = { progress: position, running: false };
    } else if (mode === 'read' || mode === 'jump' || mode === 'reduced') {
      if (lastMode === 'director' && mode === 'read') {
        motion.resume(lastPosition, nowMs, direction);
      }
      direction = undefined;
      frame = motion.sample(position, nowMs, mode !== 'read');
    } else {
      throw new RangeError(`Unknown chapter passage mode: ${mode}`);
    }
    lastMode = mode;
    lastPosition = position;
    return frame;
  }

  passage.reflow = (position, nowMs) => {
    // Rebase before sampling so a director resize cannot reverse playback.
    lastPosition = Math.min(1, Math.max(0, position));
    if (lastMode === 'read') return motion.reflow(lastPosition, nowMs);
    return passage(lastPosition, nowMs, lastMode);
  };

  return passage;
}
