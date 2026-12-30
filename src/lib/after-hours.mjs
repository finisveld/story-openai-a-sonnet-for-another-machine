// One coordinate system for the engraving, the illuminated trail and the hand.
// u counts turns relative to the red stop, NOT units of reading time.
const TAU = 2 * Math.PI;
const STOP = -39;
const CLOSED = 181;
const OPEN = 90;
const PITCH = 45;
const RESTS = [0.17, 0.71, 1];

// Document-local SVG fragment IDs must also be stable across static builds.
// Escape the escape character too: a space and a literal "_20_" must differ.
export function afterHoursPrefix(instance) {
  const key = String(instance ?? 'main').replace(/[^a-zA-Z0-9-]/gu,
    char => `_${char.codePointAt(0).toString(16)}_`);
  return `ah-${key}-`;
}

function progress(t) {
  return t > 0 ? Math.min(1, t) : 0;
}

function ease(t, a, b) {
  const x = progress((t - a) / (b - a));
  return x * x * (3 - 2 * x);
}

function n(value) {
  return Math.round(value * 1000) / 1000;
}

// Fixed knots relative to the original stop, NOT relative to the growing end.
// Both paths pass exactly through u=0 even halfway through opening the dial.
// Only the first and last Hermite pieces can be shorter than 1/16 turn.
function rail(from, to, radius, pitch) {
  let path = '';
  let previous = from;
  let u = from;
  for (let k = Math.floor(from * 16) + 1; ; k++) {
    const angle = STOP * Math.PI / 180 + TAU * u;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const r = radius + pitch * u;
    const x = r * c;
    const y = r * s;
    const dx = pitch * c - TAU * y;
    const dy = pitch * s + TAU * x;
    const incoming = (u - previous) / 3;
    if (u === from) path = `M${n(x)} ${n(y)}`;
    else path += ` ${n(x - dx * incoming)} ${n(y - dy * incoming)} ${n(x)} ${n(y)}`;
    if (u === to) return path;
    const next = Math.min(to, k / 16);
    const outgoing = (next - u) / 3;
    path += `C${n(x + dx * outgoing)} ${n(y + dy * outgoing)}`;
    previous = u;
    u = next;
  }
}

// The unlit continuation behind the watch. Its inner turns register with the
// expanded face just before the pull-back.
export function afterHoursChart() {
  return rail(-1, 8, OPEN, PITCH);
}

// Shared by static rendering and the host. All poses are absolute; visiting
// either end directly or in reverse does not require an intervening frame.
export function afterHoursFrame(t) {
  const p = progress(t);
  const wind = ease(p, 0.018, 0.125);
  const open = ease(p, 0.225, 0.515);
  const unroll = ease(p, 0.29, 0.615);
  const onward = ease(p, 0.305, 0.68);
  const away = ease(p, 0.745, 0.955);
  const radius = CLOSED + (OPEN - CLOSED) * open;
  const pitch = PITCH * open;
  const u = -0.54 * (1 - wind) + 2.19 * onward;
  const reach = radius + pitch * u;
  const size = 1 + 0.18 * open - 0.65 * away;
  return {
    phase: p < 0.27 ? 0 : p < 0.825 ? 1 : 2,
    world: `translate(${n(-42 * away)} ${n(10 * open + 23 * away)}) scale(${n(size)})`,
    track: rail(-1, 2.34 * unroll, radius, pitch),
    trail: rail(-0.64, u, radius, pitch),
    stop: `rotate(${STOP}) translate(${n(radius)} 0)`,
    hand: `rotate(${n(STOP + 360 * u)})`,
    blade: `scale(${(reach / CLOSED).toFixed(5)} 1)`,
    dusk: String(n(away)),
  };
}

const parts = {
  world: 'transform', track: 'd', trail: 'd', stop: 'transform',
  hand: 'transform', blade: 'transform', dusk: 'opacity',
};

// reading.mjs owns scheduling and measurement. No viewport reads, observers,
// timers, or separate animation clock here.
export function mountAfterHours(root) {
  const bindings = Object.entries(parts).map(([part, attribute]) => ({
    node: root.querySelector(`[data-ah-${part}]`), part, attribute,
  }));
  const leaves = [...root.querySelectorAll('[data-ah-leaf]')];
  const tags = [...root.querySelectorAll('[data-ah-tag]')];
  // The host switches modes without remounting. Permission to move does not
  // grant the director control over a reader's manual selection.
  const directing = () => root.ownerDocument?.documentElement?.classList.contains('directing');
  let disposed = false;
  let manual = false;
  let lastProgress = 0;
  let previous = afterHoursFrame(0); // identical to the static plate

  function show(p) {
    const next = afterHoursFrame(p);
    for (const { node, part, attribute } of bindings) {
      if (previous[part] !== next[part]) node.setAttribute(attribute, next[part]);
    }
    if (previous.phase !== next.phase) {
      tags.forEach((tag, i) => {
        tag.setAttribute('aria-pressed', String(next.phase === i));
        leaves[i].setAttribute('aria-hidden', String(next.phase !== i));
      });
    }
    previous = next;
  }

  const clicks = tags.map((tag, i) => {
    const select = () => {
      if (disposed || directing()) return;
      manual = true;
      show(RESTS[i]);
    };
    tag.disabled = false;
    tag.addEventListener('click', select);
    return select;
  });

  function paint(t) {
    if (disposed) return;
    const p = progress(t);
    // Tolerate rounding on observer refreshes only for a manual override.
    // A director seek must reclaim even that very same scroll position.
    if (manual && !directing() && Math.abs(p - lastProgress) <= Number.EPSILON) return;
    if (!manual && p === lastProgress) return;
    manual = false;
    lastProgress = p;
    show(p);
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    tags.forEach((tag, i) => {
      tag.removeEventListener('click', clicks[i]);
      tag.disabled = true;
    });
    show(0);
  }

  return { paint, destroy };
}
