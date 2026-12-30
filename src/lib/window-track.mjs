// Reversible typesetting study for an interactive publication.
export function windowsAt(count, t) {
  if (!Number.isInteger(count) || count < 2 || count > 12) {
    throw new RangeError('count must be an integer from 2 to 12');
  }
  if (!Number.isFinite(t) || t < 0 || t > 1) {
    throw new RangeError('t must be a finite number from 0 to 1');
  }

  // Hold for 30% at each end of a step. Smoothstep starts and stops at rest.
  const step = t * (count - 1);
  const from = Math.floor(step);
  const u = Math.max(0, Math.min(1, (step - from - 0.3) / 0.4));
  const position = from + u * u * (3 - 2 * u);

  const windows = Array.from({ length: count }, (_, index) => {
    const offset = index - position;
    // The two windows straddling the center share the emphasis.
    const weight = Math.max(0, 1 - Math.abs(offset));
    return {
      x: 500 + 300 * offset,
      y: 240,
      scale: 0.67 + 0.33 * weight,
      glow: 0.12 + 0.88 * weight,
    };
  });

  // At an exact midpoint the incoming window takes focus.
  return { focus: Math.round(position), windows };
}

// The host owns the scroll timeline. Only a local selection needs its own clock.
export function mountWindows(root) {
  const stage = root.querySelector('figure.class-stage');
  const rail = root.querySelector('[data-window-rail]');
  const title = root.querySelector('[data-window-title]');
  const scenes = Array.from(root.querySelectorAll('[data-window-scene]'));
  const keys = Array.from(root.querySelectorAll('[data-window-label]'));
  const labels = keys.map(key => key.getAttribute('data-window-label'));
  if (!stage || !rail || !title || scenes.length !== 5 || keys.length !== 5 ||
      labels.some(label => !label?.trim())) {
    throw new TypeError('Expected a TimeWindows stage with five scenes and labels');
  }
  if (root.hasAttribute('data-windows-ready')) {
    throw new Error('Destroy the previous TimeWindows mount before remounting');
  }

  const view = root.ownerDocument?.defaultView;
  const initialTitle = title.textContent;
  const last = scenes.length - 1;
  let disposed = false;
  let hostTime = 0;
  let shownTime;
  let firstX;
  let current = -1;
  let animation = null;
  let seek = null;

  function draw(t) {
    if (shownTime === t) return;
    shownTime = t;
    const { focus, windows } = windowsAt(scenes.length, t);
    // Even while the host is advancing, a hold needs no style writes.
    if (firstX === windows[0].x) return;
    firstX = windows[0].x;
    windows.forEach(({ x, scale, glow }, i) => {
      const style = scenes[i].style;
      // CSS maps one 300-unit interval to the available page width.
      style.setProperty('--tw-offset', String((x - 500) / 300));
      style.setProperty('--tw-scale', String(scale));
      style.setProperty('--tw-glow', String(glow));
    });
    if (focus !== current) {
      if (current >= 0) keys[current].removeAttribute('aria-current');
      current = focus;
      keys[current].setAttribute('aria-current', 'true');
      title.textContent = labels[current];
    }
  }

  function interrupt() {
    if (animation) view.cancelAnimationFrame(animation.id);
    animation = null;
    seek = null;
  }

  function paint(t) {
    if (disposed || !Number.isFinite(t)) return;
    const next = Math.max(0, Math.min(1, t));
    // Don't let a paused host repeatedly overwrite a manual selection.
    if (next === hostTime) return;
    hostTime = next;
    // A document seek can echo back rounded to a physical scroll position.
    if (seek && Math.abs(next - seek.target) <= seek.tolerance) {
      seek = null;
      return;
    }
    interrupt();
    draw(next);
  }

  function syncScroll(target) {
    if (!view?.scrollTo || !root.closest('.moving') ||
        view.getComputedStyle(stage).position !== 'sticky') return;
    const rect = root.getBoundingClientRect();
    const span = rect.height - stage.getBoundingClientRect().height;
    if (!(span > 1)) return;
    seek = { target, tolerance: 1 / span };
    // Seek once inside the pinned stretch. Never drive page scroll from RAF.
    view.scrollTo({ top: view.scrollY + rect.top + target * span, behavior: 'instant' });
  }

  function select(index) {
    if (disposed) return;
    const target = index / last;
    const direction = Math.sign(target - shownTime);
    // Trim only the stationary ends of the selected journey, not its handoffs.
    const hold = 0.3 / last;
    const atRest = Math.abs(shownTime - current / last) <= hold;
    // Clicking a parked window must not silently relocate the page within a hold.
    if (!animation && atRest && index === current) return;
    interrupt();
    const start = atRest ? current / last + direction * hold : shownTime;
    const end = target - direction * hold;
    if ((atRest && index === current) || !view?.requestAnimationFrame ||
        !view.cancelAnimationFrame || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      draw(target);
    } else {
      const duration = 320 + 180 * Math.abs(end - start) * last;
      const job = { id: 0, began: null };
      animation = job;
      function tick(now) {
        if (animation !== job) return;
        job.began ??= now;
        const fraction = Math.min(1, (now - job.began) / duration);
        if (fraction === 1) {
          animation = null;
          draw(target);
        } else {
          draw(start + (end - start) * fraction);
          job.id = view.requestAnimationFrame(tick);
        }
      }
      job.id = view.requestAnimationFrame(tick);
    }
    syncScroll(target);
  }

  const cleanups = [];
  function listen(node, type, handler) {
    node.addEventListener(type, handler);
    cleanups.push(() => node.removeEventListener(type, handler));
  }
  keys.forEach((key, i) => {
    const choose = () => select(i);
    listen(scenes[i], 'click', choose);
    listen(key, 'click', choose);
    listen(key, 'keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const destinations = { ArrowLeft: Math.max(0, i - 1), ArrowRight: Math.min(last, i + 1), Home: 0, End: last };
      const next = destinations[event.key];
      if (!Number.isInteger(next)) return;
      event.preventDefault();
      keys[next].focus({ preventScroll: true });
      select(next);
    });
  });

  draw(0);
  // The numeral buttons provide the keyboard and screen reader equivalent.
  rail.setAttribute('aria-hidden', 'true');
  root.setAttribute('data-windows-ready', '');

  function destroy() {
    if (disposed) return;
    disposed = true;
    interrupt();
    for (const remove of cleanups) remove();
    root.removeAttribute('data-windows-ready');
    rail.removeAttribute('aria-hidden');
    title.textContent = initialTitle;
    for (const key of keys) key.removeAttribute('aria-current');
    for (const scene of scenes) {
      scene.style.removeProperty('--tw-offset');
      scene.style.removeProperty('--tw-scale');
      scene.style.removeProperty('--tw-glow');
    }
  }

  return { paint, destroy };
}
