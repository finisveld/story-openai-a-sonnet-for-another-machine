// Plate coordinates, shared by the printed SVG and the native stone targets.
// Lane indices run left to right. A tier is a number of choices, not a time.
const start = [400, 722];
const fork = [400, 596];
const west = [231, 515];
const east = [564, 509];
const join = [400, 248];
const sill = [400, 207];

// The deck's local y-axis is sheared. Both the stone and the far end of the
// straight crossing lie on that very axis, even on the two oblique bridges.
function lane(x, y, skew, tier, from, approach, climb) {
  const stone = [x + 64 * skew, y + 64];
  const bank = [x - 48 * skew, y - 48];
  return { x, y, skew, tier, stone, bank, from, approach, climb };
}

const lanes = [
  lane(136, 380, 1 / 8, 4, west, 'C208 477 151 496', 'C120 218 275 242'),
  lane(308, 363, -3 / 16, 1, west, 'C246 471 286 480', 'C325 281 383 302'),
  lane(486, 381, 5 / 32, 2, east, 'C547 478 504 494', 'C466 269 417 313'),
  lane(662, 367, -7 / 32, 4, east, 'C587 480 640 482', 'C689 211 524 250'),
];

function edge(members, phase, width, d) {
  const tier = Math.min(...members.map(i => lanes[i].tier));
  return { members, tier, phase, width, d };
}

const all = [0, 1, 2, 3];
const edges = [
  edge(all, 0, 41, `M${start} C311 679 501 661 ${fork}`),
  edge([0, 1], 1, 33, `M${fork} C332 553 244 622 ${west}`),
  edge([2, 3], 1, 33, `M${fork} C441 528 553 600 ${east}`),
  ...lanes.map(({ from, approach, stone }, i) =>
    edge([i], 2, 26, `M${from} ${approach} ${stone}`)),
  ...lanes.map(({ stone, bank, climb }, i) =>
    edge([i], 3, 22, `M${stone} L${bank} ${climb} ${join}`)),
  edge(all, 4, 20, `M${join} Q386 230 ${sill}`),
];

export const frostMap = { start, fork, west, east, join, sill, lanes, edges };

const clamp = x => Math.max(0, Math.min(1, x));
function turn(p, a, b) {
  const x = clamp((p - a) / (b - a));
  return x * x * (3 - 2 * x);
}

// An entire cross-section is drawn together. No distance measurements, clocks
// or independently timed travellers. Leave a still at both ends of the scroll.
function frame(p, choice) {
  if (choice) {
    const { count, stone } = choice;
    return {
      count, stone, leaf: stone !== null || count === 4 ? 2 : count === 2 ? 1 : 0,
      paper: { 1: 1, 2: Number(count >= 2), 4: Number(count === 4) },
      ink: [1, 1, 1, 1, 1], light: stone === null ? 0.64 : 1, drift: turn(p, 0.035, 0.94),
    };
  }
  const two = turn(p, 0.17, 0.23);
  const four = turn(p, 0.36, 0.44);
  return {
    count: p >= 0.4 ? 4 : p >= 0.2 ? 2 : 1,
    stone: null, leaf: p >= 0.8 ? 2 : p >= 0.2 ? 1 : 0,
    paper: { 1: 1, 2: two, 4: four },
    ink: [0.12 + 0.88 * turn(p, 0.035, 0.23), turn(p, 0.23, 0.44),
      turn(p, 0.44, 0.56), turn(p, 0.56, 0.805), turn(p, 0.805, 0.9)],
    light: turn(p, 0.77, 0.94), drift: turn(p, 0.035, 0.94),
  };
}

export function mountFrostPath(root) {
  const find = name => Array.from(root.querySelectorAll(`[data-fp-${name}]`));
  const number = (el, name) => Number(el.getAttribute(`data-fp-${name}`));
  const leaves = find('leaf');
  const keys = find('count');
  const pins = find('stone');
  const [windowButton] = find('window');
  const paper = find('tier');
  const threads = find('ink');
  const seals = find('seal');
  const lamps = find('light');
  const flakes = find('snow');
  const off = [];
  let disposed = false;
  let position = 0;
  let moving;
  let selection = null;
  let shown;

  function draw() {
    const still = moving ? null : { count: 1, stone: null };
    const view = frame(moving ? position : 0, selection ?? still);
    if (shown?.leaf !== view.leaf) {
      for (const el of leaves) el.setAttribute('aria-hidden', String(number(el, 'leaf') !== view.leaf));
    }
    if (shown?.count !== view.count || shown?.stone !== view.stone) {
      for (const key of keys) key.setAttribute('aria-pressed', String(number(key, 'count') === view.count));
      for (const pin of pins) {
        const i = number(pin, 'stone');
        pin.hidden = lanes[i].tier > view.count;
        pin.setAttribute('aria-pressed', String(i === view.stone));
      }
      for (const el of seals) {
        el.setAttribute('opacity', number(el, 'seal') === view.stone ? '1' : '0');
      }
    }
    for (const el of paper) {
      const tier = number(el, 'tier');
      if (shown?.paper[tier] !== view.paper[tier]) el.setAttribute('opacity', String(view.paper[tier]));
    }
    for (const el of threads) {
      const { members, phase, tier } = edges[number(el, 'ink')];
      if (shown?.stone === view.stone && shown.ink[phase] === view.ink[phase] && shown.paper[tier] === view.paper[tier]) continue;
      const selected = view.stone === null || members.includes(view.stone);
      const amount = selected && view.paper[tier] > 0 ? view.ink[phase] : 0;
      el.setAttribute('stroke-dashoffset', String(1 - amount));
    }
    if (shown?.light !== view.light) {
      for (const el of lamps) el.setAttribute('opacity', String(view.light));
    }
    if (shown?.drift !== view.drift) {
      for (const el of flakes) {
        const depth = number(el, 'snow');
        el.setAttribute('transform', `translate(${-8 * depth * view.drift} ${28 * depth * view.drift})`);
      }
    }
    shown = view;
  }

  function listen(button, choose) {
    button.addEventListener('click', choose);
    off.push(() => button.removeEventListener('click', choose));
  }
  function overview(count) {
    selection = { count, stone: null };
    draw();
  }
  for (const key of keys) {
    listen(key, () => overview(number(key, 'count')));
  }
  if (windowButton) {
    windowButton.hidden = false;
    listen(windowButton, () => overview(shown.stone === null ? 4 : shown.count));
  }
  for (const pin of pins) {
    const i = number(pin, 'stone');
    const [x, y] = lanes[i].stone;
    pin.style.left = `${x / 8}%`;
    pin.style.top = `${y / 8}%`;
    listen(pin, () => {
      if (pin.hidden) return;
      selection = { count: shown.count, stone: shown.stone === i ? null : i };
      draw();
    });
  }

  function paint(t) {
    if (disposed) return;
    const next = Number.isFinite(t) ? clamp(t) : 0;
    const animate = root.ownerDocument.documentElement.classList.contains('moving');
    // follow() also repaints after fonts, intersections and viewport changes.
    if (shown && next === position && animate === moving) return;
    // A restored anchor can differ by one rounding unit after resize.
    if (Math.abs(next - position) > Number.EPSILON) selection = null;
    position = next;
    moving = animate;
    draw();
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    for (const detach of off) detach();
    root.removeAttribute('data-fp-ready');
    if (windowButton) windowButton.hidden = true;
    for (const el of leaves) el.removeAttribute('aria-hidden');
    for (const el of [...keys, ...pins]) el.removeAttribute('aria-pressed');
    for (const el of pins) {
      el.hidden = true;
      el.style.removeProperty('left');
      el.style.removeProperty('top');
    }
    for (const el of [...paper, ...lamps, ...seals]) el.removeAttribute('opacity');
    for (const el of threads) el.removeAttribute('stroke-dashoffset');
    for (const el of flakes) el.removeAttribute('transform');
  }

  paint(0);
  root.setAttribute('data-fp-ready', '');
  return { paint, destroy };
}
