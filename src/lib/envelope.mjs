// Normalized parcel pose on the memory diagram, viewBox 0 0 680 154.
// After delivery the same envelope turns into a handwritten page.
export function parcelPose(t) {
  const second = t >= 0.63;
  const u = second ? ease(t, 0.63, 1) : ease(t, 0, 0.37);
  const x = (second ? 340 : 98) + 242 * u;
  if (u === 0 || u === 1) return {x, y: 74, angle: 0};

  // Both axes use eased distance so y stays parabolic in x (SVG +y down).
  // Taper the clockwise tilt (degrees) near the nodes for label clearance.
  const arc = 4 * u * (1 - u);
  return {x, y: 74 + 20 * arc, angle: 15 * arc * arc * (1 - 2 * u)};
}

// Clamped smoothstep: zero velocity on both sides of each handoff.
function ease(t, start, end) {
  const u = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return u * u * (3 - 2 * u);
}

const FLAP_OPEN_AT = 0.30;

/**
 * All positions are CSS px relative to the untransformed width x height sheet
 * wrapper, centred in the sticky stage. Clip at the stage, NOT at the wrapper:
 * the open flap may extend above the paper. Use absolute border-box siblings.
 *
 *   z=0,3  pocket back and opaque front: top:${pocketY}px; height:${pocketHeight}px;
 *          Centre both and the flap with width:${pocketWidth}px;
 *          left:calc(50% - ${pocketWidth / 2}px);
 *   z=2    full sheet, original layout: top:0; left:0; transform-origin:50% 0;
 *          transform:translateY(${paperY}px) scale(${paperScale});
 *          clip-path:inset(0 0 ${clipBottom}px 0);
 *   z=flapBehind ? 1 : 4   flap: top:${pocketY}px; height:${flapHeight}px;
 *          clip-path:polygon(0 0, 100% 0, 50% 100%); transform-origin:50% 0;
 *          transform:rotateX(${flapAngle}deg); backface-visibility:visible;
 *
 * Apply together without CSS transitions. The flap changes layers edge-on.
 */
export function openEnvelope(progress, width, height, stageHeight = height) {
  const turn = ease(progress, 0, FLAP_OPEN_AT);
  const pull = ease(progress, FLAP_OPEN_AT, 0.65);
  const slide = ease(progress, 0.65, 1);
  const pocketWidth = Math.min(width, stageHeight * 0.88, height * 1.23);
  const pocketHeight = pocketWidth / 1.7;
  const flapHeight = pocketHeight * 0.57;
  const flapAngle = 180 * turn;

  // Centre the closed pocket first, then the whole open silhouette. By 90°
  // the hinge has already descended a quarter flap, enough headroom even
  // at the stage width cap. Clear both the stage and a taller sheet on exit.
  const hinge = (height - pocketHeight + flapHeight * turn) / 2;
  const stageBottom = (height + stageHeight) / 2;
  const exit = Math.max(height, stageBottom) + flapHeight + 1;
  const pocketY = hinge * (1 - slide) + exit * slide;

  // Leave 2% clearance on each side. On very wide, short sheets limit the
  // pull so the miniature sheet stays tucked until the sleeve starts moving.
  const tuckedScale = width > 0 ? 0.96 * pocketWidth / width : 1;
  const paperScale = tuckedScale * (1 - slide) + slide;
  const travel = Math.min(hinge, 0.9 * height * tuckedScale);
  const paperY = (hinge - travel * pull) * (1 - slide);

  // Invert translateY(paperY) scale(paperScale) at the moving mouth.
  // clip-path uses the original sheet's coordinates, not the scaled pixels.
  const visible = paperScale > 0 ? (pocketY - paperY) / paperScale : 0;
  return {
    paperY, paperScale, clipBottom: Math.max(0, height - visible),
    pocketY, pocketWidth, pocketHeight,
    flapHeight, flapAngle, flapBehind: flapAngle >= 90,
  };
}

/**
 * Use the same progress and stage as openEnvelope. The seal is a separate
 * sibling, never a child of the clipped flap or moving pocket:
 *   position:absolute; z-index:5; pointer-events:none; box-sizing:border-box;
 *   left:${x}px; top:${y}px; width:${2*r}px; height:${2*r}px; border-radius:50%;
 *   transform:translate(-50%, -50%) rotate(${angle}deg); opacity:${opacity};
 */
export function sealPose(progress, width, height, stageHeight = height) {
  const {pocketWidth, pocketY, flapHeight} = openEnvelope(progress, width, height, stageHeight);
  // Follow the centred sleeve's descent, not the rotation of the lid.
  const r = pocketWidth * 0.062;
  const edgeOn = FLAP_OPEN_AT / 2;
  const u = ease(progress, 0, edgeOn);
  return {
    x: width / 2 + r * u,
    y: pocketY + flapHeight + r * u * (0.5 + 2.5 * u),
    r,
    opacity: 1 - ease(progress, 0.05, edgeOn),
    angle: 18 * u,
  };
}
