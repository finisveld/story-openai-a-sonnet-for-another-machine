// Three readings of the same desk. The host owns scroll, sizing and visibility.
const inks = [[23, 47, 38], [173, 64, 38], [176, 125, 43]];
// Indices refer to the fixed painter's order. Only the light follows this route.
const tour = [8, 1, 2, 4, 6, 7, 5, 3, 0];

function smooth(x) {
  const u = Math.max(0, Math.min(1, x));
  return u * u * (3 - 2 * u);
}

function weighted(values, weights) {
  return values.reduce((sum, value, i) => sum + value * weights[i], 0);
}

function readingAt(act) {
  const a = smooth((act - 0.9) / 0.2);
  const b = smooth((act - 1.9) / 0.2);
  return { reader: Math.min(2, Math.floor(act)), weights: [1 - a, a - b, b] };
}

export function mountRailVoices(root) {
  const buttons = Array.from(root.querySelectorAll('[data-rv-choice]'));
  const notes = Array.from(root.querySelectorAll('[data-rv-note]'));
  // Keep only the movable annotation and its three baselines, not the paper.
  const tabs = Array.from(root.querySelectorAll('[data-rv-sheet]'), sheet => ({
    node: sheet.querySelector('.rv-slider'), lines: sheet.dataset.rvSheet.split(' ').map(Number)
  }));
  const { documentElement: html, defaultView: view } = root.ownerDocument;
  const reduced = view?.matchMedia?.('(prefers-reduced-motion: reduce)');
  const directing = () => html?.classList.contains('directing');
  const canSlide = () => html?.classList.contains('moving') && !reduced?.matches && view?.requestAnimationFrame;
  let progress = 0;
  let pose = [];
  let selected = -1;
  let hand = null;
  let frame = null;
  let closed = false;

  function stop() {
    if (frame !== null) view.cancelAnimationFrame(frame);
    frame = null;
    hand = null;
  }

  function draw() {
    const act = progress * 3;
    const { reader, weights } = hand ?? readingAt(act);
    if (reader !== selected) {
      buttons.forEach((button, i) => {
        button.setAttribute('aria-pressed', String(i === reader));
        notes[i].setAttribute('aria-hidden', String(i !== reader));
      });
      selected = reader;
    }
    // Colour and registration only change during a hand-off. Don't invalidate
    // the whole drawing on every scroll frame just to move the reading light.
    if (weights.some((weight, i) => weight !== pose[i])) {
      const rgb = inks[0].map((_, channel) =>
        Math.round(weighted(inks.map(ink => ink[channel]), weights)));
      root.style.setProperty('--rv-dye', `rgb(${rgb.join(',')})`);
      weights.forEach((weight, i) => root.style.setProperty(`--rv-ink-${i}`, weight.toFixed(4)));
      for (const { node, lines } of tabs) {
        node.style.setProperty('--rv-y', `${weighted(lines, weights).toFixed(3)}px`);
      }
    }
    pose = weights;

    const beat = (act % 1) * tour.length;
    tour.forEach((index, i) => {
      const d = Math.abs(beat - i);
      const light = smooth(1 - Math.min(d, tour.length - d));
      const tab = tabs[index];
      if (light !== tab.light) {
        tab.node.style.setProperty('--rv-light', light.toFixed(4));
        tab.light = light;
      }
    });
  }

  function choose(reader) {
    stop();
    if (directing()) {
      draw();
      return;
    }
    const from = pose;
    const target = inks.map((_, i) => Number(i === reader));
    const choice = { reader, weights: target, width: view?.innerWidth, height: view?.innerHeight };
    hand = choice;
    // Only a tap can start a clock. Neither a seek nor a director frame does.
    if (canSlide() && from[reader] !== 1) {
      choice.weights = from;
      let start;
      function slide(now) {
        if (hand !== choice) return;
        frame = null;
        if (directing()) {
          hand = null;
        } else {
          start ??= now;
          const amount = canSlide() ? smooth((now - start) / 630) : 1;
          choice.weights = amount === 1 ? target : from.map((n, i) => n + (target[i] - n) * amount);
          if (amount < 1) frame = view.requestAnimationFrame(slide);
        }
        draw();
      }
      frame = view.requestAnimationFrame(slide);
    }
    draw();
  }

  const listeners = buttons.map((button, i) => {
    const click = () => choose(i);
    button.disabled = false;
    button.addEventListener('click', click);
    return click;
  });
  root.setAttribute('data-rv-live', '');
  draw();

  return {
    paint(t) {
      if (closed || !Number.isFinite(t)) return;
      const next = Math.max(0, Math.min(1, t));
      // The mode may change without any change in t. A director always gets
      // the absolute score, even in the middle of a tap or a phone rotation.
      if (hand && directing()) {
        stop();
      } else if (hand) {
        // The host remeasures on rotation; that can move t by a whole act.
        // Rebase on changed viewport samples without a timer or scroll listener.
        const width = view?.innerWidth;
        const height = view?.innerHeight;
        if (width !== hand.width || height !== hand.height) {
          hand.width = width;
          hand.height = height;
        } else if (Math.abs(next - progress) > Number.EPSILON) {
          stop();
        }
      }
      progress = next;
      draw();
    },
    destroy() {
      if (closed) return;
      closed = true;
      stop();
      root.removeAttribute('data-rv-live');
      root.style.removeProperty('--rv-dye');
      buttons.forEach((button, i) => {
        button.removeEventListener('click', listeners[i]);
        button.disabled = true;
        button.removeAttribute('aria-pressed');
        notes[i].removeAttribute('aria-hidden');
        root.style.removeProperty(`--rv-ink-${i}`);
      });
      for (const { node } of tabs) {
        node.style.removeProperty('--rv-y');
        node.style.removeProperty('--rv-light');
      }
    }
  };
}
