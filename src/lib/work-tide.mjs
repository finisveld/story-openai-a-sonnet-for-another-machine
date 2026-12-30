// Shared by the static plate and the reader. Indices are type positions only,
// not records: scatter the blind impressions, one per equal-sized stratum.
export const TOTAL = 1119;
export const INKED = 905;

// Stable across builds. Escape the delimiter too, so arbitrary instance
// names (including Chinese) remain distinct in both href and url().
export function tidePrefix(instance) {
  if (instance == null) return 'work-tide-';
  const name = String(instance).replace(/[^a-zA-Z0-9-]/gu, c => `_${c.codePointAt(0).toString(16)}_`);
  return `work-tide-${name}-`;
}

export function tideCount(n) {
  const digits = String(n);
  return n < 1000 ? digits : `${digits[0]},${digits.slice(1)}`;
}

export function tideMarks() {
  const marks = Array.from({ length: TOTAL }, (_, i) => ({
    index: i, layer: 0, cut: (i * 7 + Math.floor(i / 9) + Math.floor(i / 31)) % 5,
  }));
  const blind = TOTAL - INKED;
  for (let j = 0; j < blind; j++) {
    const start = Math.floor(j * TOTAL / blind);
    const size = Math.floor((j + 1) * TOTAL / blind) - start;
    const offset = (j * 17 + Math.floor(j * j / 7) + 2) % size;
    marks[start + offset].layer = 1;
  }
  return marks;
}

const ROWS = 28;
const COLUMNS = Math.ceil(TOTAL / ROWS);
const PITCH = 19.2;
const STEP = PITCH / ROWS;
const BASELINE = 121.5;
const LINE = 11;
export const SHIFT = 104;
const REACH = 40;
const LEAD = 48;
const MID = 640;
const HALF_BEND = 72;
const AXLE = 108;
const clamp = x => Math.min(1, Math.max(0, x));
const progressAt = t => clamp(Number.isFinite(t) ? t : 0);
const round = x => Math.round(x * 1000) / 1000;

function ease(x) {
  const u = clamp(x);
  return u * u * (3 - 2 * u);
}

// A slight rake (one column pitch over the height of the paper) gives each
// sort a distinct crossing of the fold. Its centre crosses at front = i + ½.
function pose(i, front) {
  const delta = front - i - 0.5;
  const shift = SHIFT * (ease((delta + REACH) / (2 * REACH)) - 0.5);
  const x = round(MID + (TOTAL / 2 - i - 0.5) * STEP + shift);
  const y = BASELINE + (i % ROWS) * LINE;
  const distance = delta * STEP + shift;
  const d = Math.abs(distance);
  if (d >= HALF_BEND) return { x, y, sx: 1, slant: 0, sy: 1 };

  // Same cubic shoulder and quadratic lip as the two SVG paper profiles.
  const curl = Math.max(0, 1 - d / 28);
  const lift = -16 * ease((HALF_BEND - d) / 44) + 26 * curl * curl;
  const squash = round(1 - 0.58 * curl);
  const slant = round(-0.075 * (distance / 8) * curl);
  return { x, y: round(y + lift), sx: squash, slant, sy: round(1 - 0.36 * curl) };
}

export function markTransform(i, front) {
  const { x, y, sx, slant, sy } = pose(i, front);
  return sx === 1 ? `translate(${x} ${y})` : `matrix(${sx} ${slant} 0 ${sy} ${x} ${y})`;
}

// Local outlines shared by the engraved keys, flat columns and moving band.
// Each stroke is a closed polygon; the last die has an even-odd counter.
const dies = [
  [[-6,-2.9, 4.8,-3.4, 6,-1.8, -1,-1.2, -1,1.8, 3,1.4, 4,3.1, -4,3.4, -3,0, -6,-.3]],
  [[-6,-1.5, -2,-1.8, -2,-3.5, 1,-3, .8,-1.6, 6,-2.2, 5,.3, 1,.4, .6,3.5, -2,3, -2,.7, -6,1]],
  [[-6,-2.5, 5,-3.5, 6,-1.6, -5,-.5], [-4,.7, 3,0, 4,2.4, -4,3.5]],
  [[-5,-3, -2,-3.4, -2,.9, 5,0, 6,2.4, -6,3.5], [0,-3, 5,-3.4, 4.5,-1, 0,-.6]],
  [[-6,-2.6, 5,-3.5, 6,-1, 3,-.8, 1,3.5, -2,3.1, 0,-.5, -6,.2]],
  [[-5.9,-2.8, 5.8,-3.4, 5.5,2.9, -5.6,3.4], [-3.7,-1.3, -3.6,1.6, 3.4,1.2, 3.7,-1.6]],
];

// After an absolute M at the slot centre, use only relative outline commands.
// Closing each stroke restores its first point, not the centre of the die.
function outline(die, sx, slant, sy) {
  let x = 0, y = 0, path = '';
  for (const stroke of die) {
    for (let i = 0; i < stroke.length; i += 2) {
      const dx = stroke[i] - x;
      const dy = stroke[i + 1] - y;
      path += `${i ? ' ' : 'm'}${round(dx * sx)} ${round(dy * sy + dx * slant)}`;
      x = stroke[i];
      y = stroke[i + 1];
    }
    path += 'z';
    x = stroke[0];
    y = stroke[1];
  }
  return path;
}

const flat = dies.map(die => outline(die, 1, 0, 1));
const sorts = tideMarks();

export function tideSample(layer) {
  return `M0 0${flat[layer ? 5 : 1]}`;
}

function printRange(first, end, front) {
  const paths = ['', ''];
  for (let i = first; i < end; i++) {
    const { layer, cut } = sorts[i];
    const die = layer ? 5 : cut;
    const { x, y, sx, slant, sy } = pose(i, front);
    const shape = sx === 1 ? flat[die] : outline(dies[die], sx, slant, sy);
    paths[layer] += `M${x} ${y}${shape}`;
  }
  return paths;
}

// Static SVG: one compound path per column and class. These never get
// queried or rewritten on the client, even for a seek across the whole book.
export function tidePlate() {
  return Array.from({ length: COLUMNS }, (_, c) =>
    printRange(c * ROWS, Math.min(TOTAL, (c + 1) * ROWS), -LEAD));
}

// A cut halfway between two raked columns has >3 units of glyph clearance.
// Both clips operate in the unshifted plate's coordinates.
function clip(column, edge) {
  const x = MID + (TOTAL / 2 - 0.5) * STEP - SHIFT / 2 + (0.5 - column) * PITCH;
  const at = y => round(x - (y - BASELINE) * STEP / LINE);
  return `M${edge} 100H${at(100)}L${at(440)} 440H${edge}Z`;
}

// Partition by absolute front, never by the previous sample: received flat
// columns, at most four columns across the turn, then the remaining supply.
export function tideBand(front) {
  const first = Math.min(COLUMNS, Math.max(0, Math.floor((front - REACH) / ROWS)));
  const end = Math.min(COLUMNS, Math.max(0, Math.ceil((front + REACH) / ROWS)));
  const paths = printRange(first * ROWS, Math.min(TOTAL, end * ROWS), front);
  return {
    clips: [clip(end, 0), clip(first, 2 * MID)],
    paths: paths.map(d => d || 'm0 0'),
  };
}

function emphasis(ink, blind) {
  return {
    selected: ink >= 0.5 ? 0 : blind >= 0.5 ? 1 : -1,
    density: [round(0.96 + 0.04 * ink - 0.8 * blind), round(0.55 - 0.36 * ink + 0.45 * blind)],
  };
}

// Project a registration rule on the front half of a turning cylinder.
// Its width tends to zero at the silhouette, before it rolls out of sight.
function register(turn) {
  const angle = turn * Math.PI / 180;
  const facing = Math.cos(angle);
  if (facing <= 0) return 'scale(0 1)';
  return `translate(${round(-60 * Math.sin(angle))} ${round(8 * (facing - 1))}) scale(${round(facing)} 1)`;
}

// The two rolls exchange equal areas of paper, not equal radii. The small
// run-in/out keeps the entire forme flat at both ends of the sticky section.
export function tideFrame(t) {
  const progress = progressAt(t);
  const front = progress * (TOTAL + 2 * LEAD) - LEAD;
  const count = Math.min(TOTAL, Math.max(0, Math.floor(front + 0.5 + 1e-10)));
  const fold = round(MID + (TOTAL / 2 - front) * STEP);
  const area = (74 ** 2 - 44 ** 2) * progress;
  const feed = Math.sqrt(74 ** 2 - area);
  const take = Math.sqrt(44 ** 2 + area);
  const feedTurn = round((feed - 74) * 72);
  const takeTurn = round((take - 44) * 72);
  const span = end => round(end - AXLE - HALF_BEND + 0.5);
  const parts = {
    supply: `translate(${AXLE} 0) scale(${span(fold)} 1)`,
    receive: `translate(${2 * MID - AXLE} 0) scale(${-span(2 * MID - fold)} 1)`,
    bend: `translate(${fold} 0)`,
    feed: `scale(${round(feed / 64)} 1)`,
    take: `scale(${round(take / 64)} 1)`,
    feedWheel: `rotate(${feedTurn})`,
    takeWheel: `rotate(${takeTurn})`,
    feedRule: register(feedTurn),
    takeRule: register(takeTurn),
  };
  const ink = ease((progress - 0.05) / 0.07) - ease((progress - 0.46) / 0.07);
  const blind = ease((progress - 0.49) / 0.07) - ease((progress - 0.86) / 0.08);
  return { progress, front, count, parts, light: emphasis(ink, blind) };
}

export function mountWorkTide(root) {
  const keys = Array.from(root.querySelectorAll('[data-wt-key]'));
  const layers = Array.from(root.querySelectorAll('[data-wt-layer]'));
  const counter = root.querySelector('[data-wt-count]');
  const clips = Array.from(root.querySelectorAll('[data-wt-clip]'));
  const paths = Array.from(root.querySelectorAll('[data-wt-band]'));
  const isDirecting = () => root.ownerDocument?.documentElement?.classList.contains('directing') === true;
  const initial = tideFrame(0);
  const parts = Object.entries(initial.parts).map(([name]) => [
    name, root.querySelector(`[data-wt-part="${name}"]`),
  ]);
  let frame = initial;
  let band = tideBand(initial.front);
  let light = initial.light;
  let directing = isDirecting();
  let manual = null; // null = automatic; -1 = both; 0/1 = reader's chosen key
  let destroyed = false;

  function illuminate(next) {
    for (let i = 0; i < layers.length; i++) {
      if (light.density[i] !== next.density[i]) {
        layers[i].setAttribute('opacity', String(next.density[i]));
      }
      if ((light.selected === i) !== (next.selected === i)) {
        keys[i].setAttribute('aria-pressed', String(next.selected === i));
      }
    }
    light = next;
  }

  function render(next) {
    for (const [name, node] of parts) {
      if (frame.parts[name] !== next.parts[name]) node.setAttribute('transform', next.parts[name]);
    }
    const nextBand = tideBand(next.front);
    for (let i = 0; i < 2; i++) {
      if (band.clips[i] !== nextBand.clips[i]) clips[i].setAttribute('d', nextBand.clips[i]);
      if (band.paths[i] !== nextBand.paths[i]) paths[i].setAttribute('d', nextBand.paths[i]);
    }
    if (frame.count !== next.count) counter.textContent = tideCount(next.count);
    band = nextBand;
    frame = next;
  }

  function showCue() {
    illuminate(directing || manual === null ? frame.light : emphasis(Number(manual === 0), Number(manual === 1)));
  }

  const handlers = keys.map((key, index) => {
    const select = () => {
      // Even if the automatic cue is already on this key, a first press
      // selects it. A second manual press returns to the full impression.
      if (destroyed || isDirecting()) return;
      manual = manual === index ? -1 : index;
      showCue();
    };
    key.disabled = directing;
    key.addEventListener('click', select);
    return select;
  });

  return {
    paint(t) {
      if (destroyed) return;
      const p = progressAt(t);
      const recording = isDirecting();
      // Host refreshes often repeat a sample. Do no SVG work at all in that
      // case, but entering recording at the same t must suppress reader input.
      if (recording !== directing) {
        directing = recording;
        for (const key of keys) key.disabled = directing;
      } else if (p === frame.progress) return;

      if (p !== frame.progress) {
        if (Math.abs(p - frame.progress) > Number.EPSILON) manual = null;
        render(tideFrame(p));
      }
      showCue();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      keys.forEach((key, i) => {
        key.removeEventListener('click', handlers[i]);
        key.disabled = true;
      });
      if (frame.progress !== 0) render(initial);
      illuminate(initial.light);
    },
  };
}
