// Integration: keep the trip and stage in the DOM. Use data-motion-eager on
// trips whose mount affects page layout or whose destroy cannot undo setup.
// The reader sets .recording before installation, so capture never waits for IO.

// Match follow's live geometry on the very first frame, before its scheduled flush.
function measure({ root, stage }, { top, height } = root.getBoundingClientRect()) {
  const travel = Math.max(0, height - stage.getBoundingClientRect().height);
  return { top, height, travel, progress: travel ? -top / travel : 0 };
}

function ensureScene(item) {
  if (item.scene) return;
  // Mount can itself focus a control synchronously.
  item.mounting = true;
  try {
    item.scene = item.mount(item.root);
  } finally {
    item.mounting = false;
  }
}

function drive(item, follow) {
  const { root, stage } = item;
  let last;
  function paint({ progress, travel }) {
    if (item.paint !== paint) return; // A previous attachment may have queued work.
    // The director lands on CSS pixels; follow measures fractional DOM rects.
    const edge = travel > 1 ? .5 / travel : 0;
    const t = progress <= edge ? 0 : progress >= 1 - edge ? 1 : progress;
    if (item.selectionY !== undefined) {
      const { defaultView, documentElement } = root.ownerDocument;
      const flags = documentElement.classList;
      const controlled = flags.contains('directing') || flags.contains('recording');
      if (!controlled && defaultView.scrollY === item.selectionY) return;
      // A scene may cache its own last frame. Reset only the edited instance,
      // not follow, so even a stationary hold can paint the real pose directly.
      if (controlled || t === last) {
        item.scene.destroy();
        item.scene = undefined;
        ensureScene(item);
      }
      item.selectionY = last = undefined;
    }
    if (t === last) return;
    last = t;
    item.scene.paint(t);
  }
  item.paint = paint;
  item.detach = follow(root, stage, paint);
}

function detach(item) {
  item.paint = undefined;
  item.detach?.();
  item.detach = undefined;
}

function release(item) {
  detach(item);
  item.scene?.destroy();
  item.scene = undefined;
}

export function mountClassMotion(roots, mounts, follow, media) {
  const items = new Map();
  for (const root of roots) {
    const mount = mounts.get(root.dataset.motion);
    if (!mount) continue;
    const stage = root.querySelector(':scope > .class-stage');
    const eager = root.dataset.motionEager !== undefined;
    if (stage) items.set(root, { root, stage, mount, eager, keep: eager });
  }
  if (!items.size) return () => {};

  const doc = items.keys().next().value.ownerDocument;
  const view = doc?.defaultView ?? globalThis;
  const Observer = view.IntersectionObserver ?? globalThis.IntersectionObserver;
  const events = ['pointerdown', 'focusin', 'click', 'input'];
  const capture = { capture: true };
  let observer, margin, lastY, distance, disposed = false;

  function activate(item, rect) {
    const before = item.scene ? null : measure(item, rect);
    ensureScene(item);
    const after = measure(item);
    // Don't repeatedly shift layout if a mount changes its own sticky range.
    if (before && (before.top !== after.top || before.height !== after.height || before.travel !== after.travel)) {
      item.keep = true;
    }
    drive(item, follow);
    item.paint(after);
  }

  function interact(event) {
    const item = items.get(event.currentTarget);
    if (!item || item.mounting || disposed) return;
    if (!item.scene) activate(item);
    if (event.type === 'click' || event.type === 'input') {
      item.keep = true; // Never evict user state. Scroll/director still owns progress.
      item.selectionY = item.root.ownerDocument.defaultView.scrollY;
    }
  }

  function check(item) {
    // Observer records describe a past layout. Never warm or evict from them alone.
    const rect = item.root.getBoundingClientRect();
    const bottom = rect.top + rect.height;
    const near = rect.height > 0 && bottom >= -margin && rect.top <= view.innerHeight + margin;
    if (near || item.keep || item.root.contains?.(doc.activeElement)) {
      if (!item.paint) activate(item, rect);
      else if (bottom > 0 && rect.top < view.innerHeight) item.paint(measure(item, rect));
    } else if (item.scene) release(item);
  }

  function sweep() {
    lastY = view.scrollY;
    distance = 0;
    items.forEach(check);
  }

  function scroll() {
    if (!observer) return;
    // Include reversals: a jump back across the last sweep can outrun IO too.
    // Normal scroll ticks stay on follow's cached, batched path.
    const y = view.scrollY;
    distance += Math.abs(y - lastY);
    lastY = y;
    if (distance >= view.innerHeight) sweep();
  }

  function watch() {
    observer?.disconnect();
    // Percentage root margins resolve against width, not the mobile viewport height.
    margin = Math.ceil(view.innerHeight * 1.5);
    const current = new Observer(entries => {
      if (observer !== current) return;
      for (const target of new Set(entries.map(entry => entry.target))) {
        const item = items.get(target);
        if (item) check(item);
      }
    }, { rootMargin: `${margin}px 0px` });
    observer = current;
    for (const root of items.keys()) current.observe(root);
    sweep(); // Covers initial deep links and restores without waiting for IO/rAF.
  }

  function resize() {
    if (observer && margin !== Math.ceil(view.innerHeight * 1.5)) watch();
  }

  function unwatch() {
    if (!observer) return;
    observer.disconnect();
    observer = undefined;
    view.removeEventListener('scroll', scroll);
    view.removeEventListener('resize', resize);
  }

  function update() {
    if (disposed) return;
    unwatch();
    const recording = doc?.documentElement?.classList.contains('recording');
    const lazy = media.matches && !recording && typeof Observer === 'function' && view.innerHeight > 0;
    for (const item of items.values()) {
      detach(item);
      // Re-entering motion after a static view must adopt the current scroll pose.
      item.selectionY = undefined;
      if (!lazy || item.eager) ensureScene(item);
    }
    if (lazy) {
      watch();
      view.addEventListener('scroll', scroll, { passive: true });
      view.addEventListener('resize', resize);
    } else {
      // Capture's immediate onScroll()/flush() must reach every trip, even if
      // the very first shot jumps straight to the last chapter.
      for (const item of items.values()) {
        if (!media.matches) item.scene.paint(1);
        else drive(item, follow);
      }
    }
  }

  for (const root of items.keys()) {
    for (const type of events) root.addEventListener(type, interact, capture);
  }
  update();
  media.addEventListener?.('change', update);
  return () => {
    if (disposed) return;
    disposed = true;
    media.removeEventListener?.('change', update);
    unwatch();
    for (const item of items.values()) {
      for (const type of events) item.root.removeEventListener(type, interact, capture);
      release(item);
    }
    items.clear();
  };
}
