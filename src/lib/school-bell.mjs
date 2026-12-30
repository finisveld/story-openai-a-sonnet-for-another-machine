// Reversible typesetting study for an interactive publication.
const LAG = 1 / 16;
const TURNS = [
  { at: 1 / 8, angle: 24 },
  { at: 3 / 8, angle: -16 },
  { at: 5 / 8, angle: 8 },
];
const REST_AT = 1 - LAG;
const STOPS = [{ at: 0, angle: 0 }, ...TURNS, { at: REST_AT, angle: 0 }];
// The final ripple and the clapper both settle at t = 1.
const RING_DURATION = REST_AT - TURNS[TURNS.length - 1].at;

function swing(t) {
  if (t <= 0) return 0;
  for (let i = 1; i < STOPS.length; i++) {
    const from = STOPS[i - 1];
    const to = STOPS[i];
    if (t <= to.at) {
      const u = (t - from.at) / (to.at - from.at);
      // Smoothstep is monotone with zero speed at both ends of each swing.
      const eased = u * u * (3 - 2 * u);
      return from.angle + (to.angle - from.angle) * eased;
    }
  }
  return 0;
}

function ripple(age) {
  if (age < 0) return { radius: 22, opacity: 0 };
  const u = Math.min(1, age / RING_DURATION);
  return { radius: 22 + (145 - 22) * u, opacity: (1 - u) ** 2 };
}

// Both angles are degrees from vertical, not nested rotations.
export function bellFrame(t) {
  const time = t > 0 ? Math.min(t, 1) : 0;
  const clapperTime = time - LAG;
  return {
    bell: swing(time),
    clapper: 1.25 * swing(clapperTime),
    // Each delayed clapper turn is a strike, even when seeking backwards.
    rings: TURNS.map(({ at }) => ripple(clapperTime - at)),
  };
}

// The owner lives on the trip, not in a page-wide registry or animation loop.
const BELL_OWNER = Symbol('school-bell');

// Scale about the foot of the hills (800, 600), then truck horizontally.
// Even at minimum zoom the side bleed is 800 * 0.06 > 32, at every depth.
function plateMotion(progress, depth) {
  // Ease out of the push-in early so the final movement reads as a pan.
  const extra = (0.06 + 0.06 * progress * (2 - progress)) * depth;
  const pan = 32 * (2 * progress - 1) * depth;
  return `matrix(${1 + extra} 0 0 ${1 + extra} ${pan - 800 * extra} ${-600 * extra})`;
}

export function mountBell(root) {
  root?.[BELL_OWNER]?.();
  const svg = root?.querySelector('.school-stage > svg');
  const sky = svg?.querySelector('.school-sky');
  const hills = svg?.querySelector('.school-hills');
  const house = svg?.querySelector('.school-house');
  const bank = svg?.querySelector('.school-bank');
  const bell = svg?.querySelector('#bell');
  const tongue = svg?.querySelector('#tongue');
  const circles = svg?.querySelectorAll('.peal circle');
  if (!sky || !hills || !house || !bank || !bell || !tongue || circles.length !== 3) {
    return { paint() {}, destroy() {} };
  }

  // Snapshot authored attributes once, including the distinction between empty and absent.
  const undo = [];
  function remember(node, name) {
    const original = node.getAttribute(name);
    undo.push(() => {
      if (original === null) node.removeAttribute(name);
      else node.setAttribute(name, original);
    });
    return original;
  }

  function transform(node, local = false) {
    const base = remember(node, 'transform');
    return (motion) => {
      // Camera motion is in scene space; rotations are in each joint's local space.
      const value = !base ? motion : local ? `${base} ${motion}` : `${motion} ${base}`;
      node.setAttribute('transform', value);
    };
  }
  const moveSky = transform(sky);
  const moveHills = transform(hills);
  const moveHouse = transform(house);
  const moveBank = transform(bank);
  const swingBell = transform(bell, true);
  const swingTongue = transform(tongue, true);
  for (const circle of circles) {
    remember(circle, 'r');
    remember(circle, 'opacity');
  }

  // The illustration itself is the scrubber. Leave the caption in the reading order.
  for (const [name, value] of Object.entries({
    role: 'slider', tabindex: '0', 'aria-valuemin': '0', 'aria-valuemax': '100',
  })) {
    remember(svg, name);
    svg.setAttribute(name, value);
  }
  if (!svg.getAttribute('aria-label') && !svg.getAttribute('aria-labelledby')) {
    remember(svg, 'aria-label');
    svg.setAttribute('aria-label', '校钟动画进度');
  }
  if (remember(svg, 'aria-hidden') === 'true') svg.removeAttribute('aria-hidden');
  remember(svg, 'aria-valuenow');

  let live = true;
  let time = -1;
  let drag = null;
  const heldKeys = new Set();
  function draw(t) {
    const next = t > 0 ? Math.min(t, 1) : 0;
    if (!live || next === time) return;
    const frame = bellFrame(next);
    const progress = next * next * (3 - 2 * next);
    moveSky(plateMotion(progress, 0.2));
    moveHills(plateMotion(progress, 0.5));
    // The house keeps its authored translate(800 344) and cannot slip off the bank.
    const ground = plateMotion(progress, 1);
    moveHouse(ground);
    moveBank(ground);
    swingBell(`rotate(${frame.bell})`);
    swingTongue(`rotate(${frame.clapper})`);
    frame.rings.forEach(({ radius, opacity }, i) => {
      circles[i].setAttribute('r', String(radius));
      circles[i].setAttribute('opacity', String(opacity));
    });
    const percent = Math.round(next * 100);
    if (percent !== Math.round(time * 100)) svg.setAttribute('aria-valuenow', String(percent));
    time = next;
  }

  // A held gesture owns the playhead. Only a new host frame can take it back on release.
  function paint(t) {
    if (live && !drag && heldKeys.size === 0) draw(t);
  }

  function on(type, listener) {
    svg.addEventListener(type, listener);
    undo.push(() => svg.removeEventListener(type, listener));
  }
  on('pointerdown', (event) => {
    if (drag || heldKeys.size > 0 || event.button !== 0 || event.isPrimary === false) return;
    const { width } = svg.getBoundingClientRect();
    if (!(width > 0)) return;
    try {
      svg.setPointerCapture(event.pointerId);
    } catch {
      // A cancelled or synthetic pointer may no longer be capturable.
      return;
    }
    drag = { id: event.pointerId, x: event.clientX, width, time };
  });
  on('pointermove', (event) => {
    if (drag && drag.id === event.pointerId) {
      draw(drag.time + (event.clientX - drag.x) / drag.width);
    }
  });
  function endDrag(event) {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    const { id } = drag;
    drag = null;
    if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id);
  }
  on('pointerup', endDrag);
  on('pointercancel', endDrag);
  on('lostpointercapture', endDrag);
  on('keydown', (event) => {
    if (drag || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    let next = time;
    switch (event.key) {
      case 'ArrowLeft': case 'ArrowDown': next -= 1 / 32; break;
      case 'ArrowRight': case 'ArrowUp': next += 1 / 32; break;
      case 'Home': next = 0; break;
      case 'End': next = 1; break;
      default: return;
    }
    event.preventDefault();
    // Set.add absorbs browser key-repeat without creating another owner.
    heldKeys.add(event.key);
    draw(next);
  });
  on('keyup', ({ key }) => {
    heldKeys.delete(key);
  });
  function release() {
    heldKeys.clear();
    endDrag();
  }
  on('blur', release);

  function destroy() {
    if (!live) return;
    live = false;
    release();
    for (const restore of undo.reverse()) restore();
    delete root[BELL_OWNER];
  }
  root[BELL_OWNER] = destroy;
  draw(0);
  return { paint, destroy };
}
