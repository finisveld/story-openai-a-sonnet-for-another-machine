// The render host uses a 1920 x 1080 gate at 60 frames per second.
// This module contains pure geometry. Screen centre in sheet units is (x,y).
// zoom > 1 enlarges type. roll is in degrees. lift and shade are in [0,1].
export const FPS = 60;
export const DURATION = 12;
export const OFFSET = 1640;

const FRAME_COUNT = DURATION * FPS;
const LAST = FRAME_COUNT - 1;
const DRIFT_X = 60;
const PAN_X = OFFSET + 20 - DRIFT_X;

// Quintic smootherstep joins the holds with zero velocity and acceleration.
// Mirror the first half to avoid cancellation near the end of a move.
function ease(frame, start, end) {
  if (frame <= start) return 0;
  if (frame >= end) return 1;
  const t = (frame - start) / (end - start);
  const u = Math.min(t, 1 - t);
  const s = u * u * u * (10 + u * (6 * u - 15));
  return t <= 0.5 ? s : 1 - s;
}

export function pose(frame) {
  const drift = ease(frame, 0, LAST);
  const pan = ease(frame, 270, 370);
  // Widen most at mid-pan, leaving the slow push intact on both holds.
  const widen = 4 * pan * (1 - pan);

  // Each ease peaks at 1.875 / span, so even the sum of the pan and
  // diagonal drift speeds is below 30.2 sheet units per frame.
  return {
    x: PAN_X * pan + DRIFT_X * drift,
    // Track upward as the push enlarges the folio at the top of the sheet.
    y: 0 - 30 * drift,
    zoom: 1 + 0.075 * drift - 0.04 * widen,
    roll: drift - 1,
    lift: ease(frame, FRAME_COUNT - 56, LAST),
    shade: drift,
  };
}
