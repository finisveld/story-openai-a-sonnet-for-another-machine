const FRAME_COUNT = 53;
const EPSILON = 1e-8;

function clampProgress(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(1, Math.max(0, number));
}

function automaticFrame(progress) {
  return Math.min(FRAME_COUNT - 1, Math.floor(progress * FRAME_COUNT));
}

function phaseAt(progress) {
  if (progress < 0.48) return 'moments';
  if (progress < 0.78) return 'specimens';
  return 'replay';
}

function setData(element, name, value) {
  if (element.dataset) element.dataset[name] = String(value);
  else element.setAttribute(`data-${name.replace(/[A-Z]/g, match => `-${match.toLowerCase()}`)}`, String(value));
}

function setPressed(element, pressed) {
  element.setAttribute('aria-pressed', pressed ? 'true' : 'false');
}

// The host owns progress. This module only reads the DOM after mount is called.
export function mountReplayPrism(root) {
  if (!root || typeof root.querySelectorAll !== 'function') {
    throw new TypeError('mountReplayPrism(root) expects an element root');
  }

  const cells = Array.from(root.querySelectorAll('.prism-cell[data-frame]'));
  const lens = root.querySelector('[data-lens]');
  const lensMark = lens?.querySelector('[data-lens-mark]');
  const lensPin = lens?.querySelector('[data-lens-pin]');
  const bars = Array.from(root.querySelectorAll('.specimen-bar[data-percent]'));
  const copies = Array.from(root.querySelectorAll('[data-stage-copy]'));
  const replayButton = root.querySelector('.prism-replay');
  const listeners = [];

  let progress = 0;
  let manualFrame = null;
  let destroyed = false;

  const listen = (element, type, handler) => {
    if (!element || typeof element.addEventListener !== 'function') return;
    element.addEventListener(type, handler);
    listeners.push(() => element.removeEventListener(type, handler));
  };

  function paintAt(value) {
    if (destroyed) return;

    const nextProgress = clampProgress(value);
    const changed = Math.abs(nextProgress - progress) > EPSILON;
    if (changed) manualFrame = null;
    progress = nextProgress;

    const automatic = automaticFrame(progress);
    const focusFrame = manualFrame == null ? automatic : manualFrame;
    const phase = manualFrame == null ? phaseAt(progress) : 'moments';

    setData(root, 'phase', phase);
    setData(root, 'focusMode', manualFrame == null ? 'auto' : 'manual');
    setData(root, 'progress', progress.toFixed(6));
    setData(root, 'focusFrame', focusFrame + 1);

    cells.forEach(cell => {
      const index = Number(cell.dataset?.frame ?? cell.getAttribute('data-frame'));
      const active = Number.isFinite(index) && index <= focusFrame;
      const focused = index === focusFrame;
      setData(cell, 'state', active ? 'active' : 'future');
      setData(cell, 'focus', focused);
      setPressed(cell, focused);
    });

    const focusedCell = cells.find(cell => Number(cell.dataset?.frame ?? cell.getAttribute('data-frame')) === focusFrame);
    if (lens && focusedCell) {
      const cx = Number(focusedCell.dataset?.cx ?? focusedCell.getAttribute('data-cx'));
      const cy = Number(focusedCell.dataset?.cy ?? focusedCell.getAttribute('data-cy'));
      if (Number.isFinite(cx) && Number.isFinite(cy)) lens.setAttribute('transform', `translate(${cx} ${cy})`);
      setData(lens, 'frame', focusFrame);
      if (lensMark) {
        const markOffset = (focusFrame % 5) * 7;
        const yTop = -9 + markOffset / 5;
        lensMark.setAttribute('d', `M -28 ${yTop} L ${-8 + markOffset} 8 M 8 -9 L ${27 - markOffset / 2} 7`);
      }
      if (lensPin) lensPin.setAttribute('cy', String(-20 + (focusFrame % 3)));
    }

    bars.forEach(bar => {
      const percent = Number(bar.dataset?.percent ?? bar.getAttribute('data-percent'));
      const trackWidth = Number(bar.dataset?.trackWidth ?? bar.getAttribute('data-track-width'));
      if (Number.isFinite(percent) && Number.isFinite(trackWidth)) {
        const width = Math.round(trackWidth * percent) / 100;
        bar.setAttribute('width', String(width));
      }
    });

    copies.forEach(copy => {
      const active = copy.dataset?.stageCopy === phase || copy.getAttribute('data-stage-copy') === phase;
      copy.hidden = !active;
      copy.setAttribute('aria-hidden', active ? 'false' : 'true');
    });
  }

  const selectFrame = value => {
    if (destroyed) return;
    const index = Math.min(FRAME_COUNT - 1, Math.max(0, Math.trunc(Number(value))));
    if (!Number.isFinite(index)) return;
    manualFrame = index;
    paintAt(progress);
  };

  cells.forEach(cell => {
    const index = Number(cell.dataset?.frame ?? cell.getAttribute('data-frame'));
    const onClick = () => selectFrame(index);
    const onKeyDown = event => {
      if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
      event.preventDefault();
      selectFrame(index);
    };
    listen(cell, 'click', onClick);
    listen(cell, 'keydown', onKeyDown);
  });

  // Replay is a synchronous jump. The host remains the only source of time.
  const replay = () => {
    if (destroyed) return;
    manualFrame = null;
    paintAt(0);
  };

  listen(replayButton, 'click', replay);
  paintAt(0);
  setData(root, 'replayMounted', 'true');

  return {
    paint(value) {
      paintAt(value);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      listeners.splice(0).forEach(remove => remove());
      if (root.dataset) delete root.dataset.replayMounted;
    }
  };
}
