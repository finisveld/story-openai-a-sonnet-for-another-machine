// The caller owns the artwork and the reveal operation. Only unrevealed
// elements need tracking, regardless of which version of the reader is open.
export function watchArt(roots, reveal) {
  const pending = new Set(roots);
  if (!pending.size) return () => {};

  const doc = pending.values().next().value.ownerDocument;
  const view = doc?.defaultView ?? globalThis;
  const Observer = view.IntersectionObserver ?? globalThis.IntersectionObserver;
  const recording = doc?.documentElement?.classList?.contains('recording');
  if (recording || typeof Observer !== 'function' || !(view.innerHeight > 0)) {
    for (const root of pending) reveal(root);
    return () => {};
  }

  const capture = { capture: true };
  let observer, margin, lastY, distance;

  function dispose() {
    if (!observer) return;
    observer.disconnect();
    observer = undefined;
    for (const root of pending) root.removeEventListener('focusin', focus, capture);
    pending.clear();
    view.removeEventListener('scroll', scroll);
    view.removeEventListener('resize', resize);
    view.removeEventListener('beforeprint', revealAll);
  }

  function activate(root) {
    // Retire first: reveal may itself move focus or trigger reader teardown.
    if (!pending.delete(root)) return;
    observer.unobserve(root);
    root.removeEventListener('focusin', focus, capture);
    if (!pending.size) dispose();
    reveal(root);
  }

  function focus(event) {
    activate(event.currentTarget);
  }

  function revealAll() {
    for (const root of pending) activate(root);
  }

  function check(root) {
    if (!pending.has(root)) return; // A queued record can outlive unobserve().
    const { top, height, bottom = top + height } = root.getBoundingClientRect();
    if (bottom > top && bottom >= -margin && top <= view.innerHeight + margin) activate(root);
  }

  function sweep() {
    lastY = view.scrollY;
    distance = 0;
    for (const root of pending) check(root);
  }

  function scroll() {
    // Count reversals too, but leave ordinary small scrolls to IO.
    const y = view.scrollY;
    distance += Math.abs(y - lastY);
    lastY = y;
    if (distance >= view.innerHeight) sweep();
  }

  function resize() {
    if (!pending.size) return;
    // Percentage root margins use viewport width even on the vertical axis.
    const next = Math.ceil(2 * view.innerHeight);
    if (!(next > 0)) return revealAll();
    if (next !== margin) {
      margin = next;
      observer?.disconnect();
      const current = new Observer(entries => {
        if (observer !== current) return;
        for (const root of new Set(entries.map(entry => entry.target))) check(root);
      }, { rootMargin: `${margin}px 0px` });
      observer = current;
      for (const root of pending) current.observe(root);
    }
    sweep(); // Initial deep link or reflow, including width-only changes.
  }

  for (const root of pending) root.addEventListener('focusin', focus, capture);
  view.addEventListener('scroll', scroll, { passive: true });
  view.addEventListener('resize', resize);
  view.addEventListener('beforeprint', revealAll);
  resize();
  return dispose;
}
