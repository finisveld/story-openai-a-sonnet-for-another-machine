// The two drawings share phase, not screen coordinates. Each column is one
// resting place for the spoon, ordered by the reading rather than the SVG z-order.
const stops = [.07, .375, .64, 1];
const wide = [[248, 556, 943, 732], [313, 267, 307, 384], [-54, -16, 54, 61]];
const tall = [[342, 523, 860, 633], [1260, 703, 1250, 887], [-79, -9, 76, 4]];
const clamp = x => Math.min(1, Math.max(0, x));
const smooth = (t, from, to) => {
  const u = clamp((t - from) / (to - from));
  return u * u * (3 - 2 * u);
};
const round = x => Math.round(x * 10000) / 10000;

function spoonPose([xs, ys, angles], weights, arc, stir, dip, size) {
  const mix = values => values.reduce((sum, value, i) => sum + value * weights[i], 0);
  const x = mix(xs) + 11 * size * stir;
  const y = mix(ys) + size * (6 * dip - 54 * arc);
  const angle = mix(angles) + stir * 3;
  return `translate(${round(x)}px, ${round(y)}px) rotate(${round(angle)}deg) scale(${round(size * (1 + .05 * arc))})`;
}

export function mountPorcelainYear(root) {
  const stage = root.querySelector(':scope > .class-stage');
  function nodes(selector, count) {
    const list = Array.from(stage.querySelectorAll(selector));
    if (list.length !== count) throw new Error(`PorcelainYear: ${selector} × ${count}`);
    return list;
  }
  const keys = nodes('[data-py-key]', 4);
  const notes = nodes('[data-py-note]', 4);
  const objects = nodes('[data-py-object]', 4);
  const waves = nodes('.py-wave', 3);
  const leaves = nodes('.py-leaf', 7);
  const [spoon] = nodes('.py-spoon', 1);
  const [shadow] = nodes('.py-cast', 1);
  const [salt, milk, honey] = nodes('.py-scoop', 3);
  const [sparks] = nodes('.py-sparks', 1);
  const [fold] = nodes('.py-fold', 1);
  const [shoot] = nodes('.py-shoot', 1);
  const [panes] = nodes('.py-window', 1);
  const [glint] = nodes('.py-glint', 1);
  let destroyed = false;

  function paint(progress) {
    if (destroyed) return;
    const t = clamp(progress);
    const a = smooth(t, .14, .34);
    const b = smooth(t, .405, .61);
    const c = smooth(t, .67, .885);
    const weights = [1 - a, a - b, b - c, c];
    const current = weights.indexOf(Math.max(...weights));
    // Change the typeset line as a whole: no two sentences ghost through
    // one another if the reader stops halfway through a handoff.
    keys.forEach((key, i) => {
      const selected = i === current;
      const pressed = String(selected);
      if (key.getAttribute('aria-pressed') !== pressed) {
        key.setAttribute('aria-pressed', pressed);
        notes[i].setAttribute('aria-hidden', String(!selected));
      }
      key.style.setProperty('--py-light', String(round(weights[i])));
    });

    // Rise off the table in transit and settle into a short stirring stroke.
    const arc = 4 * (a * (1 - a) + b * (1 - b) + c * (1 - c));
    const stir = Math.sin(6 * Math.PI * t);
    const dip = Math.cos(6 * Math.PI * t) - 1;
    spoon.style.setProperty('--py-wide', spoonPose(wide, weights, arc, stir, dip, 1));
    spoon.style.setProperty('--py-tall', spoonPose(tall, weights, arc, stir, dip, 1.65));
    shadow.style.transform = `translate(${round(11 + 9 * arc)}px, ${round(16 + 14 * arc)}px)`;
    salt.style.opacity = String(round(1 - smooth(t, .215, .31)));
    milk.style.opacity = String(round(smooth(t, .29, .38) * (1 - smooth(t, .46, .56))));
    honey.style.opacity = String(round(smooth(t, .535, .63) * (1 - smooth(t, .735, .86))));
    sparks.style.opacity = String(round(.33 + (.38 + .29 * stir) * weights[0]));
    fold.style.transform = `rotate(${round(9 * a + 68 * smooth(t, .47, .785))}deg)`;

    // A ring is invisible, with zero slope, on both sides of the phase wrap.
    waves.forEach((wave, i) => {
      const phase = (.16 + i / 3 + 2.2 * t + .48 * a) % 1;
      wave.style.transform = `scale(${round(.08 + 1.22 * phase)})`;
      wave.style.opacity = String(round((.3 + .22 * weights[1]) * Math.sin(Math.PI * phase) ** 2));
    });
    const opening = smooth(t, .695, .985);
    shoot.style.transform = `rotate(${round(26 * (1 - opening))}deg) scale(${round(.26 + .74 * opening)})`;
    leaves.forEach((leaf, i) => {
      const spread = smooth(t, .7 + .027 * i, .83 + .027 * i);
      leaf.style.transform = `scale(1, ${round(.38 + .62 * spread)})`;
    });

    // Travel in the skewed window plane, then follow the circular lip.
    // At rest the mullions vanish completely; only the warm reflection stays.
    const pass = smooth(t, .75, 1);
    const catchLight = smooth(t, .9, 1);
    panes.style.transform = `translateX(${round(-178 + 329 * pass)}px)`;
    panes.style.opacity = String(round(smooth(t, .75, .84) * (1 - catchLight)));
    glint.style.transform = `rotate(${round(-8 - 19 * catchLight)}deg)`;
    glint.style.opacity = String(round(catchLight));
  }

  // class-motion owns the scroll hold. Never cache the previous progress:
  // even a paint at the same t must be able to undo a manual choice.
  function select(event) {
    const { pyKey, pyObject } = event.currentTarget.dataset;
    const i = Number(pyKey ?? pyObject);
    paint(stops[i]);
    if (pyObject !== undefined) keys[i].focus({ preventScroll: true });
  }
  const targets = [...keys, ...objects];
  for (const target of targets) target.addEventListener('click', select);
  for (const key of keys) key.disabled = false;
  paint(1);
  stage.setAttribute('data-py-ready', '');

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    for (const target of targets) target.removeEventListener('click', select);
    stage.removeAttribute('data-py-ready');
    keys.forEach((key, i) => {
      key.disabled = true;
      key.removeAttribute('aria-pressed');
      key.style.removeProperty('--py-light');
      notes[i].removeAttribute('aria-hidden');
    });
    spoon.style.removeProperty('--py-wide');
    spoon.style.removeProperty('--py-tall');
    for (const node of [shadow, shoot, fold, panes, glint, ...leaves, ...waves]) node.style.removeProperty('transform');
    for (const node of [sparks, salt, milk, honey, panes, glint, ...waves]) node.style.removeProperty('opacity');
  }
  return { paint, destroy };
}
