// SSR must not depend on render order, time, or a page-global counter.
// Escape the delimiter too, so e.g. '/' and the literal '_2f_' stay distinct.
/** @param {string | number} [instance] */
export function inkPostPrefix(instance = 'main') {
  const key = String(instance).replace(/[^A-Za-z0-9-]/gu, ch => `_${ch.codePointAt(0).toString(16)}_`);
  return `ink-post-${key}`;
}

// Plate coordinates, shared by the printed routes and the travelling paper.
// Each lane is a quadratic: departure, control, arrival. Both letters use
// the same two docks; only the bow of the pen stroke changes on the reply.
const right = [693, 554];
const left = [307, 554];
const lanes = [
  [...right, 500, 664, ...left],
  [...left, 500, 444, ...right],
  [167, 445, 104, 146, 397, 141],
  [833, 445, 896, 146, 603, 141],
];

const fixed = n => String(Math.round(n * 10000) / 10000);
const clamp = n => Math.max(0, Math.min(1, n));

function ease(n, from, to) {
  const u = clamp((n - from) / (to - from));
  return u * u * (3 - 2 * u);
}

function point([ax, ay, bx, by, cx, cy], u) {
  const v = 1 - u;
  const dx = (bx - ax) * v + (cx - bx) * u;
  const dy = (by - ay) * v + (cy - by) * u;
  return {
    x: v * v * ax + 2 * v * u * bx + u * u * cx,
    y: v * v * ay + 2 * v * u * by + u * u * cy,
    angle: Math.atan2(dy, dx) * 180 / Math.PI,
  };
}

export const inkRoutes = lanes.map((lane, i) => {
  const { x, y, angle } = point(lane, i < 2 ? 0.68 : 0.58);
  return {
    d: `M${lane[0]} ${lane[1]} Q${lane.slice(2).join(' ')}`,
    tip: `translate(${fixed(x)} ${fixed(y)}) rotate(${fixed(angle)})`,
  };
});

const cuts = [0, 0.3, 0.6, 1];
// Review stops with the seal still visible, before the next dispatch.
const rests = [0.25, 0.55, 1];

function position(i, t) {
  if (i < 2) return clamp((t - cuts[i]) / (cuts[i + 1] - cuts[i]));
  // Stagger the signatures slightly, leaving time for the closing loop.
  return clamp((t - cuts[2] - (i === 3 ? 0.023 : 0)) / 0.31);
}

function flight(i, p) {
  const side = i >= 2;
  // The first seal changes colour in place at the hand-off. Tuck away only
  // the reply before the two signatures start their climb.
  const open = side ? ease(p, 0, 0.14) : i === 1 ? 1 - ease(p, 0.86, 1) : 1;
  const run = ease(p, 0, side ? 1 : 5 / 6);
  const lift = Math.sin(Math.PI * run);
  const u = side ? 0.09 + 0.74 * run : run;
  const { x, y, angle } = point(lanes[i], u);
  // Unwrap each lane separately. The invitations cross vertical and must
  // not switch orientation there; only the lower arc crosses atan2's seam.
  let slope = angle;
  if (i === 0) slope += angle < 0 ? 180 : -180;
  if (i === 3) slope += 180;
  const tilt = slope * (side ? 0.69 : 0.81 * lift) + 6 * Math.sin(run * 2 * Math.PI);
  const size = (side ? 0.79 + 0.1 * lift : 0.76 + 0.34 * lift) * (0.55 + 0.45 * open);
  // Turn twice: folded back, franked face, folded back. Leave a sliver
  // of paper visible edge-on and never mirror the address.
  const turn = 1 - 2 * (ease(p, 0.10, 0.36) - ease(p, 0.55, 0.81));
  const thickness = Math.max(0.065, Math.abs(turn));
  return {
    transform: `translate(${fixed(x)} ${fixed(y)}) rotate(${fixed(tilt)}) scale(${fixed(size)} ${fixed(size * thickness)})`,
    open,
    face: turn < 0,
    trace: side ? ease(p, 0, 0.94) : run,
    tip: ease(p, 0.66, 0.87),
  };
}

// Own only the print and its three buttons. The host owns scroll, sizing,
// and the lifetime of the sticky scene. No layout reads on the paint path.
export function mountInkPost(root) {
  const view = root.ownerDocument.defaultView;
  const html = root.ownerDocument.documentElement;
  const reduced = view?.matchMedia?.('(prefers-reduced-motion: reduce)');
  // The host can enter or leave recording without remounting this plate.
  const directing = () => html?.classList.contains('directing');
  const animateReview = () => html?.classList.contains('moving') && !reduced?.matches && view?.requestAnimationFrame;
  const stamps = [...root.querySelectorAll('[data-ip-stamp]')];
  const orbit = root.querySelector('[data-ip-orbit]');
  const routes = [...root.querySelectorAll('[data-ip-ink]')].map(ink => ({
    ink,
    trace: ink.querySelector('[data-ip-trace]'),
    tip: ink.querySelector('[data-ip-tip]'),
  }));
  const letters = [...root.querySelectorAll('[data-ip-letter]')].map(paper => ({
    paper,
    address: paper.querySelector('[data-ip-address]'),
  }));
  let live = true;
  let progress = 0;
  let step = -1;
  let lastRing = -1;
  let frame = null;
  let generation = 0;

  function render(t, force = false) {
    const next = t < cuts[1] ? 0 : t < cuts[2] ? 1 : 2;
    const redraw = force || step !== next;
    if (redraw) {
      step = next;
      root.setAttribute('data-ink-step', String(step));
      stamps.forEach((stamp, i) => stamp.setAttribute('aria-pressed', String(i === step)));
    }
    const ring = ease(t, 0.825, 0.982);
    if (force || ring !== lastRing) {
      lastRing = ring;
      root.style.setProperty('--ip-union', fixed(ring));
      orbit.setAttribute('stroke-dashoffset', fixed(1 - ring));
      // Let the reply recede to a blind impression as the outer ring closes.
      routes[1].ink.setAttribute('opacity', fixed(1 - ring * 0.92));
    }
    routes.forEach((route, i) => {
      const p = position(i, t);
      // Clamped p is identical just before and at departure. Stage ownership
      // must still change, including on a jump back from the closing ring.
      if (!redraw && p === route.last) return;
      route.last = p;
      const { trace, tip } = route;
      const { paper, address } = letters[i];
      const pose = flight(i, p);
      trace.setAttribute('stroke-dashoffset', fixed(1 - pose.trace));
      tip.setAttribute('opacity', fixed(pose.tip));
      const opacity = Math.min(i, 2) === step ? fixed(pose.open) : '0';
      paper.setAttribute('visibility', opacity === '0' ? 'hidden' : 'visible');
      paper.setAttribute('opacity', opacity);
      paper.setAttribute('transform', pose.transform);
      address.setAttribute('opacity', pose.face ? '1' : '0');
    });
  }

  function stop() {
    generation++;
    if (frame !== null) view.cancelAnimationFrame(frame);
    frame = null;
  }

  function review(i) {
    if (!live || directing()) return;
    stop();
    if (!animateReview()) {
      render(rests[i]);
      return;
    }
    const duration = i === 2 ? 3500 : 2600;
    const replay = generation;
    let start;
    function tick(now) {
      // Even a callback already dequeued must not overwrite a later seek.
      if (!live || replay !== generation) return;
      if (directing() || !animateReview()) {
        frame = null;
        render(directing() ? progress : rests[i]);
        return;
      }
      start ??= now;
      const portion = clamp((now - start) / duration);
      render(cuts[i] + portion * (rests[i] - cuts[i]));
      frame = portion < 1 ? view.requestAnimationFrame(tick) : null;
    }
    render(cuts[i]);
    frame = view.requestAnimationFrame(tick);
  }

  const handlers = stamps.map((stamp, i) => {
    const click = () => review(i);
    stamp.disabled = false;
    stamp.addEventListener('click', click);
    return click;
  });
  render(progress);

  return {
    paint(t) {
      if (!live || !Number.isFinite(t)) return;
      // Snap round-off at cuts, not against the previous sample: reaching a
      // boundary from either direction must select the same leaf.
      const next = cuts.find(cut => Math.abs(t - cut) <= Number.EPSILON) ?? clamp(t);
      // Repeated layout samples preserve the reader's choice. A director's
      // seek is authoritative, even if it repeats the last scroll sample.
      const recording = directing();
      if (!recording && next === progress) return;
      stop();
      progress = next;
      render(progress, recording);
    },
    destroy() {
      if (!live) return;
      live = false;
      stop();
      stamps.forEach((stamp, i) => {
        stamp.removeEventListener('click', handlers[i]);
        stamp.removeAttribute('aria-pressed');
        stamp.disabled = true;
      });
      root.removeAttribute('data-ink-step');
      root.style.removeProperty('--ip-union');
      orbit.removeAttribute('stroke-dashoffset');
      routes.forEach(({ ink, trace, tip }, i) => {
        ink.removeAttribute('opacity');
        trace.removeAttribute('stroke-dashoffset');
        tip.removeAttribute('opacity');
        letters[i].paper.removeAttribute('transform');
        letters[i].paper.removeAttribute('opacity');
        letters[i].paper.removeAttribute('visibility');
        letters[i].address.removeAttribute('opacity');
      });
    },
  };
}
