// Reversible typesetting study for an interactive publication.

const COUNT = 5;
const FLAT_FROM = 0.42;
const FLAT_UNTIL = 0.58;
const STAGGER = 0.025;
const TRAVEL = FLAT_FROM - (COUNT - 1) * STAGGER;

function smoothstep(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

/**
 * Return fresh poses in sheet identity order, not paint order. Coordinates
 * are centers on a 1000 x 480 canvas; turn is in degrees about the center.
 * Paint smaller scales first to put the deepest sheet behind the others.
 */
export function sheetStack(progress) {
  const p = Math.max(0, Math.min(1, progress)) || 0;
  const binding = p > FLAT_UNTIL;
  const time = binding ? 1 - p : p;

  return Array.from({ length: COUNT }, (_, i) => {
    // Open front to back. Bind back to front, with sheet zero underneath.
    const depth = binding ? (i + COUNT - 1) % COUNT : i;
    const spread = smoothstep((time - depth * STAGGER) / TRAVEL);
    const rowX = 120 + i * 190;
    if (spread === 1) {
      return { x: rowX, y: 240, turn: 0, scale: 1, opacity: 1 };
    }

    const stacked = 1 - spread;
    const slot = depth - 2;
    const stackX = 500 + slot * (binding ? 2 : 5);
    const stackY = 240 + slot * (binding ? 3 : 4);
    // The first sheet dips under the others on its way into the book.
    const arc = (binding && i === 0 ? 18 : -18) * 4 * spread * stacked;

    // Centers stay in [120, 880] x [214, 266]. With scale <= 1 and at most
    // 6 degrees of tilt, a 150 x 205 sheet projects less than 86 x 111 per side.
    return {
      x: stackX + (rowX - stackX) * spread,
      y: 240 + (stackY - 240) * stacked + arc,
      turn: binding ? 0 : 3 * slot * stacked,
      scale: 1 - 0.015 * depth * stacked,
      opacity: 1 - 0.05 * depth * stacked,
    };
  });
}

// Ownership lives on the trip, never on the document or a shared clock.
const sheetOwner = Symbol('sheetOwner');

function readingAt(p) {
  // Visit the outer proofs while they are still clear of their neighbours.
  if (p < 0.29) return 0;
  if (p < 0.40) return 1;
  if (p < 0.54) return 2;
  if (p < 0.63) return 3;
  if (p < 0.71) return 4;
  return 1; // The cover of the bound book.
}

/** Mount the static proof row. The caller owns scrolling and frame scheduling. */
export function mountSheets(root) {
  if (!root?.querySelector) throw new TypeError('Expected a sheets trip');
  root[sheetOwner]?.destroy();
  const layer = root.querySelector('[data-sheet-layer]');
  const sheets = layer ? Array.from(layer.querySelectorAll('[data-sheet]')) : [];
  const readings = Array.from(root.querySelectorAll('[data-reading]'));
  if (sheets.length !== COUNT || readings.length !== COUNT || sheets.some((sheet, i) =>
    sheet.parentNode !== layer || sheet.getAttribute('data-sheet') !== String(i) ||
    readings[i].getAttribute('data-reading') !== String(i))) {
    throw new Error('Expected five ordered proof sheets and matching readings');
  }

  let progress;
  let selection;
  let current = -1;
  let disposed = false;
  const cleanup = [];
  function remember(node, ...names) {
    for (const name of names) {
      const value = node.getAttribute(name);
      cleanup.push(() => value === null ? node.removeAttribute(name) : node.setAttribute(name, value));
    }
  }

  // SVG paints siblings in tree order. Moving a focused node would blur it,
  // so move its siblings around it instead. Never reorder on ordinary frames.
  let order = sheets;
  function arrange(next) {
    if (next.every((sheet, i) => sheet === order[i])) return;
    const focused = layer.getRootNode().activeElement;
    const pivot = next.includes(focused) ? focused : next[0];
    let before = true;
    for (const sheet of next) {
      if (sheet === pivot) before = false;
      else if (before) layer.insertBefore(sheet, pivot);
      else layer.appendChild(sheet);
    }
    order = next;
  }

  function read() {
    const index = selection?.index ?? readingAt(progress);
    if (index !== current) {
      sheets.forEach((sheet, i) => {
        sheet.setAttribute('aria-pressed', String(i === index));
        sheet.setAttribute('tabindex', i === index ? '0' : '-1');
        readings[i].hidden = i !== index;
      });
      current = index;
    }
    // Depth in sheetStack is monotone in scale on either side of the hold.
    const cover = progress > FLAT_UNTIL ? 1 : 0;
    const next = sheets.map((_, i) => sheets[(cover + COUNT - 1 - i) % COUNT]);
    if (selection) next.push(...next.splice(next.indexOf(sheets[index]), 1));
    arrange(next);
  }

  function paint(t) {
    if (disposed) return;
    const p = Math.max(0, Math.min(1, t)) || 0;
    if (progress === p) return;
    // Stationary playback and tiny scroll jitter must not undo a tap.
    if (selection && Math.abs(p - selection.at) > 0.004) selection = undefined;
    const holding = p >= FLAT_FROM && p <= FLAT_UNTIL;
    const held = progress >= FLAT_FROM && progress <= FLAT_UNTIL;
    progress = p;
    if (holding && held) {
      read();
      return;
    }
    // Push in only while the leaves are close. Even at 1.5x the half extents
    // are below 1.5 * (195 + 86) horizontally and 1.5 * (26 + 111) vertically.
    const zoom = 1.5 - 0.5 * smoothstep(Math.min(p, 1 - p) / 0.16);
    layer.setAttribute('transform', `translate(500 240) scale(${zoom}) translate(-500 -240)`);
    sheetStack(p).forEach(({ x, y, turn, scale, opacity }, i) => {
      sheets[i].setAttribute('transform', `translate(${x} ${y}) rotate(${turn}) scale(${scale})`);
      sheets[i].setAttribute('opacity', String(opacity));
    });
    read();
  }

  function choose(index) {
    selection = { index, at: progress };
    read();
  }

  remember(root, 'data-sheets-ready');
  remember(layer, 'transform');
  sheets.forEach((sheet, i) => {
    remember(sheet, 'transform', 'opacity', 'role', 'tabindex', 'aria-pressed');
    remember(readings[i], 'hidden');
    sheet.setAttribute('role', 'button');
    function activate() {
      // Repeated taps on a closed pile can reach even completely buried leaves.
      const closed = progress < 0.08 || progress > 0.92;
      choose(closed && current === i ? (i + 1) % COUNT : i);
    }
    function onKey(event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      let target;
      switch (event.key) {
        case 'ArrowRight': target = (i + 1) % COUNT; break;
        case 'ArrowLeft': target = (i + COUNT - 1) % COUNT; break;
        case 'Home': target = 0; break;
        case 'End': target = COUNT - 1; break;
        case 'Enter': case ' ': target = i; break;
        case 'Escape': selection = undefined; target = readingAt(progress); break;
        default: return;
      }
      event.preventDefault();
      if (event.key === 'Escape') read();
      else choose(target);
      sheets[target].focus({ preventScroll: true });
    }
    sheet.addEventListener('click', activate);
    sheet.addEventListener('keydown', onKey);
    cleanup.push(() => {
      sheet.removeEventListener('click', activate);
      sheet.removeEventListener('keydown', onKey);
    });
  });

  function destroy() {
    if (disposed) return;
    disposed = true;
    arrange(sheets);
    for (const undo of cleanup) undo();
    delete root[sheetOwner];
  }

  root.setAttribute('data-sheets-ready', '');
  paint(0.5);
  const player = { paint, destroy };
  root[sheetOwner] = player;
  return player;
}
