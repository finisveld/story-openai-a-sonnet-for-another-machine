const NOOP_MOUNT = Object.freeze({
  paint() {},
  destroy() {},
});

function clampProgress(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(1, Math.max(0, number));
}

function attribute(node, name) {
  return node?.getAttribute?.(name) ?? null;
}

function restoreAttribute(node, name, value) {
  if (!node) return;
  if (value === null || value === undefined) node.removeAttribute?.(name);
  else node.setAttribute?.(name, value);
}

function setStyleProperty(style, name, value) {
  style?.setProperty?.(name, value);
}

function restoreStyleProperty(style, name, value) {
  if (!style) return;
  if (value) style.setProperty?.(name, value);
  else style.removeProperty?.(name);
}

function phaseAt(progress) {
  if (progress < 0.34) return 0;
  if (progress < 0.72) return 1;
  return 2;
}

function cellAt(progress, count) {
  if (!count) return -1;
  // Eight cells plus the final descent make nine equal visual beats.
  return Math.min(count - 1, Math.floor(progress * (count + 1)));
}

// The automatic lens follows the two bars, then comes down over the waiting
// ledger. Coordinates live in the illustration's viewBox and do not require
// layout reads; a manual click can refine them from the visible cell geometry.
const LENS_STOPS = [
  [126, 176],
  [416, 176],
  [706, 176],
  [996, 176],
  [126, 322],
  [416, 322],
  [706, 322],
  [996, 322],
  [558, 520],
];
const VIEWBOX_WIDTH = 1200;
const VIEWBOX_HEIGHT = 720;

function lensPosition(progress) {
  const last = LENS_STOPS.length - 1;
  // Seven moves between cells, a descent to the ledger, then one beat at rest.
  // Clamp the ninth beat so t=1 lands exactly on the final detail position.
  const scaled = Math.min(last, progress * LENS_STOPS.length);
  const index = Math.min(last - 1, Math.floor(scaled));
  const amount = scaled - index;
  const from = LENS_STOPS[index];
  const to = LENS_STOPS[index + 1];
  return [
    from[0] + (to[0] - from[0]) * amount,
    from[1] + (to[1] - from[1]) * amount,
  ];
}

function lensShapeScale(lensLayer) {
  const layerRect = lensLayer?.getBoundingClientRect?.();
  if (!layerRect || !(layerRect.width > 0) || !(layerRect.height > 0)) return 1;
  return (layerRect.width / VIEWBOX_WIDTH) / (layerRect.height / VIEWBOX_HEIGHT);
}

function measuredCellPosition(cell, lensLayer) {
  const cellRect = cell?.getBoundingClientRect?.();
  const layerRect = lensLayer?.getBoundingClientRect?.();
  if (!cellRect || !layerRect || !(layerRect.width > 0) || !(layerRect.height > 0)) return null;
  return [
    ((cellRect.left + cellRect.width / 2) - layerRect.left) / layerRect.width * VIEWBOX_WIDTH,
    ((cellRect.top + cellRect.height / 2) - layerRect.top) / layerRect.height * VIEWBOX_HEIGHT,
  ];
}

// Call the returned function to detach this illustration. There is no DOM work
// at module evaluation time; a host can import this module during SSR.
export function mountGlassTrace(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return NOOP_MOUNT;

  const cells = Array.from(root.querySelectorAll('[data-trace-cell]'));
  const details = Array.from(root.querySelectorAll('[data-trace-detail]'));
  const indexes = Array.from(root.querySelectorAll('[data-trace-index]'));
  const notes = Array.from(root.querySelectorAll('[data-trace-note]'));
  const lens = root.querySelector?.('[data-trace-lens]');
  const lensShape = root.querySelector?.('[data-trace-lens-shape]');
  const lensLayer = root.querySelector?.('[data-trace-lens-layer]');
  const selectedCell = root.querySelector?.('[data-selected-cell]');
  const selectedKind = root.querySelector?.('[data-selected-kind]');
  const style = root.style;
  let lensScaleY = lensShapeScale(lensLayer);
  const rootAttributes = ['data-recording', 'data-moving', 'data-directing', 'data-phase', 'data-progress', 'data-selected-cell'];
  const initialRootAttributes = new Map(rootAttributes.map(name => [name, attribute(root, name)]));
  const styleNames = ['--trace-progress', '--trace-phase', '--trace-lens-x', '--trace-lens-y'];
  const initialStyles = new Map(styleNames.map(name => [name, style?.getPropertyValue?.(name) || '']));
  const initialLensTransform = attribute(lens, 'transform');
  const initialLensShapeTransform = attribute(lensShape, 'transform');
  const nodeStates = [
    ...cells.map(node => ({ node, attributes: ['class', 'aria-pressed'].map(name => [name, attribute(node, name)]) })),
    ...details.map(node => ({ node, attributes: ['data-active'].map(name => [name, attribute(node, name)]) })),
    ...indexes.map(node => ({ node, attributes: ['data-active', 'aria-current'].map(name => [name, attribute(node, name)]) })),
    ...notes.map(node => ({ node, attributes: ['data-active', 'aria-hidden'].map(name => [name, attribute(node, name)]) })),
  ];
  const selectedStates = [selectedCell, selectedKind]
    .filter(Boolean)
    .map(node => ({ node, text: node.textContent }));

  let lastProgress = null;
  let manualIndex = null;
  let manualPosition = null;
  let destroyed = false;
  let observer = null;

  function modeBlocked() {
    const classList = root.ownerDocument?.documentElement?.classList;
    const byHtml = classList?.contains?.('recording') || classList?.contains?.('directing');
    const byRoot = attribute(root, 'data-recording') === 'true' || attribute(root, 'data-directing') === 'true';
    return Boolean(byHtml || byRoot);
  }

  function setLens(position) {
    if (!position) return;
    const [x, y] = position;
    setStyleProperty(style, '--trace-lens-x', `${x}px`);
    setStyleProperty(style, '--trace-lens-y', `${y}px`);
    lens?.setAttribute?.('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    const scale = `scale(1 ${lensScaleY.toFixed(5)})`;
    lensShape?.setAttribute?.('transform', scale);
  }

  function cellLensPosition(index) {
    return measuredCellPosition(cells[index], lensLayer) || LENS_STOPS[index] || LENS_STOPS[0];
  }

  function cancelManualForMode() {
    if (destroyed || !modeBlocked() || manualIndex === null || lastProgress === null) return;
    manualIndex = null;
    manualPosition = null;
    setSelection(cellAt(lastProgress, cells.length));
    setLens(lensPosition(lastProgress));
  }

  function setModeAttributes() {
    const documentElement = root.ownerDocument?.documentElement;
    const classList = documentElement?.classList;
    if (classList?.contains) {
      root.setAttribute?.('data-recording', classList.contains('recording') ? 'true' : 'false');
      root.setAttribute?.('data-moving', classList.contains('moving') ? 'true' : 'false');
      root.setAttribute?.('data-directing', classList.contains('directing') ? 'true' : 'false');
    }
    cancelManualForMode();
  }

  function setSelection(index) {
    if (index < 0 || index >= cells.length) return;
    const selected = cells[index];
    const key = attribute(selected, 'data-cell');
    cells.forEach((cell, cellIndex) => {
      cell.classList?.toggle?.('is-selected', cellIndex === index);
      cell.setAttribute?.('aria-pressed', cellIndex === index ? 'true' : 'false');
    });
    details.forEach(detail => {
      detail.setAttribute?.('data-active', attribute(detail, 'data-cell-detail') === key ? 'true' : 'false');
    });

    if (selectedCell) {
      const line = attribute(selected, 'data-line-label') || '';
      const slot = attribute(selected, 'data-slot') || '';
      selectedCell.textContent = `${line} ${slot}`.trim();
    }
    if (selectedKind) selectedKind.textContent = attribute(selected, 'data-kind-label') || attribute(selected, 'data-kind') || '';
    root.setAttribute?.('data-selected-cell', key || '');
  }

  function setPhase(phase) {
    root.setAttribute?.('data-phase', String(phase));
    indexes.forEach((item, index) => {
      const active = index === phase;
      item.setAttribute?.('data-active', active ? 'true' : 'false');
      if (active) item.setAttribute?.('aria-current', 'step');
      else item.removeAttribute?.('aria-current');
    });
    notes.forEach((note, index) => {
      const active = index === phase;
      note.setAttribute?.('data-active', active ? 'true' : 'false');
      note.setAttribute?.('aria-hidden', active ? 'false' : 'true');
    });
  }

  function paint(progress) {
    if (destroyed) return;
    setModeAttributes();
    const value = clampProgress(progress);
    const changed = lastProgress === null || Math.abs(value - lastProgress) > Number.EPSILON;

    // A click owns its current rest position. Any actual travel, in either
    // direction, hands control back to the scroll performance.
    if (changed) {
      if (lastProgress !== null || modeBlocked()) {
        manualIndex = null;
        manualPosition = null;
      }
      setSelection(manualIndex ?? cellAt(value, cells.length));
    }
    lastProgress = value;
    setPhase(phaseAt(value));
    root.setAttribute?.('data-progress', String(value));
    setStyleProperty(style, '--trace-progress', String(value));
    setStyleProperty(style, '--trace-phase', String(phaseAt(value)));
    setLens(manualIndex === null ? lensPosition(value) : manualPosition);
  }

  function selectByClick(event) {
    const target = event?.currentTarget;
    const index = cells.indexOf(target);
    if (destroyed || index < 0 || modeBlocked()) return;
    lensScaleY = lensShapeScale(lensLayer);
    manualIndex = index;
    manualPosition = cellLensPosition(index);
    setSelection(index);
    setLens(manualPosition);
  }

  cells.forEach(cell => cell.addEventListener?.('click', selectByClick));
  setModeAttributes();

  const documentElement = root.ownerDocument?.documentElement;
  const Observer = root.ownerDocument?.defaultView?.MutationObserver
    || (typeof MutationObserver === 'function' ? MutationObserver : null);
  if (Observer && documentElement) {
    observer = new Observer(setModeAttributes);
    observer.observe(documentElement, { attributes: true, attributeFilter: ['class'] });
  }

  return {
    paint,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cells.forEach(cell => cell.removeEventListener?.('click', selectByClick));
      observer?.disconnect?.();
      nodeStates.forEach(({ node, attributes }) => {
        attributes.forEach(([name, value]) => restoreAttribute(node, name, value));
      });
      selectedStates.forEach(({ node, text }) => {
        node.textContent = text;
      });
      restoreAttribute(lens, 'transform', initialLensTransform);
      restoreAttribute(lensShape, 'transform', initialLensShapeTransform);
      rootAttributes.forEach(name => restoreAttribute(root, name, initialRootAttributes.get(name)));
      styleNames.forEach(name => restoreStyleProperty(style, name, initialStyles.get(name)));
    },
  };
}
