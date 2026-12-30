// Times on both engraved scales are read at the fixed north index. The two
// ends of the moving gold arc, in contrast, run clockwise on the fixed limb.
export const meridianStops = [0, 0.5, 1];

const clamp = n => Math.min(1, Math.max(0, n));
const progress = t => Number.isFinite(t) ? clamp(t) : 0;
const round = n => Math.round(n * 10000) / 10000 || 0;
const pair = n => String(n).padStart(2, '0');
const hm = minutes => `${pair(Math.floor(minutes / 60))}:${pair(minutes % 60)}`;

function ease(p, start, end) {
  const x = clamp((p - start) / (end - start));
  return x * x * (3 - 2 * x);
}

// Orthographic graticule. North projects to (0,-188), the centre of the star.
// Each longitude is the visible half of a great circle: its major axis lies
// on the horizon, its minor radius is the projected pole height times |sin λ|.
const radius = 241;
const pole = 188;
const tilt = Math.sqrt(1 - (pole / radius) ** 2);
const rad = Math.PI / 180;

function longitudes(degrees) {
  let path = '';
  for (let k = 0; k < 180; k += 15) {
    const lambda = (k - degrees) * rad;
    const sin = Math.sin(lambda);
    const u = tilt * sin;
    const v = Math.cos(lambda);
    const scale = radius / Math.hypot(u, v);
    const x = round(u * scale);
    const y = round(v * scale);
    const angle = round(Math.atan2(v, u) / rad);
    const minor = round(pole * Math.abs(sin));
    path += `M${-x} ${-y}A${radius} ${minor} ${angle} 0 ${sin > 0 ? 1 : 0} ${x} ${y}`;
  }
  return path;
}

export function meridianParallels() {
  let path = '';
  for (let lat = -45; lat <= 75; lat += 15) {
    const a = lat * rad;
    const w = radius * Math.cos(a);
    const h = tilt * w;
    const cy = -pole * Math.sin(a);
    const limit = -tilt * Math.tan(a) * radius / pole;
    const arc = `A${round(w)} ${round(h)} 0`;
    if (limit <= -1) {
      path += `M${round(w)} ${round(cy)}${arc} 0 1 ${-round(w)} ${round(cy)}${arc} 0 1 ${round(w)} ${round(cy)}`;
    } else {
      const x = round(w * Math.sqrt(1 - limit ** 2));
      path += `M${x} ${round(cy + h * limit)}${arc} ${limit < 0 ? 1 : 0} 1 ${-x} ${round(cy + h * limit)}`;
    }
  }
  return path;
}

// Also used by Astro for the unmounted plate. No previous frame, clock or
// viewport is needed, including during the two discrete second-hand beats.
export function meridianFrame(t) {
  const p = progress(t);
  const sweep = ease(p, 0.12, 0.46);
  const elapsed = 2 * clamp((p - 0.72) / 0.18);
  const beats = Math.floor(elapsed + 1e-12);
  const minutes = 12 * 60 + Math.round(450 * sweep);
  const rotation = round(112.5 * sweep + elapsed / 240);
  const slide = ease(p, 0.65, 0.9);
  const phase = sweep < 0.5 ? 0 : p < 0.69 ? 1 : 2;
  return {
    phase,
    utc: hm(minutes),
    pst: hm(minutes - 8 * 60),
    seconds: pair(beats),
    reveal: round(ease(p, 0.69, 0.72)),
    rotation,
    grid: longitudes(rotation),
    night: round(-540 * sweep),
    moons: round(-384 * sweep),
    sun: `${round(112 - 224 * sweep)} ${round(-78 - 13 * 4 * sweep * (1 - sweep))}`,
    paper: round(-265 * (1 - slide)),
    slot: round(ease(p, 0.61, 0.66) * (1 - ease(p, 0.84, 0.91))),
    seal: round(ease(p, 0.9, 0.935)),
  };
}

function attr(node, name, value) {
  const next = String(value);
  if (node.getAttribute(name) !== next) node.setAttribute(name, next);
}

function text(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

export function mountNoonMeridian(root) {
  const part = name => root.querySelector(`[data-nm="${name}"]`);
  const dial = part('dial');
  const arc = part('arc');
  const grid = part('grid');
  const night = part('night');
  const moons = part('moons');
  const sun = part('sun');
  const paper = part('paper');
  const slot = part('slot');
  const seal = part('seal');
  const utc = part('utc');
  const pst = part('pst');
  const times = part('times');
  const seconds = root.querySelectorAll('[data-nm="seconds"]');
  const entries = root.querySelectorAll('[data-nm="entry"]');
  const buttons = root.querySelectorAll('button[data-nm="stop"]');
  let lastProgress = 0;
  let manualAt = null;
  let displayed = null;
  let destroyed = false;

  function show(p) {
    if (displayed === p) return;
    const f = meridianFrame(p);
    attr(dial, 'transform', `rotate(${-f.rotation})`);
    attr(arc, 'transform', `rotate(${f.rotation})`);
    attr(grid, 'd', f.grid);
    attr(night, 'transform', `translate(${f.night} 0)`);
    attr(moons, 'transform', `translate(${f.moons} 0)`);
    attr(sun, 'transform', `translate(${f.sun})`);
    attr(paper, 'transform', `translate(0 ${f.paper})`);
    attr(slot, 'opacity', f.slot);
    attr(seal, 'opacity', f.seal);
    text(utc, f.utc);
    text(pst, f.pst);
    seconds.forEach(node => {
      text(node, `:${f.seconds}`);
      attr(node, 'aria-hidden', f.reveal === 0);
    });
    if (times.style.getPropertyValue('--nm-reveal') !== String(f.reveal)) {
      times.style.setProperty('--nm-reveal', String(f.reveal));
    }
    entries.forEach((entry, i) => attr(entry, 'aria-hidden', i !== f.phase));
    buttons.forEach((button, i) => attr(button, 'aria-pressed', i === f.phase));
    displayed = p;
  }

  function playback() {
    const classes = root.ownerDocument.documentElement.classList;
    return classes.contains('directing') || classes.contains('recording');
  }

  function paint(t) {
    if (destroyed) return;
    lastProgress = progress(t);
    // A host remeasure can differ by an ulp. Compare with the actual scroll
    // position at selection, never with the manually selected scene's stop.
    if (manualAt !== null && Math.abs(lastProgress - manualAt) < 1e-8 && !playback()) return;
    manualAt = null;
    show(lastProgress);
  }

  function select(index) {
    if (destroyed || playback()) return;
    manualAt = lastProgress;
    show(meridianStops[index]);
  }

  function compare() {
    // Follow the visible stop, not lastProgress: it can be a manual selection
    // or the server-rendered plate before the host's first paint.
    select(buttons[0].getAttribute('aria-pressed') === 'true' ? 1 : 0);
  }

  const controls = Array.from(buttons, (button, i) => [button, () => select(i)]);
  controls.push([times, compare]);
  for (const [button, click] of controls) {
    button.addEventListener('click', click);
    button.disabled = false;
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    for (const [button, click] of controls) {
      button.removeEventListener('click', click);
      button.disabled = true;
    }
  }

  return { paint, destroy };
}
