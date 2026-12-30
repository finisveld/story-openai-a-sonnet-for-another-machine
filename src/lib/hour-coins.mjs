// Reversible typesetting study for an interactive publication.
const MIDLINE = 370;
const FLIGHT = 5;
// Every flight crosses between ticks 1.5 and 3.5, so even row wraps stay in order.
const STAGGER = 2;

function slot(originX, index) {
  return {
    x: originX + (index % 6) * 46,
    y: 50 + Math.floor(index / 6) * 42,
    angle: 0,
    scale: 1,
  };
}

function fly(from, to, t) {
  // Ease along a quadratic Bezier with a horizontally centered control point.
  const u = t * t * (3 - 2 * t);
  const v = 1 - u;
  // The control point's weight is at most 1/2, so y >= 50 - 52/2 = 24.
  const controlY = Math.min(from.y, to.y) - 52;
  const arch = 4 * u * v;
  return {
    x: from.x + (to.x - from.x) * u,
    y: v * v * from.y + 2 * u * v * controlY + u * u * to.y,
    angle: 0.35 * arch, // Radians.
    scale: 1 + 0.1 * arch,
  };
}

export function hourCoins(total, cost) {
  if (!Number.isInteger(total) || total < 1 || total > 36) {
    throw new RangeError('total must be an integer from 1 to 36');
  }
  if (!Number.isInteger(cost) || cost < 0 || cost > total) {
    throw new RangeError('cost must be an integer from 0 to total');
  }

  const duration = FLIGHT + Math.max(0, cost - 1) * STAGGER;
  const tracks = Array.from({ length: total }, (_, index) => {
    // Keep coin identities stable; fill the right grid in payment order.
    const rank = total - 1 - index;
    return {
      from: slot(40, index),
      to: rank < cost ? slot(470, rank) : null,
      delay: rank * STAGGER,
    };
  });

  return function sample(progress) {
    const time = (Math.max(0, Math.min(1, progress)) || 0) * duration;
    const coins = tracks.map(({ from, to, delay }) => {
      const elapsed = time - delay;
      if (!to || elapsed <= 0) return { ...from };
      if (elapsed >= FLIGHT) return { ...to };
      return fly(from, to, elapsed / FLIGHT);
    });
    const spent = coins.filter(({ x }) => x >= MIDLINE).length;
    return { coins, left: total - spent, spent };
  };
}

// Keep remounts local to the same trip, including during Astro page transitions.
const coinDisposers = new WeakMap();

export function mountCoins(root) {
  coinDisposers.get(root)?.();
  const stage = root?.querySelector(':scope > figure.class-stage.time-account');
  const svg = stage?.querySelector(':scope > svg');
  const faces = Array.from(svg?.querySelectorAll('use[href="#coin-face"]') ?? [])
    .filter(face => !face.closest('defs'));
  const numbers = Array.from(stage?.querySelectorAll(':scope > div > span > b') ?? []);
  // Leave incomplete server-rendered illustrations untouched.
  if (faces.length !== 36 || numbers.length !== 2) return { paint() {}, destroy() {} };

  const sample = hourCoins(36, 12);
  const attributes = ['x', 'y', 'transform', 'data-hour-spent'];
  const originals = faces.map(face => attributes.map(name => face.getAttribute(name)));
  const transforms = [];
  const doc = root.ownerDocument;
  const html = doc.documentElement;
  let destroyed = false;
  let hostProgress = 0;
  let preview = null;

  // The local face is centered on its origin. SVG use offsets add to the transform.
  for (const face of faces) {
    face.removeAttribute('x');
    face.removeAttribute('y');
  }

  // Keep the same number and caption boxes in every mode to avoid scroll reflow.
  const controls = numbers.map((number, endpoint) => {
    const button = doc.createElement('button');
    const label = doc.createElement('span');
    button.type = 'button';
    button.className = 'hour-jump';
    number.replaceWith(button);
    button.append(number, label);
    const jump = () => {
      // A preview is not a scroll event. Recheck the live mode even if the
      // document's class mutation has not yet reached the observer.
      preview = endpoint;
      paint(hostProgress);
    };
    button.addEventListener('click', jump);
    return { number, original: number.textContent, button, label, jump };
  });

  // Language and playback can change without a new scroll frame.
  const Observer = doc.defaultView?.MutationObserver;
  const observer = Observer && new Observer(() => paint(hostProgress));
  observer?.observe(html, { attributes: true, attributeFilter: ['class', 'lang'] });

  function paint(t) {
    if (destroyed) return;
    const next = Math.max(0, Math.min(1, t)) || 0;
    const playback = html.classList.contains('directing') || html.classList.contains('recording');
    if (playback || next !== hostProgress) preview = null;
    hostProgress = next;

    const labels = /^en(?:-|$)/i.test(html.lang) ? ['Start', 'End'] : ['回看初始', '回看结束'];
    controls.forEach(({ button, label }, i) => {
      if (button.disabled !== playback) button.disabled = playback;
      if (label.textContent !== labels[i]) label.textContent = labels[i];
    });

    const { coins, left, spent } = sample(preview ?? hostProgress);
    coins.forEach(({ x, y, angle, scale }, i) => {
      const degrees = angle * 180 / Math.PI;
      const transform = `translate(${x} ${y}) rotate(${degrees}) scale(${scale})`;
      if (transforms[i] === transform) return;
      transforms[i] = transform;
      faces[i].setAttribute('transform', transform);
      faces[i].toggleAttribute('data-hour-spent', x >= MIDLINE);
    });
    [left, spent].forEach((value, i) => {
      const text = String(value);
      if (numbers[i].textContent !== text) numbers[i].textContent = text;
    });
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    coinDisposers.delete(root);
    observer?.disconnect();
    for (const { number, original, button, jump } of controls) {
      button.removeEventListener('click', jump);
      button.replaceWith(number);
      number.textContent = original;
    }
    faces.forEach((face, i) => {
      attributes.forEach((name, j) => {
        const value = originals[i][j];
        if (value === null) face.removeAttribute(name);
        else face.setAttribute(name, value);
      });
    });
  }

  coinDisposers.set(root, destroy);
  paint(0);
  return { paint, destroy };
}
