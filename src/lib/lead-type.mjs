// Reversible typesetting study for an interactive publication.

function pose(x, y = 150, turn = 0) {
  return { x, y, turn, opacity: 1 };
}

/** Return centers in original glyph order, with turns in degrees. */
export function typeFlight(progress) {
  const t = Math.max(0, Math.min(1, progress)) || 0;
  const row = Array.from({ length: 6 }, (_, i) => pose(60 + 96 * i));

  // Keep the resting poses exact, including zero rotation.
  if (t === 0) return row;
  if (t === 1) {
    [row[0], row[5]] = [row[5], row[0]];
    return row;
  }

  // Smoothstep gives zero angular velocity at both ends of the half-ellipse.
  const angle = Math.PI * (t * t * (3 - 2 * t));
  const dx = 240 * Math.cos(angle);
  const lift = Math.sin(angle);
  const dy = 110 * lift;
  const tilt = 5 * lift;

  // Opposite points stay at least 220 px apart. For a fixed glyph at
  // horizontal offset d from center (|d| <= 144), minimizing over cos(angle)
  // gives squared clearance 110² * (1 - d² / (240² - 110²)), above 81².
  row[0] = pose(300 - dx, 150 - dy, -tilt);
  row[5] = pose(300 + dx, 150 + dy, tilt);
  return row;
}

// A replacement mount owns only this element, never another copy of the story.
const typeOwner = Symbol('lead-type');

// The first rectangle is the type block. Its center can be local (0, 0)
// or already positioned in viewBox units in the static illustration.
function blockOffset(group) {
  const rect = group.querySelector('rect');
  function center(axis, size) {
    const start = Number(rect?.getAttribute(axis));
    const extent = Number(rect?.getAttribute(size));
    return extent > 0 && Number.isFinite(start + extent) ? start + extent / 2 : 0;
  }
  const x = center('x', 'width');
  const y = center('y', 'height');
  return x || y ? ` translate(${-x} ${-y})` : '';
}

/** Mount one reversible plate. The host owns scrolling and calls paint(t). */
export function mountType(root) {
  root?.[typeOwner]?.destroy();
  const stage = root?.matches?.('.class-trip.gold-trip[data-motion="turn"]')
    && root.querySelector(':scope > figure.class-stage.gold-stage');
  const svg = stage && stage.querySelector(':scope > svg');
  const groups = svg ? Array.from(svg.querySelectorAll(':scope > g')) : [];
  const copy = stage && stage.querySelector(':scope > div');
  const readings = copy ? copy.querySelectorAll(':scope > p') : [];
  if (groups.length !== 6 || readings.length !== 2) {
    return { paint() {}, destroy() {} };
  }

  const view = root.ownerDocument?.defaultView;
  const reduce = view?.matchMedia?.('(prefers-reduced-motion: reduce)');
  const offsets = groups.map(blockOffset);
  const property = '--lead-turn';
  const { style } = stage;
  const hadStyle = stage.hasAttribute('style');
  const savedTurn = style.getPropertyValue(property);
  const priority = style.getPropertyPriority(property);
  const restore = [];
  function remember(node, ...names) {
    for (const name of names) {
      const value = node.getAttribute(name);
      restore.push(() => {
        if (value === null) node.removeAttribute(name);
        else node.setAttribute(name, value);
      });
    }
  }
  for (const group of groups) remember(group, 'transform', 'opacity');
  for (const line of readings) remember(line, 'aria-current');
  remember(copy, 'data-lead-hint');
  remember(svg, 'role', 'tabindex', 'focusable', 'aria-hidden', 'aria-label', 'aria-labelledby', 'aria-pressed');

  // One action, one tab stop. A click on any part of a glyph bubbles here.
  svg.removeAttribute('aria-hidden');
  // An illustration title would take precedence over the localized button name.
  svg.removeAttribute('aria-labelledby');
  svg.setAttribute('role', 'button');
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('focusable', 'true');
  const lang = root.ownerDocument?.documentElement?.lang ?? '';
  if (/^en(?:-|$)/i.test(lang)) {
    svg.setAttribute('aria-label', 'Swap the first and last characters');
    copy.setAttribute('data-lead-hint', 'Tap to swap the first and last characters.');
  } else {
    const label = svg.getAttribute('aria-label') || groups.map(group =>
      group.querySelector('text')?.textContent.trim()).join('');
    svg.setAttribute('aria-label', label ? `${label}，交换首尾活字` : '交换首尾活字');
    copy.setAttribute('data-lead-hint', '点按活字，交换首尾');
  }

  let disposed = false;
  let host = 0;
  let goal = 0;
  let shown;
  let flight = null;

  function draw(t) {
    if (shown === t) return;
    const row = typeFlight(t);
    for (const [i, group] of groups.entries()) {
      if (shown !== undefined && i !== 0 && i !== 5) continue;
      const { x, y, turn, opacity } = row[i];
      group.setAttribute('transform', `translate(${x} ${y}) rotate(${turn})${offsets[i]}`);
      group.setAttribute('opacity', String(opacity));
    }
    // Both translations follow the eased horizontal travel, without CSS lag.
    style.setProperty(property, String((row[0].x - 60) / 480));
    const swapped = t >= 0.5;
    if (shown === undefined || (shown >= 0.5) !== swapped) {
      svg.setAttribute('aria-pressed', String(swapped));
      readings[0].setAttribute('aria-current', String(!swapped));
      readings[1].setAttribute('aria-current', String(swapped));
    }
    shown = t;
  }

  function stop() {
    if (flight) view.cancelAnimationFrame?.(flight.id);
    flight = null;
  }

  function settle() {
    if (disposed) return;
    stop();
    draw(reduce?.matches ? Number(goal >= 0.5) : goal);
  }

  function paint(t) {
    const next = Math.max(0, Math.min(1, t)) || 0;
    // An idle host can repaint every frame. Only a new position takes back
    // control from a local replay, including a replay that has finished.
    if (disposed || next === host) return;
    host = goal = next;
    settle();
  }

  function toggle() {
    if (disposed) return;
    stop();
    goal = Number(goal < 0.5);
    const from = shown;
    if (reduce?.matches || !view?.requestAnimationFrame || from === goal) {
      draw(goal);
      return;
    }

    // Reverse from the displayed frame at the same rate, not from an endpoint.
    const run = { start: null, id: null };
    flight = run;
    const duration = 860 * Math.abs(goal - from);
    function tick(now) {
      if (flight !== run) return;
      run.start ??= now;
      const fraction = Math.max(0, (now - run.start) / duration);
      if (fraction >= 1) {
        flight = null;
        draw(goal);
      } else {
        draw(from + (goal - from) * fraction);
        run.id = view.requestAnimationFrame(tick);
      }
    }
    run.id = view.requestAnimationFrame(tick);
  }

  function keydown(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) toggle();
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    stop();
    svg.removeEventListener('click', toggle);
    svg.removeEventListener('keydown', keydown);
    reduce?.removeEventListener?.('change', settle);
    for (const undo of restore) undo();
    if (savedTurn) style.setProperty(property, savedTurn, priority);
    else style.removeProperty(property);
    if (!hadStyle && !style.cssText) stage.removeAttribute('style');
    delete root[typeOwner];
  }

  svg.addEventListener('click', toggle);
  svg.addEventListener('keydown', keydown);
  reduce?.addEventListener?.('change', settle);
  root[typeOwner] = { paint, destroy };
  draw(0);
  return root[typeOwner];
}
