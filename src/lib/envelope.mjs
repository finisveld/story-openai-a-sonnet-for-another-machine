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

// Measurements are relative to the letter centre before the camera moves.
// The original address becomes the light across the water in both layouts.
export function letterCamera(progress, frame) {
  const {width, height, sheetWidth, sheetHeight, dx, dy, addressWidth, lampX, lampY} = frame;
  const read = Math.min(1, Math.max(0, progress * 2));
  const t = Math.max(0, progress * 2 - 1);
  const pull = ease(t, .035, .57);
  const leave = ease(t, .60, .965);
  const close = Math.max(1, Math.min(1.24, width * .97 / Math.max(1, sheetWidth), height * .96 / Math.max(1, sheetHeight)));
  const skim = 1 + (close - 1) * ease(read, 0, .84);
  const room = Math.max(0, (height - skim * sheetHeight) * .4);
  const pan = Math.min(room, .07 * height) * Math.sin(read * Math.PI * 1.45);
  const focus = Math.max(close, Math.min(2.5, width * .64 / Math.max(1, addressWidth)));
  const scale = (skim + (focus - skim) * pull) * (1 - leave * .94);
  return {
    x: -dx * pull * scale + lampX * leave,
    y: -dy * pull * scale + lampY * leave + pan * (1 - pull) - height * .055 * pull * (1 - leave),
    scale,
    read,
    ink: 1 - ease(t, .055, .39),
    paper: 1 - ease(t, .33, .575),
    copper: 1 - ease(t, .462, .51),
    address: 1 - ease(t, .83, .955),
    flame: ease(t, .73, .94),
  };
}

// The director moves through one smoothstep across this entire panorama.
// End segments have more screen time than equal lengths in the middle.
// Keep both versions synchronized to the original and the departing copy.
export function riverCamera(progress, short) {
  const u = Math.min(1, Math.max(0, progress));
  const [begin, question, answer, meaning] = short
    ? [.024, .163, .355, .58] : [.033, .20, .456, .787];
  const wait = short ? .898 : meaning;
  const incoming = ease(u, question, answer - .04);
  const shore = 1 - ease(u, answer - .036, answer + .011);
  const parcels = ease(u, answer, short ? .62 : .756);
  // Clear the first line before the next ink comes in, including on reverse.
  const enter = point => ease(u, point, point + .011);
  const exit = point => 1 - ease(u, point - .011, point);
  return {
    title: exit(begin),
    question: enter(begin) * exit(question),
    answer: enter(question) * exit(answer),
    meaning: enter(answer) * exit(meaning),
    count: short ? enter(meaning) * exit(wait) : 0,
    wait: enter(wait),
    original: ease(u, .008, .056) * shore,
    duplicate: ease(u, question, question + .06) * shore,
    flight: incoming,
    arc: incoming * (1 - incoming) * 4,
    map: ease(u, answer - .025, answer + .018) * exit(wait),
    parcels,
    sourceLight: .1 + .9 * ease(u, 0, begin),
    farLight: 1 - .8 * ease(u, .01, question) + .8 * incoming,
    drift: .5 - .5 * Math.cos(2 * Math.PI * u),
  };
}
