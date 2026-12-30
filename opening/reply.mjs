// Eight seconds at 60 fps, with the last exposure at frame 479.
const LAST = 8 * 60 - 1;
const TURN_START = 183;
const TURN_END = 236;

// Integral of smoothstep velocity over one third of the move. Each ramp
// covers a quarter of the distance, matching the cruise at zero acceleration.
function ramp(u) {
  return u * u * u * (2 - u) / 4;
}

// C2 at the holds and at both ends of the constant-speed middle third.
function glide(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < 1 / 3) return ramp(3 * t);
  if (t > 2 / 3) return 1 - ramp(3 * (1 - t));
  return 1.5 * t - 0.25;
}

// Scroll-only sampler: replyTurn(u) takes normalized scroll progress, not frames.
export { glide as replyTurn };

// Fractional frame in, three normalized progress values out. The host sets
// the small push distance per page; both pushes pause while the sheet turns.
export function replyPose(frame) {
  return {
    turn: glide((frame - TURN_START) / (TURN_END - TURN_START)),
    approach: glide(frame / TURN_START),
    settle: glide((frame - TURN_END) / (LAST - TURN_END)),
  };
}
