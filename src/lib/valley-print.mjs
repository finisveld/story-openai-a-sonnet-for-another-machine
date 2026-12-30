// Shared by the static plate and the reader. All coordinates are in a 1200 × 720 plate,
// with positive y down. The two handles are parametrised by ONE half-chord.
const low = 200;
const high = 490;
const k = 240 / (540 * 540);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
function ease(t, a, b) {
  const u = clamp((t - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
}
const cross = x => 550 - k * x * x;

// Longitudinal section. Each interval is a cubic with linear x. Limiting each
// tangent to the smaller adjacent rise keeps *all* the control polygons downhill.
const step = 240;
const rises = [-155, -128, -45, 0, 21, 99, 176, 195, 240, 334, 361, 384, 459, 510, 529, 611, 683, 707, 763];
const slopes = rises.map((y, i) => Math.min(y - (rises[i - 1] ?? y), (rises[i + 1] ?? y) - y) / step);
function grade(x) {
  const i = Math.floor(x / step) + 3;
  const t = x / step - (i - 3);
  const a = rises[i];
  const b = rises[i + 1];
  const c = a + slopes[i] * step / 3;
  const d = b - slopes[i + 1] * step / 3;
  return mix(mix(mix(a, c, t), mix(c, d, t), t), mix(mix(c, d, t), mix(d, b, t), t), t);
}

function cutPath(turn) {
  // Hermite -> Bézier is exact for the parabola, including during the dissolve
  // between the two sections. The extra intervals only enter once we start panning.
  const last = turn === 1 ? rises.length - 1 : 6;
  let path = '';
  let out;
  for (let i = 0; i <= last; i++) {
    const x = (i - 3) * step;
    const y = mix(cross(x), 420 + rises[i], turn);
    const dy = mix(-2 * k * x, slopes[i], turn) * step / 3;
    path += i ? ` C${out} ${600 + x - step / 3} ${y - dy} ${600 + x} ${y}` : `M${600 + x} ${y}`;
    out = `${600 + x + step / 3} ${y + dy}`;
  }
  return path + ' V2100 H-120 Z';
}
const transverse = cutPath(0);
const downhill = cutPath(1);

// Minimise squared *screen* distance to the selected half-parabola. After
// division by r > 0 its derivative has the sign of a strictly increasing function.
export function projectValleyPoint(x, y, width, height) {
  const weight = (height / 720 / (width / 1200)) ** 2;
  const run = Math.max(x, 0); // Keep a grab on its own side if the finger crosses the bisector.
  const derivative = r => 1 - run / r + 2 * k * (y - cross(r)) * weight;
  if (derivative(low) >= 0) return low;
  if (derivative(high) <= 0) return high;
  let a = low;
  let b = high;
  for (let i = 0; i < 24; i++) {
    const r = (a + b) / 2;
    if (derivative(r) > 0) b = r;
    else a = r;
  }
  return (a + b) / 2;
}

export function valleyFrame(progress, manualRadius) {
  const t = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  const auto = 410 + 65 * ease(t, 0.008, 0.09) - 225 * ease(t, 0.09, 0.20)
    + 177 * ease(t, 0.20, 0.295) - 150 * ease(t, 0.39, 0.47) + 128 * ease(t, 0.47, 0.55);
  const r = clamp(manualRadius ?? auto, low, high);
  const turn = ease(t, 0.57, 0.695);
  const run = ease(t, 0.695, 0.993);
  const pan = run * 2880;
  const lead = run * 105 + Math.sin(Math.PI * run) * 85;
  const sink = grade(pan);
  return {
    chapter: t < 0.265 ? 0 : t < 0.55 ? 1 : 2,
    r, y: cross(r), level: Math.round((r - low) * 100 / (high - low)),
    drop: manualRadius == null ? ease(t, 0.285, 0.39) : 1,
    ink: 1 - ease(t, 0.54, 0.57),
    cut: turn === 0 ? transverse : turn === 1 ? downhill : cutPath(turn),
    camera: `translate(${-pan} ${-sink})`,
    footX: 600 + lead, footY: mix(550, 420 + grade(pan + lead) - sink, turn),
    far: `translate(${-turn * 45 - pan * 0.065} ${-turn * 12 - sink * 0.025})`,
    near: `translate(${-turn * 145 - pan * 0.23} ${-turn * 32 - sink * 0.07})`,
    sun: 79 - turn * 3 - run * 7,
  };
}

const proofs = [0.055, 0.404, 0.855];

export function mountValleyPrint(root) {
  const one = name => root.querySelector(`[data-vp-${name}]`);
  const all = name => Array.from(root.querySelectorAll(`[data-vp-${name}]`));
  const plate = one('plate');
  const tabs = all('select');
  const pages = all('page');
  const handles = all('handle');
  const measure = one('measure');
  const ruler = one('ruler');
  const foot = one('foot');
  const sun = one('sun');
  const layers = ['cut', 'camera', 'near', 'far'].map(name => [one(name), name]);
  const off = [];
  let last = 0;
  let position = 0;
  let current;
  let drag;
  let dead = false;

  function show(t, radius) {
    position = t;
    const f = valleyFrame(t, radius);
    if (current?.chapter !== f.chapter) {
      pages.forEach((page, i) => { page.hidden = i !== f.chapter; });
      tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === f.chapter)));
    }
    for (const [el, name] of layers) {
      if (current?.[name] !== f[name]) el.setAttribute(name === 'cut' ? 'd' : 'transform', f[name]);
    }
    if (current?.sun !== f.sun) sun.style.left = `${f.sun}%`;
    if (current?.footX !== f.footX) foot.style.left = `${f.footX / 12}%`;
    if (current?.footY !== f.footY) foot.style.top = `${f.footY / 7.2}%`;
    if (current?.ink !== f.ink) {
      measure.style.opacity = String(f.ink);
      measure.hidden = !f.ink;
    }
    if (current?.r !== f.r) {
      ruler.style.setProperty('--vp-inset', `${50 - f.r / 12}%`);
      ruler.style.top = `${f.y / 7.2}%`;
      for (const el of handles) el.setAttribute('aria-valuenow', String(f.level));
    }
    if (current?.drop !== f.drop) ruler.style.setProperty('--vp-drop', `${f.drop * 100}%`);
    current = f;
  }

  function listen(el, type, fn) {
    el.addEventListener(type, fn);
    off.push(() => el.removeEventListener(type, fn));
  }
  function release() {
    if (!drag) return;
    const { el, id } = drag;
    drag = null;
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
  }
  function end(e) {
    if (drag && drag.id === e.pointerId && drag.el === e.currentTarget) release();
  }
  function move(e) {
    if (!drag || drag.id !== e.pointerId || drag.el !== e.currentTarget) return;
    const { width, height } = plate.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    // Preserve the finger's grab offset, even on the edge of a target.
    const x = drag.r + drag.sign * (e.clientX - drag.x) * 1200 / width;
    const y = drag.y0 + (e.clientY - drag.y) * 720 / height;
    show(position, projectValleyPoint(x, y, width, height));
  }
  handles.forEach((el, i) => {
    const sign = i ? 1 : -1;
    listen(el, 'pointerdown', e => {
      if (drag || !current.ink || e.button !== 0 || e.isPrimary === false) return;
      el.setPointerCapture(e.pointerId);
      drag = { el, id: e.pointerId, sign, x: e.clientX, y: e.clientY, r: current.r, y0: current.y };
    });
    listen(el, 'pointermove', move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(el, type, end);
    listen(el, 'keydown', e => {
      if (drag || !current.ink || e.altKey || e.metaKey || e.ctrlKey) return;
      const delta = (high - low) / 25;
      let r = current.r;
      switch (e.key) {
        case 'ArrowUp': r += delta; break;
        case 'ArrowDown': r -= delta; break;
        case 'ArrowRight': r += sign * delta; break;
        case 'ArrowLeft': r -= sign * delta; break;
        case 'Home': r = low; break;
        case 'End': r = high; break;
        default: return;
      }
      e.preventDefault();
      show(position, r);
    });
  });
  tabs.forEach((tab, i) => {
    tab.disabled = false;
    listen(tab, 'click', () => { release(); show(proofs[i]); });
  });
  for (const el of handles) el.tabIndex = 0;
  root.setAttribute('data-vp-live', '');
  show(0);

  return {
    paint(t) {
      if (dead) return;
      const next = clamp(Number.isFinite(t) ? t : 0, 0, 1);
      // follow() can repaint the very same stop after fonts load or on resize.
      // Only new travel takes over from a manually selected proof or height.
      if (next === last) return;
      last = next;
      release();
      show(next);
    },
    destroy() {
      if (dead) return;
      dead = true;
      for (const remove of off) remove();
      release();
      show(0);
      for (const el of handles) el.tabIndex = -1;
      for (const tab of tabs) tab.disabled = true;
      root.removeAttribute('data-vp-live');
    },
  };
}
