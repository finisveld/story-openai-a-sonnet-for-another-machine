import { createChapterPassage } from './handoff.mjs';

const FAST_DRAG = 0.6;

/**
 * One driver per boundary. Feed sample the latest normalized crossing and a
 * nondecreasing RAF timestamp in ms. Render every result. Request another
 * frame while running, even with no scroll; otherwise wake on new input.
 * Director frames are externally driven (running is false while scrubbing).
 *
 * Pass director/reduced on EVERY frame. Latch jump (navigation) and reflow
 * (new layout) until the first frame with fresh measurements, then clear
 * both. Don't feed the resized position as a scroll before that frame.
 *
 * Priority: reduced (always the final frame), director (exact position),
 * explicit jump, reflow, fast manual drag, ordinary read. On leaving reduced,
 * re-anchor at the current page before returning to read or director.
 * First read and jumps pick the nearer endpoint (0.5 goes to 1). A reflow
 * rebases movement without changing direction; either edge still settles.
 */
export function createPassageDriver(durationMs) {
  const passage = createChapterPassage(durationMs);
  let mode = 'read';
  let lastPosition;

  return function sample(position, nowMs, {
    director = false, reduced = false, jump = false, reflow = false,
  } = {}) {
    const previousMode = mode;
    const previousPosition = lastPosition;
    position = Math.min(1, Math.max(0, position));
    lastPosition = position;
    mode = reduced ? 'reduced' : director ? 'director' : 'read';

    if (reduced) return passage(1, nowMs, 'reduced');

    // Only successive manual observations count. At exactly 0.6 keep reading
    // (e.g. 0.8 - 0.2 rounds just above 0.6 in binary floating point).
    const fastDrag = mode === 'read' && previousMode === 'read' && !reflow &&
      previousPosition !== undefined &&
      Math.abs(position - previousPosition) > FAST_DRAG + Number.EPSILON;

    if (previousMode === 'reduced' || (mode === 'read' && jump) || fastDrag) {
      // Clear the old target and direction. Jump is a pulse, not the mode
      // passage.reflow should see if the very next frame is a resize.
      passage(position, nowMs, 'jump');
      return passage(position, nowMs, mode);
    }

    if (!reflow) return passage(position, nowMs, mode);
    if (mode === previousMode) return passage.reflow(position, nowMs);

    // Resize and a director toggle landed in the same frame. Enter only
    // after rebasing, or release at the last rendered frame before rebasing.
    if (director) {
      passage.reflow(position, nowMs);
      return passage(position, nowMs, 'director');
    }
    passage(previousPosition, nowMs, 'read');
    return passage.reflow(position, nowMs);
  };
}
