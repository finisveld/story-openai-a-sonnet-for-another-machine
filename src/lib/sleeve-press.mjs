// Quintic easing: position, speed and acceleration meet the holds smoothly.
function ease(t, start, end) {
  if (t <= start) return 0;
  if (t >= end) return 1;
  const u = (t - start) / (end - start);
  return Math.min(1, u * u * u * (10 + u * (6 * u - 15)));
}

// x and y are percentages of the unscaled camera. No previous frame is needed.
export function sleeveFrame(t) {
  // One uninterrupted push through the chest, a waist hold, then a long release.
  const remaining = 1 - ease(t, .65, 1);
  const scale = 1 + (1.68 - 1) * ease(t, .12, .60) * remaining;
  const lower = ease(t, .38, .60);
  const chest = ease(t, .12, .38) * (1 - lower) * remaining;
  const focus = lower * remaining;

  // With a centred origin, translate(...) scale(...) needs s * (50 - target%).
  // Limit travel on each axis to half the extra image created by the zoom.
  const margin = 50 * (scale - 1);
  const shift = offset => Math.max(-margin, Math.min(margin, scale * offset));
  return {
    x: shift((50 - 49) * chest + (50 - 49.8) * focus),
    y: shift((50 - 46) * chest + (50 - 55.5) * focus),
    scale,
    focus,
    out: ease(t, .84, 1),
    revision: ease(t, .5, .60),
  };
}

export function mountSleevePress(root) {
  const camera = root.querySelector('.sp-camera');
  let destroyed = false;

  function paint(t) {
    if (destroyed) return;
    const { x, y, scale, focus, out, revision } = sleeveFrame(t);
    camera.style.transform = `translate(${x}%, ${y}%) scale(${scale})`;
    root.style.setProperty('--sp-focus', String(focus));
    root.style.setProperty('--sp-revision', String(revision));
    root.style.setProperty('--sp-out', String(out));
  }

  // Leave the last pose in place; a detached driver cannot overwrite a remount.
  function destroy() {
    destroyed = true;
  }

  return { paint, destroy };
}
