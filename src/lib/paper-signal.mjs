// Centres on the two leaves of the book (1000-unit plate), penumbra radii,
// inclination in degrees and the amount of light admitted by the canopy.
const light = [
  [310, 852, 94, 35, -10, 0.83],
  [269, 816, 58, 25, -19, 0.67],
  [324, 797, 82, 19,   7, 0.78],
  [385, 821, 64, 32,  16, 0.94],
  [352, 871, 98, 21,  -6, 0.71],
  [292, 897, 52, 30,   5, 0.87],
  [406, 886, 73, 29, -15, 0.70],
  [435, 843, 39, 22,  22, 0.89],
  [394, 802, 71, 18,  10, 0.62],
  [483, 826, 99, 38,   4, 0.96],
  [561, 869, 80, 34, -18, 0.74],
  [531, 907, 49, 19,   8, 0.81],
  [620, 894, 87, 23,   3, 0.92],
  [684, 853, 59, 30,  12, 0.73],
  [625, 822, 91, 19,  -4, 0.84],
  [556, 806, 52, 24, -10, 0.69],
  [649, 795, 68, 20,  10, 0.93],
  [701, 822, 61, 27,  17, 0.78],
  [600, 857, 107, 39, -8, 0.88],
];

const count = light.length;
const clamp = t => Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 0;
const round = n => Math.round(n * 10000) / 10000;
const atStud = i => i === 0 ? 0 : i === count - 1 ? 1 : (i + 0.5) / count;

// Also used by the static plate in Astro. The clock changes on whole seconds;
// the light travels continuously between the stills *inside* those seconds.
export function paperSignalFrame(t) {
  const p = clamp(t);
  const seconds = p * count;
  const index = Math.min(count - 1, Math.floor(seconds + count * Number.EPSILON));
  const a = Math.min(count - 2, Math.max(0, Math.floor(seconds - 0.5)));
  const u = (p - atStud(a)) / (atStud(a + 1) - atStud(a));
  const mix = u * u * (3 - 2 * u);
  const [x, y, rx, ry, angle, power] = light[a].map((v, i) => v + (light[a + 1][i] - v) * mix);
  const sx = round(405 + p * 197);
  const sy = round(254 - 55 * Math.sin(p * Math.PI));

  // The ray is drawn along (0,0) -> (0,600). Shear, rather than rotate,
  // so its two ends always land on the sun and the horizontal page.
  const attrs = {
    sun: { transform: `translate(${sx} ${sy})` },
    amber: { opacity: round(0.27 - 0.22 * Math.sin(p * Math.PI)) },
    ray: {
      transform: `matrix(${round(rx / 90)} 0 ${round((x - sx) / 600)} ${round((y - sy) / 600)} ${sx} ${sy})`,
      opacity: round(power),
    },
    pool: { transform: `translate(${round(x)} ${round(y)}) rotate(${round(angle)}) scale(${round(rx / 100)} ${round(ry / 100)})`, opacity: round(power) },
    flecks: { transform: `translate(${round((x - 480) * 0.22)} ${round((y - 850) * 0.16)})` },
    dust: { transform: `translate(${round(31 * Math.sin(2 * Math.PI * p))} ${round(-88 * p)})` },
    thread: { 'stroke-dashoffset': round(count - 1 - (a + mix)) },
  };
  return { index, chapter: index < 6 ? 0 : index < 13 ? 1 : 2, attrs };
}

export function mountPaperSignal(root) {
  const buttons = Array.from(root.querySelectorAll('[data-ps-stud]'));
  const entries = Array.from(root.querySelectorAll('[data-ps-entry]'));
  const number = root.querySelector('[data-ps-second]');
  const parts = Object.entries(paperSignalFrame(0).attrs).map(([name]) =>
    [name, root.querySelector(`[data-ps-part="${name}"]`)]);
  const doc = root.ownerDocument;
  const view = doc?.defaultView;
  const directed = () => doc?.documentElement.classList.contains('directing') ||
    doc?.documentElement.classList.contains('recording');
  let last = 0;
  let displayed;
  let current = -1;
  let destroyed = false;

  function show(t) {
    // Many consecutive touch samples can resolve to the very same still.
    if (displayed === t) return;
    displayed = t;
    const { index, chapter, attrs } = paperSignalFrame(t);
    for (const [name, node] of parts) {
      for (const [key, value] of Object.entries(attrs[name])) node.setAttribute(key, String(value));
    }
    if (current === index) return;
    current = index;
    number.textContent = String(index + 1).padStart(2, '0');
    entries.forEach((node, i) => node.setAttribute('aria-hidden', String(i !== chapter)));
    buttons.forEach((node, i) => {
      node.setAttribute('aria-pressed', String(i === index));
      node.tabIndex = i === index ? 0 : -1;
    });
  }

  // Only a real stud can arm a swipe. While a finger is down, follow it
  // beyond the strip, including a second finger landing elsewhere to pinch.
  let touch = null;
  let suppressClick = false;
  const tracking = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'];
  const passive = { capture: true, passive: true };
  const mode = view?.MutationObserver ? new view.MutationObserver(takeOver) : null;

  function finish(cancelled) {
    if (!touch) return;
    const { node, id, pitch } = touch;
    touch = null;
    suppressClick = cancelled || pitch > 0;
    mode?.disconnect();
    for (const type of tracking) doc.removeEventListener(type, track, passive);
    view?.removeEventListener('blur', cancel);
    if (suppressClick && node.hasPointerCapture?.(id)) node.releasePointerCapture(id);
  }

  function cancel() {
    finish(true);
  }

  function takeOver() {
    // A director can start while the finger is stationary, before another
    // scroll sample. Do not let a late pointerup re-select the original pin.
    if (!touch || !directed()) return;
    cancel();
    show(last);
  }

  function start(event) {
    if (event.isPrimary === false || event.button !== 0) return;
    suppressClick = directed();
    if (suppressClick || event.pointerType !== 'touch' || touch) return;
    const node = event.currentTarget;
    touch = {
      node, id: event.pointerId, index: buttons.indexOf(node),
      x: event.clientX, y: event.clientY, pitch: 0,
    };
    for (const type of tracking) doc.addEventListener(type, track, passive);
    view?.addEventListener('blur', cancel);
    mode?.observe(doc.documentElement, { attributes: true, attributeFilter: ['class'] });
  }

  function track(event) {
    if (!touch) return;
    if (event.type === 'pointerdown') {
      if (event.pointerType === 'touch' && event.pointerId !== touch.id) cancel();
      return;
    }
    if (event.pointerId !== touch.id) return;
    if (directed()) return takeOver();
    if (event.type !== 'pointermove') {
      // Chromium can omit the click on a second touch immediately after
      // scrubbing. Commit a stationary release too. show() is idempotent
      // if the normal synthetic click follows at the same stud.
      if (event.type === 'pointerup' && !touch.pitch &&
          Math.max(Math.abs(event.clientX-touch.x), Math.abs(event.clientY-touch.y)) < 10) {
        show(atStud(touch.index));
      }
      finish(event.type !== 'pointerup');
      return;
    }

    const dx = event.clientX - touch.x;
    if (!touch.pitch) {
      const dy = Math.abs(event.clientY - touch.y);
      if (Math.max(Math.abs(dx), dy) < 10) return;
      // Commit once. A vertical or ambiguous start cannot turn into a scrub.
      if (Math.abs(dx) < 1.5 * dy) return cancel();

      // The arc doubles back in x at both ends. Walk by signed *chords*
      // from the down stud, measuring just one pair before the first write.
      const { node, index, id } = touch;
      const a = node.getBoundingClientRect();
      const b = buttons[index === count - 1 ? index - 1 : index + 1].getBoundingClientRect();
      touch.pitch = Math.max(24, Math.hypot(b.left - a.left, b.top - a.top));
      try {
        node.setPointerCapture?.(id);
      } catch {
        // A UA may already have released the pointer. Document tracking
        // also covers an uncaptured release outside the strip.
      }
    }
    const steps = Math.sign(dx) * Math.round(Math.abs(dx) / touch.pitch);
    show(atStud(Math.max(0, Math.min(count - 1, touch.index + steps))));
  }

  function select(event) {
    // Captured touch can synthesize a click on the *starting* button, even
    // after release elsewhere. Consume only that sequence: a new primary
    // down resets the guard, and keyboard / AT activation has no pointer.
    const fromPointer = event.pointerType || event.detail > 0 || event.sourceCapabilities?.firesTouchEvents;
    if (fromPointer && (suppressClick || directed())) {
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    show(atStud(buttons.indexOf(event.currentTarget)));
  }

  function navigate(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const i = buttons.indexOf(event.currentTarget);
    let next;
    switch (event.key) {
      case 'ArrowRight': case 'ArrowDown': next = (i + 1) % count; break;
      case 'ArrowLeft': case 'ArrowUp': next = (i + count - 1) % count; break;
      case 'Home': next = 0; break;
      case 'End': next = count - 1; break;
      default: return;
    }
    event.preventDefault();
    show(atStud(next));
    buttons[next].focus({ preventScroll: true });
  }

  show(0);
  for (const node of buttons) {
    node.disabled = false;
    node.addEventListener('pointerdown', start);
    node.addEventListener('click', select);
    node.addEventListener('keydown', navigate);
  }
  root.setAttribute('data-ps-ready', '');

  return {
    paint(t) {
      const p = clamp(t);
      // A resize/font/intersection repaint at the same scroll position must
      // not undo a selection. Only the host changes this cursor, not a click.
      if (destroyed || (p === last && !directed())) return;
      cancel();
      last = p;
      show(p);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancel();
      root.removeAttribute('data-ps-ready');
      for (const node of buttons) {
        node.removeEventListener('pointerdown', start);
        node.removeEventListener('click', select);
        node.removeEventListener('keydown', navigate);
        node.disabled = true;
      }
      show(0);
    },
  };
}
