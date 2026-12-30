// Positions, not elapsed time. Each crossing has a rest on either side.
function ease(t, start, end) {
  const u = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return u * u * (3 - 2 * u);
}

const indices = [0, 1, 2, 3];

export function mountLeafPress(root) {
  const book = root.querySelector('[data-lp-book]');
  const lines = Array.from(root.querySelectorAll('button[data-lp-line]'));
  const copies = Array.from(root.querySelectorAll('[data-lp-copy]'));
  const props = new Set();
  const doc = root.ownerDocument ?? globalThis.document;
  const viewport = doc?.defaultView;
  const directing = () => doc?.documentElement?.classList?.contains('directing');
  let last = null;
  let pin = null;
  let disposed = false;

  // A paused director can take over without causing another scroll/paint.
  // Observe only while there is a manual override to release.
  const takeover = viewport?.MutationObserver && doc.documentElement
    ? new viewport.MutationObserver(() => {
        if (pin && directing()) resume();
      })
    : null;

  function put(name, value) {
    props.add(name);
    book.style.setProperty(name, value);
  }

  function pair(row, together) {
    const arch = Math.sin((row % 1) * Math.PI);
    put('--lp-y', `${row * 100}%`);
    put('--lp-swing', `${-24 * arch}deg`);
    for (const i of indices) {
      const focus = Math.max(0, 1 - Math.abs(row - i));
      put(`--lp-mark-${i}`, String(focus));
      put(`--lp-ink-${i}`, String(focus + (1 - focus) * together));
    }
    const selected = String(Math.round(row));
    for (const line of lines) {
      const active = String(line.getAttribute('data-lp-line') === selected);
      if (line.getAttribute('aria-pressed') !== active) line.setAttribute('aria-pressed', active);
    }
  }

  function clearPin() {
    if (!pin) return;
    pin = null;
    takeover?.disconnect();
  }

  // Only the pair is overridden. Recompute it from the untouched progress,
  // never from the rounded aria-pressed row or a previous manual choice.
  function resume() {
    clearPin();
    const row = ease(last, 0.12, 0.25) + ease(last, 0.38, 0.5) + ease(last, 0.62, 0.75);
    pair(row, 0.85 * ease(last, 0.79, 0.95));
  }

  function paint(t) {
    if (disposed) return;
    const p = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
    if (last === p) {
      if (!pin) return;
      // At either clamped end the viewport can scroll away without a
      // change in progress. A plain font/resize refresh keeps the pin.
      const movedAtEnd = (p === 0 || p === 1) && viewport?.scrollY !== pin.y;
      if (directing() || movedAtEnd) resume();
      return;
    }
    last = p;
    const part = p < 0.31 ? 0 : p < 0.67 ? 1 : 2;
    copies.forEach((copy, i) => {
      const hidden = String(i !== part);
      if (copy.getAttribute('aria-hidden') !== hidden) copy.setAttribute('aria-hidden', hidden);
    });
    put('--lp-gaze', String(-1 + 2 * ease(p, 0.1, 0.49) - ease(p, 0.55, 0.94)));
    put('--lp-close', String(ease(p, 0.03, 0.36) - ease(p, 0.6, 0.97)));
    resume();
  }

  function choose(event) {
    if (disposed) return;
    const row = Number(event.currentTarget.getAttribute('data-lp-line'));
    if (directing() || pin?.row === row) {
      if (pin) resume();
      return;
    }
    if (!pin) {
      pin = { row, y: viewport?.scrollY };
      takeover?.observe(doc.documentElement, { attributes: true, attributeFilter: ['class'] });
    } else {
      pin.row = row;
    }
    pair(row, 0);
  }

  paint(0);
  for (const line of lines) {
    line.disabled = false;
    line.addEventListener('click', choose);
  }
  root.setAttribute('data-lp-live', '');

  function destroy() {
    if (disposed) return;
    disposed = true;
    clearPin();
    root.removeAttribute('data-lp-live');
    for (const line of lines) {
      line.removeEventListener('click', choose);
      line.disabled = true;
      line.setAttribute('aria-pressed', String(line.getAttribute('data-lp-line') === '0'));
    }
    copies.forEach((copy, i) => copy.setAttribute('aria-hidden', String(i !== 0)));
    for (const name of props) book.style.removeProperty(name);
  }

  return { paint, destroy };
}
