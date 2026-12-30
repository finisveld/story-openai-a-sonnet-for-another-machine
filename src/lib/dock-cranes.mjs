// The print, its two scores and the moving rig all use these same assignments.
export const dockLetters = ['A', 'B', 'C', 'D'];
export const dockScores = [
  dockLetters.flatMap((_, i) => [{ inbound: i }, { outbound: i }]),
  [{ inbound: 0 }, { inbound: 1, outbound: 0 }, { inbound: 2, outbound: 1 },
    { inbound: 3, outbound: 2 }, { outbound: 3 }]
];

const deck = 560;
const quay = 532;
const clearance = 394;
const bridle = 114; // bottom of crate to lifting eye
const home = [202, 998];
const clamp = n => Math.max(0, Math.min(1, n));
const mix = (a, b, t) => a + (b - a) * t;
function ease(t, a, b) {
  const u = clamp((t - a) / (b - a));
  return u * u * (3 - 2 * u);
}

const left = i => 359 - 98 * i;
const right = i => 1135 - 98 * i;
const slot = (run, i) => run ? 545 + 110 * (i % 2) : 600;

function transfer(run, { inbound, outbound }) {
  // Idle heads wait outboard. Both empty returns interpolate together, so
  // the heads remain ordered even when the far berth is in use.
  const wait = outbound < 3 ? left(outbound + 1) : home[0];
  return [
    inbound == null ? [wait, wait] : [left(inbound), slot(run, inbound)],
    outbound == null ? [912, 912] : [slot(run, outbound), right(outbound)]
  ];
}
const paths = dockScores.map((score, run) => score.map(s => transfer(run, s)));

// Time is local to ONE beat. A clear, unloaded hook slews across the seam
// between beats. The load moves only after the eye and hook have met.
function crane(run, index, f, side) {
  const route = paths[run];
  const [start, end] = route[index][side];
  const from = side ? quay : deck;
  const to = side ? deck : quay;
  const sweep = ease(f, .34, .66);
  const loadX = mix(start, end, sweep);
  const loadY = mix(from, clearance, ease(f, .23, .34))
    - 24 * Math.sin(Math.PI * sweep) ** 2 + (to - clearance) * ease(f, .66, .77);

  let x = loadX;
  if (f < .14) {
    const prev = route[index - 1];
    x = mix(prev ? prev[side][1] : home[side], start, ease(f, prev ? -.14 : 0, .14));
  } else if (f > .86) {
    const next = route[index + 1];
    x = mix(end, next ? next[side][0] : home[side], ease(f, .86, next ? 1.14 : 1));
  }
  let hook = clearance - bridle;
  if (start !== end) {
    if (f < .23) hook += (from - clearance) * ease(f, .14, .23);
    else if (f > .77) hook += (to - clearance) * (1 - ease(f, .77, .86));
    else hook = loadY - bridle;
  }
  // The tip is on a circle, not a linear interpolation of two angles.
  const base = side ? 756 : 444;
  const dx = x - base;
  const tip = 464 - Math.sqrt(444 ** 2 - dx ** 2);
  const angle = Math.asin(dx / 444) * 180 / Math.PI;
  return { base, angle, x, tip, hook, loadX, loadY };
}

// A whole-number position is a settled plate, including position zero.
// View 2 is the collation: leave all four loads on the receiving deck.
export function dockFrame(view, position = 0) {
  const run = view === 0 ? 0 : 1;
  const score = dockScores[run];
  const bounded = view === 2 ? score.length : Math.min(score.length, Math.max(0, position));
  // Decimal scroll anchors can land a few ulps on either side of a downbeat.
  const nearest = Math.round(bounded);
  const p = Math.abs(bounded - nearest) < 1e-10 ? nearest : bounded;
  const index = Math.min(Math.floor(p), score.length - 1);
  const arms = [0, 1].map(side => crane(run, index, p - index, side));
  const boxes = dockLetters.map((_, i) => {
    const arrival = run ? i : i * 2;
    if (index < arrival) return { x: left(i), y: deck };
    if (index > arrival + 1) return { x: right(i), y: deck };
    const arm = arms[index - arrival];
    return { x: arm.loadX, y: arm.loadY };
  });
  return { view, beat: Math.ceil(p), arms, boxes, sail: 0, split: run };
}

// Equal beat durations in the two takes. Change watch only with both boats
// (including every crate) outside the engraved field [-1050, 2250].
export function dockReading(progress) {
  const t = clamp(progress);
  if (t >= .91) return dockFrame(2);
  if (t <= .5) return dockFrame(0, (t - .02) / .0575);
  if (t >= .58) return dockFrame(1, (t - .60) / .0575);
  const departing = t < .54;
  const frame = departing ? dockFrame(0, 8) : dockFrame(1);
  const distance = 1 - Math.abs(t - .54) / .04;
  frame.sail = 1510 * distance ** 2;
  frame.split = ease(t, .515, .565);
  for (const box of frame.boxes) box.x += departing ? frame.sail : -frame.sail;
  return frame;
}

export function mountDockCranes(root) {
  const all = key => Array.from(root.querySelectorAll(`[data-dc-${key}]`));
  const modes = all('mode');
  const steps = all('step');
  const cranes = all('crane');
  const [count, separator, total] = all('count');
  const booms = all('boom');
  const cables = all('cable');
  const hooks = all('hook');
  const boxes = all('box');
  const boats = all('boat');
  const beds = all('bed');
  const transform = (node, value) => node.setAttribute('transform', value);
  const move = (node, x, y) => transform(node, `translate(${x} ${y})`);
  let dead = false;
  let last = null;
  let current;

  function render(frame) {
    const { view, beat, sail, split } = frame;
    if (!current || current.view !== view || current.beat !== beat) {
      root.setAttribute('data-dc-view', String(view));
      modes.forEach((node, i) => node.setAttribute('aria-pressed', String(i === view)));
      steps.forEach(node => {
        const active = Number(node.dataset.dcRun) === view && Number(node.dataset.dcStep) === beat;
        node.setAttribute('aria-current', String(active));
      });
      count.textContent = String(view === 2 ? 8 : beat);
      separator.textContent = view === 2 ? ':' : '⁄';
      total.textContent = view === 0 ? '8' : '5';
    }
    if (current?.sail !== sail) {
      move(boats[0], -sail, 0);
      move(boats[1], sail, 0);
    }
    if (current?.split !== split) {
      move(beds[0], 600 - split * 55, 0);
      move(beds[1], 600 + split * 55, 0);
      beds[1].setAttribute('opacity', String(split));
    }
    frame.arms.forEach(({ angle, x, tip, hook }, i) => {
      transform(booms[i], `rotate(${angle})`);
      // Terminate inside the sheave and the block, not through the open hook.
      transform(cables[i], `translate(${x} ${tip + 10}) scale(1 ${hook - tip - 37})`);
      move(hooks[i], x, hook);
    });
    frame.boxes.forEach(({ x, y }, i) => move(boxes[i], x, y));
    current = frame;
  }

  // The host owns time. A remeasurement at the same scroll position must
  // not take the plate away from someone inspecting a beat by hand.
  function paint(t) {
    const p = clamp(t);
    if (dead || (last !== null && Math.abs(last - p) < 1e-8)) return;
    last = p;
    render(dockReading(p));
  }
  const buttons = [...modes, ...steps];
  function select(event) {
    const { dcMode, dcRun, dcStep } = event.currentTarget.dataset;
    if (!dead) render(dcMode !== undefined ? dockFrame(Number(dcMode))
      : dockFrame(Number(dcRun), Number(dcStep)));
  }
  function advance(event) {
    if (dead) return;
    if (event.type === 'keydown') {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (event.repeat) return;
    }
    // Both cranes advance the displayed beat. Only the comparison spread
    // assigns a separate score to each side; its 8:5 is not a beat number.
    const { view, beat } = current;
    const run = view === 2 ? Number(event.currentTarget.dataset.dcCrane) : view;
    const next = view === 2 ? 1 : (beat % dockScores[run].length) + 1;
    render(dockFrame(run, next));
  }
  buttons.forEach(node => node.addEventListener('click', select));
  cranes.forEach(node => {
    node.addEventListener('click', advance);
    node.addEventListener('keydown', advance);
  });
  paint(0);
  return {
    paint,
    destroy() {
      dead = true;
      buttons.forEach(node => node.removeEventListener('click', select));
      cranes.forEach(node => {
        node.removeEventListener('click', advance);
        node.removeEventListener('keydown', advance);
      });
    }
  };
}
