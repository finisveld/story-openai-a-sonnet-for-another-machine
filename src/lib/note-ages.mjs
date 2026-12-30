// In the 1000 × 500 plate the next opening is (90,150)–(490,350).
// Scaling about its fixed point (150,250) composes exactly at every depth.
const ratio = 0.4;
const turns = [[0.06, 0.26], [0.37, 0.57], [0.68, 0.88]];
export const noteYears = Object.freeze([1, 3, 9, 27]);
const last = noteYears.length - 1;
const trim = value => +value.toFixed(6);

// Escape the separator too, so literal text cannot mimic a character escape.
export function notePrefix(instance) {
  if (instance === undefined) return 'note-ages-';
  const name = String(instance).replace(/[^A-Za-z0-9-]/gu, c => `_${c.codePointAt(0).toString(16)}_`);
  return `note-ages-${name}-`;
}

// On small screens increase only the optical size of the reduced numeral.
export function opticalInk(index, age) {
  const amount = Math.max(0, Math.min(1, age - index - 1));
  return `--na-optical:${trim(amount)}`;
}

function ageAt(t) {
  for (const [i, [start, end]] of turns.entries()) {
    if (t <= start) return i;
    if (t < end) {
      const u = (t - start) / (end - start);
      return i + u * u * (3 - 2 * u);
    }
  }
  return last;
}

// Also used by Astro to print the complete, nested plate without script.
export function paperAt(index, age) {
  const front = Math.floor(age);
  const f = age - front;
  if (index > front) {
    // Reveal the backing sheet under the one being lifted.
    const reveal = index === front + 1 ? Math.min(1, f * 2) : 0;
    const tilt = reveal * (1 - reveal);
    return {
      opacity: trim(reveal),
      transform: `translate(500 250) rotate(${trim(7 * tilt)}) scale(${trim(1 - 0.19 * tilt)}) translate(-500 -250)`,
    };
  }

  // Clear the successor's entire figure (including the 2 of 27) by the
  // caption change at f = 1/2. All earlier sheets ride the same arc.
  const fold = f * (2 - f);
  const lift = 4 * fold * (1 - fold);
  const scale = (1 - (1 - ratio) * fold) * ratio ** (front - index);
  const x = trim(150 * (1 - scale));
  const y = trim(250 * (1 - scale) - 18 * lift);
  return {
    opacity: 1,
    transform: `rotate(${trim(-3.5 * lift)} 300 250) translate(${x} ${y}) scale(${trim(scale)})`,
  };
}

function set(element, name, value) {
  const text = String(value);
  if (element.getAttribute(name) !== text) element.setAttribute(name, text);
}

export function mountNoteAges(root) {
  const doc = root.ownerDocument;
  const directing = () => doc?.documentElement?.classList?.contains('directing');
  // The SVG paints back to front, whereas the text is in reading order.
  const leaves = noteYears.map((_, i) => ({
    paper: root.querySelector(`[data-na-paper="${i}"]`),
    dial: root.querySelector(`[data-na-dial="${i}"]`),
    button: root.querySelector(`[data-na-choice="${i}"]`),
    copy: root.querySelector(`[data-na-copy="${i}"]`),
    select: () => {
      if (disposed || directing()) return;
      manual = true;
      render(i);
    },
  }));
  if (leaves.some(({ paper, button, copy }) => !paper || !button || !copy)) {
    throw new Error('Incomplete NoteAges plate');
  }

  const reduced = doc?.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
  let disposed = false;
  let manual = false;
  let painted = -1;
  let progress = 0;

  function render(age) {
    if (disposed || painted === age) return;
    const active = Math.round(age);
    const changed = active !== Math.round(painted);
    leaves.forEach(({ paper, dial, button, copy }, i) => {
      const { transform, opacity } = paperAt(i, age);
      set(paper, 'transform', transform);
      set(paper, 'opacity', opacity);
      if (dial) set(dial, 'style', opticalInk(i, age));
      if (changed) {
        set(button, 'aria-pressed', i === active);
        set(copy, 'aria-hidden', i !== active);
      }
    });
    painted = age;
  }

  function paint(t) {
    if (disposed || !Number.isFinite(t)) return;
    const next = Math.max(0, Math.min(1, t));
    // One mount may enter recording at an unchanged playhead. Only a reader's
    // manual stop survives a same-position follow() refresh, never a film seek.
    const recording = directing();
    if (!recording && manual && Math.abs(next - progress) <= 4 * Number.EPSILON) return;
    manual = false;
    progress = next;
    const age = ageAt(next);
    render(!recording && reduced?.matches ? Math.round(age) : age);
  }

  function destroy() {
    if (disposed) return;
    render(last);
    disposed = true;
    root.removeAttribute('data-na-live');
    for (const { button, copy, select } of leaves) {
      button.removeEventListener('click', select);
      button.removeAttribute('aria-pressed');
      copy.removeAttribute('aria-hidden');
    }
  }

  for (const { button, select } of leaves) button.addEventListener('click', select);
  render(0);
  root.setAttribute('data-na-live', '');
  return { paint, destroy };
}
