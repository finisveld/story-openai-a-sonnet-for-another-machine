// In-page artwork viewer. Project the source into the available viewport.

function constrain(offset, size, viewportSize) {
  const space = viewportSize - size;
  return space >= 0 ? space / 2 : Math.max(space, Math.min(0, offset));
}

function clampScale(scale) {
  return Math.max(1, Math.min(6, scale));
}

function touchPair(a, b) {
  if (![a?.x, a?.y, b?.x, b?.y].every(Number.isFinite)) return null;
  const distance = Math.hypot(b.x - a.x, b.y - a.y);
  if (distance === 0 || !Number.isFinite(distance)) return null;
  return { x: a.x / 2 + b.x / 2, y: a.y / 2 + b.y / 2, distance };
}

function centerFraction(offset, size, viewportSize) {
  // A short axis is centered by construction. Subtraction can lose its entire
  // length when the displayed size is tiny compared with the viewport.
  return size <= viewportSize ? 0.5 : (viewportSize / 2 - offset) / size;
}

export function createPlateView(width, height, viewportWidth, viewportHeight) {
  const scaleX = viewportWidth / width;
  const scaleY = viewportHeight / height;
  // Use the exact viewport extent on the limiting axis, even after a round trip.
  const fitWidth = scaleX <= scaleY ? viewportWidth : width * scaleY;
  const fitHeight = scaleY <= scaleX ? viewportHeight : height * scaleX;

  function place(scale, x, y) {
    const w = fitWidth * scale;
    const h = fitHeight * scale;
    return {
      x: constrain(x, w, viewportWidth),
      y: constrain(y, h, viewportHeight),
      width: w,
      height: h,
      scale,
    };
  }

  function moveFocus(rect, scale, x, y, dx, dy) {
    const next = clampScale(scale);
    // Apply the effective zoom and focus translation before constraining either axis.
    const change = (next - rect.scale) / rect.scale;
    return place(
      next,
      rect.x + (rect.x - x) * change + dx,
      rect.y + (rect.y - y) * change + dy,
    );
  }

  function zoom(rect, scale, x, y) {
    return moveFocus(rect, scale, x, y, 0, 0);
  }

  function pinch(rect, fromA, fromB, toA, toB) {
    const from = touchPair(fromA, fromB);
    const to = touchPair(toA, toB);
    // Ignore incomplete or coincident pairs rather than jumping to a zoom limit.
    if (!from || !to) return rect;
    const scale = rect.scale * (to.distance / from.distance);
    return moveFocus(rect, scale, from.x, from.y, to.x - from.x, to.y - from.y);
  }

  function pan(rect, dx, dy) {
    return place(rect.scale, rect.x + dx, rect.y + dy);
  }

  function reframe(rect, oldViewportWidth, oldViewportHeight) {
    const scale = clampScale(rect.scale);
    const u = centerFraction(rect.x, rect.width, oldViewportWidth);
    const v = centerFraction(rect.y, rect.height, oldViewportHeight);
    // Project the same artwork point onto the new center, then constrain it.
    return place(
      scale,
      viewportWidth / 2 - u * (fitWidth * scale),
      viewportHeight / 2 - v * (fitHeight * scale),
    );
  }

  return { fit: place(1, 0, 0), zoom, pan, reframe, pinch };
}
