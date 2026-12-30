// Fetch per file, but measure the actual trips, not a range spanning a chapter.
export function watchChapters(roots, groups, load, install, onError) {
  const fileFor = new Map();
  for (const { file, keys } of groups) {
    for (const key of keys) fileFor.set(key, file);
  }

  const chapters = new Map();
  const scenes = new Map();
  for (const root of roots) {
    const key = root.dataset.motion;
    if (!fileFor.has(key) || scenes.has(root)) continue;
    const file = fileFor.get(key);
    if (!chapters.has(file)) chapters.set(file, { file, roots: [], state: 'idle' });
    const chapter = chapters.get(file);
    chapter.roots.push(root);
    scenes.set(root, { chapter, near: false });
  }
  if (!scenes.size) return () => {};

  const doc = scenes.keys().next().value.ownerDocument;
  const view = doc?.defaultView ?? globalThis;
  const Observer = view.IntersectionObserver ?? globalThis.IntersectionObserver;
  const events = ['pointerdown', 'focusin', 'click', 'input'];
  const capture = { capture: true };
  const cleanups = [];
  let observer, margin, lastY, distance, disposed = false;

  function retire(chapter) {
    chapters.delete(chapter.file);
    for (const root of chapter.roots) {
      scenes.delete(root);
      observer?.unobserve(root);
      for (const type of events) root.removeEventListener(type, interact, capture);
    }
    if (scenes.size) return;
    observer?.disconnect();
    observer = undefined;
    view.removeEventListener('scroll', scroll);
    view.removeEventListener('resize', resize);
    view.removeEventListener('online', online);
  }

  function inRange(root) {
    const { top, height } = root.getBoundingClientRect();
    return height > 0 && top + height >= -margin && top <= view.innerHeight + margin;
  }

  function focused(root) {
    const active = doc?.activeElement;
    return active != null && (active === root || root.contains?.(active));
  }

  function snapshot(chapter) {
    for (const root of chapter.roots) scenes.get(root).near = inRange(root);
  }

  async function request(chapter) {
    if (disposed || chapter.state === 'loading') return;
    chapter.state = 'loading';
    let mounts;
    try {
      mounts = await load(chapter.file);
    } catch (error) {
      if (disposed) return;
      // A sibling may have moved into range during the fetch. Baseline them all
      // now so delayed IO, persistent focus and repeated sweeps aren't retries.
      snapshot(chapter);
      chapter.state = 'failed';
      onError(error, chapter.file);
      return;
    }
    if (disposed) return;

    // Hand off before the synchronous host can emit focus events. Never retry
    // a partially executed install, only a failed fetch.
    retire(chapter);
    try {
      const cleanup = install(chapter.roots, mounts);
      if (disposed) cleanup(); // install itself can synchronously tear down the reader.
      else cleanups.push(cleanup);
    } catch (error) {
      onError(error, chapter.file);
    }
  }

  function interact(event) {
    // Don't cancel, retain or redispatch the event. The static UI stays live.
    const scene = scenes.get(event.currentTarget);
    if (scene) request(scene.chapter);
  }

  function online() {
    for (const chapter of chapters.values()) {
      if (chapter.state !== 'failed') continue;
      // An offline reader may have moved without IO delivering the exit yet.
      // Record that exit too, so a later real entry can retry this chapter.
      snapshot(chapter);
      if (chapter.roots.some(root => scenes.get(root).near || focused(root))) request(chapter);
    }
  }

  function check(root) {
    const scene = scenes.get(root);
    if (!scene || scene.chapter.state === 'loading') return;
    const { chapter, near } = scene;
    if (chapter.state === 'idle' && (!observer || focused(root))) {
      request(chapter);
      return;
    }
    scene.near = inRange(root);
    if (scene.near && !near) request(chapter);
  }

  function sweep() {
    lastY = view.scrollY;
    distance = 0;
    for (const root of scenes.keys()) check(root);
  }

  function scroll() {
    // With IO, catch jumps and reversals without measuring on every scroll tick.
    const y = view.scrollY;
    distance += Math.abs(y - lastY);
    lastY = y;
    if (!observer || distance >= view.innerHeight) sweep();
  }

  function resize() {
    if (!scenes.size) return;
    // IO percentage margins are relative to width, even on the vertical axis.
    const next = Math.ceil(view.innerHeight * 2);
    if (next !== margin) {
      margin = next;
      observer?.disconnect();
      observer = undefined;
      if (typeof Observer === 'function' && margin > 0) {
        const current = new Observer(entries => {
          if (observer !== current) return;
          // Records may describe a layout that no longer exists.
          for (const root of new Set(entries.map(entry => entry.target))) check(root);
        }, { rootMargin: `${margin}px 0px` });
        observer = current;
        for (const root of scenes.keys()) observer.observe(root);
      }
    }
    sweep(); // Also covers width-only reflows and initial deep links.
  }

  for (const root of scenes.keys()) {
    for (const type of events) root.addEventListener(type, interact, capture);
  }
  view.addEventListener('scroll', scroll, { passive: true });
  view.addEventListener('resize', resize);
  view.addEventListener('online', online);
  resize();

  return () => {
    if (disposed) return;
    disposed = true;
    for (const chapter of chapters.values()) retire(chapter);
    for (const cleanup of cleanups) cleanup();
    cleanups.length = 0;
  };
}
