// Both the printed plate (Astro) and the player use these lists, in drawing order.
// Coordinates on the quay: (0, 0) is the middle of the steps at the waterline.
export const wharfWindows = [-1, 1].flatMap(side => [
  ...[45, 69, 93, 117].map(x => ({ x: side * x, y: -80, w: 16, h: 54, keep: true })),
  ...[158, 186, 214, 242].map(x => ({ x: side * x, y: -67, w: 17, h: 42, keep: false })),
  { x: side * 291, y: -82, w: 32, h: 59, keep: false },
  ...[10, 31, 52, 73, 94].map(x => ({ x: side * x, y: -142, w: 11, h: 26, keep: false })),
]);

// Three interlaced courses. No random numbers, clock or accumulated deltas.
export const wharfLamps = Array.from({ length: 111 }, (_, i) => {
  const row = Math.floor(i / 37);
  const u = ((i % 37) + (row + 0.5) / 3) / 37;
  const wave = Math.sin(3 * Math.PI * u) ** 2;
  return {
    x: `${(1.5 + 97 * u).toFixed(3)}%`,
    size: 0.62 + ((17 * i) % 41) / 90,
    height: 19 + 24 * row + 16 * wave + ((13 * i) % 17),
    launch: 0.295 + 0.13 * u + 0.001 * ((i * 41) % 83),
    release: 0.67 + 0.055 * (2 - row) + 0.001 * ((i * 23) % 53),
  };
});

// The same hanging points drive the one-cord and five-plus-four editions.
const sag = u => Number((4 * u * (1 - u)).toFixed(4));
export const wharfPapers = Array.from({ length: 9 }, (_, i) => {
  const u = (i + 0.5) / 9;
  const v = i < 5 ? (i + 0.5) / 5 : (i - 4.5) / 4;
  return {
    day: i + 1, row: i < 5 ? 0 : 1,
    x: u * 100, y: sag(u), lean: 5 - 1.25 * i,
    mx: v * 100, my: sag(v), mlean: [5, 3, 0, -3, -5, 5, 2, -2, -5][i],
  };
});

// HTML must not depend on the order of SSR renders. Escape the escape marker
// as well, so e.g. a space cannot collide with the literal string "_20_".
/** @param {string | number} [instance] */
export function wharfNamespace(instance) {
  if (instance === undefined) return 'museum-wharf';
  const key = String(instance).replace(/[^a-zA-Z0-9-]/gu, c => `_${c.codePointAt(0).toString(16)}_`);
  return `museum-wharf-i${key}`;
}

const poses = [0, 0.6, 1];
function ease(t, from, to) {
  if (t <= from) return 0;
  if (t >= to) return 1;
  const p = (t - from) / (to - from);
  return p * p * (3 - 2 * p);
}

// Cache the last *written* value. No computed style or layout reads in paint.
function writer(node, attribute) {
  let previous;
  return value => {
    if (previous !== value) {
      node.setAttribute(attribute, value);
      previous = value;
    }
  };
}

export function mountMuseumWharf(root) {
  const all = name => Array.from(root.querySelectorAll(`[data-wharf-${name}]`));
  const buttons = all('moment');
  const pressed = buttons.map(node => writer(node, 'aria-pressed'));
  const hidden = all('note').map(node => writer(node, 'aria-hidden'));
  const windows = all('window').map((node, i) => {
    const on = 0.035 + ((i * 11) % wharfWindows.length) * 0.011;
    const off = 0.715 + ((i * 17) % wharfWindows.length) * 0.006;
    const { keep } = wharfWindows[i];
    const opacity = writer(node, 'opacity');
    return t => opacity((ease(t, on, on + 0.052) * (keep ? 1 : 1 - ease(t, off, off + 0.081))).toFixed(3));
  });
  const lamps = all('lamp').map((node, i) => {
    const { launch, height, release } = wharfLamps[i];
    const opacity = writer(node, 'opacity');
    const y = writer(node, 'y');
    return t => {
      const light = ease(t, launch, launch + 0.055) * (1 - ease(t, release, release + 0.095));
      const ascent = 0.76 * ease(t, launch, launch + 0.215) + 0.24 * ease(t, 0.54, release + 0.095);
      // Give extinguished lamps the same parked position from either direction.
      y(light === 0 ? '100%' : `${(98 - height * ascent).toFixed(3)}%`);
      opacity(light.toFixed(3));
    };
  });
  const pennants = all('pennant').map((node, i) => {
    const rotate = writer(node, 'transform');
    return t => {
      // Return to the printed angle on both end holds, including initial mount.
      const wind = ease(t, 0.025, 0.14) * (1 - ease(t, 0.84, 0.96));
      const lean = 2.2 * wind * Math.sin(t * 13 - i * 0.8);
      rotate(`rotate(${lean.toFixed(2)} 50 0)`);
    };
  });
  const warmth = all('glow').map(node => writer(node, 'opacity'));
  // The host mounts once and may enter or leave recording at a fixed t.
  // 'moving' enables scrolling, but only 'directing' owns the frame.
  const directing = () => root.ownerDocument?.documentElement?.classList?.contains('directing');
  let disposed = false;
  let progress = 0;
  let manual = false;

  function draw(t) {
    const moment = t < 0.36 ? 0 : t < 0.765 ? 1 : 2;
    pressed.forEach((set, i) => set(String(i === moment)));
    hidden.forEach((set, i) => set(String(i !== moment)));
    for (const update of windows) update(t);
    for (const update of lamps) update(t);
    for (const update of pennants) update(t);
    const glow = ease(t, 0.08, 0.59) * (1 - ease(t, 0.63, 0.96));
    for (const set of warmth) set(glow.toFixed(3));
  }

  draw(progress);
  const clicks = buttons.map((button, i) => {
    const select = () => {
      if (disposed || directing()) return;
      manual = true;
      draw(poses[i]);
    };
    button.addEventListener('click', select);
    button.disabled = false;
    return select;
  });

  return {
    paint(t) {
      if (disposed || !Number.isFinite(t)) return;
      const next = Math.max(0, Math.min(1, t));
      // Only a reader's preview tolerates resize round-off. A seek (even at
      // the same progress) must replace that preview on entering directing.
      if (manual && !directing() && Math.abs(next - progress) <= Number.EPSILON) return;
      if (!manual && next === progress) return;
      manual = false;
      progress = next;
      draw(progress);
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      buttons.forEach((button, i) => {
        button.removeEventListener('click', clicks[i]);
        button.disabled = true;
      });
    },
  };
}
