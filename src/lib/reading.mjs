// The sticky stage connects the question, the reply, the interval and the title.
// top: stage wrapper top relative to the viewport, travel = wrapper height - sticky height.
// Each named anchor points to a real rest position, not a half-turned page.
export const stops = { question: 0, reply: 0.5, title: 1 };

function progressAt(top, travel) {
  const p = travel > 0 ? -top / travel : 0;
  return p > 0 ? Math.min(1, p) : 0;
}

function turn(p, start, end) {
  // Multiplying an anchor by a fractional travel and dividing back can lose an ulp.
  if (p <= start + Number.EPSILON) return 0;
  if (p >= end - Number.EPSILON) return 1;
  return (p - start) / (end - start);
}

export function reading(top, travel) {
  const p = progressAt(top, travel);
  return { pageTurn: turn(p, 0.02, 0.37), titleTurn: turn(p, 0.63, 0.96) };
}

// Opt in separately from follow: only the first sticky stage should move the page.
export function keepPlace(section, sticky) {
  function bounds() {
    const { top, height } = section.getBoundingClientRect();
    return { start: window.scrollY + top, travel: height - sticky.getBoundingClientRect().height };
  }

  let previous = bounds();
  function resize() {
    const old = previous;
    const next = bounds();
    if (old.start === next.start && old.travel === next.travel) return;
    previous = next;
    if (old.travel === next.travel || !(old.travel > 0 && next.travel > 0)) return;

    // Use the live scroll position against the OLD range, not the resized one.
    // Keep the unrounded ratio (including out-of-range values) across a resize
    // burst until the reader moves. An expanded stage must not reclaim a reader.
    const y = window.scrollY;
    const p = y === old.landedY ? old.ratio : (y - old.start) / old.travel;
    if (p >= 0 && p <= 1) {
      const top = next.start + p * next.travel;
      if (top !== y) window.scrollTo({ top, behavior: 'instant' });
    }
    next.ratio = p;
    next.landedY = window.scrollY;
  }

  window.addEventListener('resize', resize);
  window.visualViewport?.addEventListener('resize', resize);
  return () => {
    window.removeEventListener('resize', resize);
    window.visualViewport?.removeEventListener('resize', resize);
  };
}

let readerCamera;
const scenes = new Set();
const pending = new Set();
let frame = null;
let stopWatching = null;

// -1 above the viewport, 0 visible, 1 below it.
function side(top, height, viewportHeight) {
  return top + height <= 0 ? -1 : top >= viewportHeight ? 1 : 0;
}

function visible(scene) {
  // An ancestor can clip a section even inside the vertical viewport.
  return scene.side === 0 && (scene.intersecting !== false || scene.sticky.hasAttribute?.('data-camera-pin'));
}

function measure(scene, scrollY, viewportHeight, viewY=scrollY) {
  const { top: actual, height: fullHeight } = scene.section.getBoundingClientRect();
  const top = actual + (scrollY - viewY);
  const previous = scene.side;
  // Refresh document coordinates even if this scene stays offscreen and skips paint.
  scene.side = side(top, fullHeight, viewportHeight);
  scene.start = scrollY + actual;
  scene.fullHeight = fullHeight;
  if (scene.side === previous && !visible(scene)) return;

  const { width, height } = scene.sticky.getBoundingClientRect();
  const travel = Math.max(0, fullHeight - height);
  return { top, travel, progress: progressAt(top, travel), width, height };
}

function flush() {
  frame = null;
  // Finish all layout reads before any host writes, even with several scenes.
  const { scrollY, innerHeight } = window;
  const viewY = readerCamera?.position() ?? scrollY;
  const batch = Array.from(pending, scene => [scene, measure(scene, scrollY, innerHeight, viewY)]);
  pending.clear();
  for (const [scene, state] of batch) {
    if (state && scenes.has(scene)) scene.paint(state);
  }
}

function schedule(scene) {
  if (!scenes.has(scene)) return;
  pending.add(scene);
  if (frame === null) frame = requestAnimationFrame(flush);
}

function onScroll() {
  // A jump can skip an entire section without an IntersectionObserver event.
  // Use cached document coordinates to skip only same-side offscreen scrolls.
  if (pending.size === scenes.size) return;
  const { scrollY, innerHeight } = window;
  for (const scene of scenes) {
    if (visible(scene) || side(scene.start - scrollY, scene.fullHeight, innerHeight) !== scene.side) {
      schedule(scene);
    }
  }
}

// Explicit invalidation for the reader, chapter handoffs and frame recorder.
export function refresh() {
  if (pending.size < scenes.size) scenes.forEach(schedule);
}

function watchPage() {
  let active = true;
  const invalidate = () => { if (active) refresh(); };

  const { fonts, documentElement, body } = document;
  const viewport = window.visualViewport;
  // The host chooses the motion policy; its media styles may change geometry.
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', invalidate);
  window.addEventListener('pageshow', invalidate); // BFCache may restore without a scroll event.
  viewport?.addEventListener('resize', invalidate);
  motion?.addEventListener?.('change', invalidate);
  fonts?.ready?.then(invalidate);
  fonts?.addEventListener?.('loadingdone', invalidate);

  // Upstream reflow can move every section without resizing any of them. Watch
  // both boxes with one observer: html can be pinned to the viewport height.
  let layout;
  if (typeof ResizeObserver === 'function' && (documentElement || body)) {
    layout = new ResizeObserver(invalidate);
    if (documentElement) layout.observe(documentElement);
    if (body) layout.observe(body);
  } else {
    document.addEventListener?.('load', invalidate, { capture: true });
  }

  return () => {
    active = false; // ignore late fonts.ready or observer callbacks, even after remount
    if (layout) layout.disconnect();
    else document.removeEventListener?.('load', invalidate, { capture: true });
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', invalidate);
    window.removeEventListener('pageshow', invalidate);
    viewport?.removeEventListener('resize', invalidate);
    motion?.removeEventListener?.('change', invalidate);
    fonts?.removeEventListener?.('loadingdone', invalidate);
  };
}

// Call the returned function to detach this scene. No DOM access at import time.
export function follow(section, sticky, paint) {
  const scene = { section, sticky, paint };
  scenes.add(scene);
  if (scenes.size === 1) stopWatching = watchPage();

  const update = () => schedule(scene);
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
  sizes?.observe(section);
  sizes?.observe(sticky);
  // Also remeasure when layout moves the section into view without scrolling.
  const visibility = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    scene.intersecting = entries[entries.length - 1].isIntersecting;
    update();
  }) : null;
  visibility?.observe(section);
  update();

  return () => {
    if (!scenes.delete(scene)) return;
    sizes?.disconnect();
    visibility?.disconnect();
    if (pending.delete(scene) && !pending.size) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    if (!scenes.size) {
      stopWatching();
      stopWatching = null;
    }
  };
}
