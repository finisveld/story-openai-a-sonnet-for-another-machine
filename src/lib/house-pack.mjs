// Coordinates are relative to the centre of the two trims, 1200 x 640 and
// 600 x 1000. CSS chooses the trim; seeking never needs a layout read.
export const houseCounts = [26, 13, 13];
export const houseStill = 0.34;

// No render-order counter. Escape the escape character too, so two distinct
// instance names cannot collapse to the same SVG fragment after sanitising.
export function housePrefix(instance = 'main') {
  const name = String(instance).replace(/[^A-Za-z0-9-]/gu, c => `_${c.codePointAt(0).toString(16)}_`);
  return `hp-${name}-`;
}

const pi = Math.PI;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = t => Math.max(0, Math.min(1, t));

function ease(t, start, end) {
  const u = clamp((t - start) / (end - start));
  return u * u * (3 - 2 * u);
}

function turnsAt(t) {
  // One travelling leaf at a time: return it before lifting the next.
  return [
    ease(t, 0.231, 0.318) * (1 - ease(t, 0.36, 0.419)),
    ease(t, 0.419, 0.478) * (1 - ease(t, 0.522, 0.581)),
    ease(t, 0.581, 0.64) * (1 - ease(t, 0.682, 0.769)),
  ];
}

// A pose describes a 100 x 148 block with its centre at the origin.
function pose(x, y, angle, scale, width = scale) {
  return { x, y, angle, scale, width };
}

function between(a, b, u) {
  return pose(mix(a.x, b.x, u), mix(a.y, b.y, u), mix(a.angle, b.angle, u), mix(a.scale, b.scale, u));
}

const trims = {
  wide: { scale: 1, x: 322, y: 0, pitch: 210, pile: 3.2, hero: pose(-336, -62, -6, 2.7) },
  tall: { scale: 0.93, x: 52, y: 196, pitch: 189, pile: 3.72, hero: pose(-148, -292, -6, 2.14) },
};

// The fore-edge has real thickness. Even a seek to the exact half turn
// leaves 14 print units (nearly 7 CSS pixels on the 320px trim).
function turnWidth(size, lift) {
  return Math.hypot(size * Math.cos(pi * lift), 0.14 * Math.sin(pi * lift));
}

function liftTall(base, hero, lift) {
  // Draw in the shoulders first; ascend between the numbers (x < -200)
  // and the exposed stitches (x >= -87). Expand only above the top fan.
  const align = ease(lift, 0, 0.2);
  const rise = ease(lift, 0.17, 0.78);
  const land = ease(lift, 0.73, 1);
  const width = mix(mix(base.width, 0.68, align), hero.width, land);
  return pose(
    mix(base.x, hero.x, align),
    mix(mix(base.y, -208, rise), hero.y, land),
    mix(base.angle, 0, align) + hero.angle * land,
    mix(mix(base.scale, 1.06, rise), hero.scale, land),
    turnWidth(width, lift),
  );
}

function locate(trim, leaf, open, lift) {
  const { group, depth, fan, theta } = leaf;
  const { scale, x, y, pitch, pile, hero } = trim;
  const stacked = pose(38 * depth, 46 * depth, -8, pile);
  const folded = (1 - fan) * depth;
  const dealt = pose(
    x + scale * (678 * Math.sin(theta) + 18 * folded),
    y + (group - 1) * pitch + scale * (678 * (1 - Math.cos(theta)) - 16 * fan + 22 * folded),
    theta * 180 / pi - 6 * (1 - fan), scale,
  );
  const base = between(stacked, dealt, open);
  // The groups take different paths but retain their print order throughout.
  const arc = Math.sin(pi * open);
  base.x -= (2 - group) * 34 * arc;
  base.angle += (group - 1) * 9 * arc;
  if (lift === 0) return base;
  if (trim === trims.tall) return liftTall(base, hero, lift);

  const p = between(base, hero, lift);
  const over = Math.sin(pi * lift);
  const size = p.scale * (1 + 0.09 * over);
  return pose(p.x - 38 * over, p.y - 18 * over, p.angle - 14 * over,
    size, turnWidth(size, lift));
}

function seal(trim, open) {
  // The 87-unit engraving needs a little more air on the narrow trim.
  const { pile, hero } = trim;
  const size = trim === trims.tall ? mix(3.26, 1.63, open) : mix(pile, hero.scale, open);
  return pose(hero.x * open, hero.y * open, 0, size);
}

// Shared by the static engraving, the scroll track and the optional click turn.
// The last physical leaf of each fan turns edge-on; there is no 53rd card.
export function houseFrame(progress, turns = turnsAt(progress)) {
  const distance = Math.min(progress, 1 - progress);
  // Hold both sides of the spread at the identical stop, including 1 - 0.802.
  const edge = distance >= 0.198 - Number.EPSILON ? 0.198 : distance;
  const open = ease(edge, 0.018, 0.176);
  const cards = [];
  const groups = houseCounts.map((count, group) => {
    const lift = turns[group];
    for (let i = 0; i < count; i++) {
      const end = i === count - 1;
      const u = i / (count - 1);
      const fan = ease(edge, 0.068 + 0.042 * u, 0.168 + 0.03 * u);
      // A slightly longer stitch between rows of thirteen in the double fan.
      const slot = count === 26 ? (i + (i >= 13 ? 1 : 0)) / 26 : u;
      const theta = (1 - 2 * slot) * 16.1 * pi / 180 * fan;
      const leaf = { group, depth: 0.5 - cards.length / 51, fan, theta };
      cards.push({
        group, end, face: end && lift >= 0.5,
        wide: locate(trims.wide, leaf, open, end ? lift : 0),
        tall: locate(trims.tall, leaf, open, end ? lift : 0),
      });
    }
    return { count, selected: lift >= 0.5, caption: ease(lift, 0.87, 1) };
  });
  return {
    cards, groups,
    seal: { wide: seal(trims.wide, open), tall: seal(trims.tall, open) },
    ink: ease(edge, 0.17, 0.198),
    ready: edge >= 0.198,
  };
}

function transform({ x, y, angle, width, scale }) {
  return `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${angle.toFixed(2)}deg) scale(${width.toFixed(4)},${scale.toFixed(4)})`;
}

export function poseStyle(item) {
  return `--hp-wide:${transform(item.wide)};--hp-tall:${transform(item.tall)}`;
}

// The reader owns the scroll clock. A short, local clock is only used for
// turning by hand, and a new scroll position always takes priority over it.
export function mountHousePack(root) {
  const all = selector => Array.from(root.querySelectorAll(selector));
  const cards = all('[data-hp-card]');
  const buttons = all('[data-hp-pick]');
  const captions = all('[data-hp-caption]');
  const seal = root.querySelector('[data-hp-seal]');
  const view = root.ownerDocument?.defaultView;
  const mode = name => root.ownerDocument?.documentElement?.classList?.contains(name) ?? false;
  let directed = mode('directing');
  let manual = false;
  let progress = houseStill;
  let turns = turnsAt(progress);
  let pending = null;
  let destroyed = false;

  function write(node, name, value) {
    const text = String(value);
    if (node.getAttribute(name) !== text) node.setAttribute(name, text);
  }

  function draw(next, live = true) {
    turns = next;
    const frame = houseFrame(progress, turns);
    write(seal, 'style', poseStyle(frame.seal));
    frame.cards.forEach((card, i) => {
      write(cards[i], 'style', poseStyle(card));
      if (card.end) write(cards[i], 'data-hp-side', card.face ? 'face' : 'back');
    });
    frame.groups.forEach(({ selected, caption }, i) => {
      write(captions[i], 'style', `opacity:${caption.toFixed(3)}`);
      write(buttons[i], 'aria-pressed', selected);
      const disabled = !live || directed || !frame.ready;
      if (buttons[i].disabled !== disabled) buttons[i].disabled = disabled;
    });
    root.style.setProperty('--hp-ink', frame.ink.toFixed(3));
  }

  function cancel() {
    if (pending !== null) view.cancelAnimationFrame(pending);
    pending = null;
  }

  function paint(t) {
    if (destroyed || !Number.isFinite(t)) return;
    const next = clamp(t);
    const recording = mode('directing');
    // A resize can repeat the reader's position with a rounding error. A
    // director seek, even to that very position, always replaces a hand turn.
    if (!recording && !directed && (next === progress ||
        (manual && Math.abs(next - progress) <= 4 * Number.EPSILON))) return;
    cancel();
    directed = recording;
    manual = false;
    progress = next;
    draw(turnsAt(next));
  }

  function pick(index) {
    if (destroyed || buttons[index].disabled || mode('directing')) return;
    cancel();
    manual = true;
    const from = turns;
    const to = houseCounts.map((_, i) => Number(i === index));
    if (!mode('moving') || !view?.requestAnimationFrame || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
        from.every((value, i) => value === to[i])) {
      draw(to);
      return;
    }
    const returning = from.some((value, i) => i !== index && value > 0);
    let start;
    function tick(now) {
      if (destroyed || pending === null) return;
      pending = null;
      if (mode('directing')) return paint(progress);
      if (!mode('moving')) return draw(to);
      start ??= now;
      const phase = (now - start) / (returning ? 620 : 400);
      draw(from.map((value, i) => i === index
        ? mix(value, 1, ease(phase, returning ? 0.45 : 0, 1))
        : value * (1 - ease(phase, 0, 0.45))));
      if (phase < 1) pending = view.requestAnimationFrame(tick);
    }
    pending = view.requestAnimationFrame(tick);
  }

  const listeners = buttons.map((button, i) => {
    const handler = () => pick(i);
    button.addEventListener('click', handler);
    return handler;
  });
  root.setAttribute('data-hp-live', '');
  draw(turns);

  return {
    paint,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancel();
      buttons.forEach((button, i) => button.removeEventListener('click', listeners[i]));
      progress = houseStill;
      draw(turnsAt(progress), false);
      root.style.removeProperty('--hp-ink');
      root.removeAttribute('data-hp-live');
    },
  };
}
