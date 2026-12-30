// Stable across builds and render order. Escape the delimiter too, so distinct
// instance names cannot collapse to the same local SVG fragment.
/** @param {string | number} [instance] */
export function verseNamespace(instance = '') {
  const key = String(instance).replace(/[^A-Za-z0-9-]/gu, c => `_${c.codePointAt(0).toString(16)}_`);
  return key ? `verse-loom-${key}` : 'verse-loom';
}

// Both the printed plate (Astro) and the moving thread use these coordinates.
// Books are [centre x, centre y, degrees]; the spread is [left, top, width, height].
export const plates = {
  wide: {
    width: 1200, height: 612, scale: 1, spread: [280, 160, 640, 440],
    books: [
      [197, 503, -16], [101, 344, -9], [143, 171, 9], [291, 99, -9],
      [445, 81, 5], [600, 74, -3], [755, 81, 7], [909, 99, 11],
      [1057, 171, -9], [1099, 344, 9], [1003, 503, 16]
    ]
  },
  tall: {
    width: 640, height: 852, scale: 0.84, spread: [12, 176, 616, 508],
    books: [
      [60, 130, -13], [164, 94, -9], [268, 76, -3], [372, 76, 4],
      [476, 94, 8], [580, 130, 13], [90, 727, 12], [204, 762, 6],
      [320, 776, -3], [436, 762, -6], [550, 727, -12]
    ]
  }
};

// One-based line numbers, in lending order. No random re-sampling on rewind.
export const loans = [5, 12, 3, 9, 1, 7, 14, 4, 11, 6, 10];
// One table for the printed mark, its accessible credit, and its live thread.
// A lender is a zero-based book index; -1 is never allowed to draw a thread.
export const origins = [
  { original: 'opening', lender: -1 },
  { original: 'opening', lender: -1 },
  ...loans.map((_, lender) => ({ original: undefined, lender })),
  { original: 'ending', lender: -1 }
];

const num = n => String(n).padStart(2, '0');
export function provenance(i, en) {
  const { original, lender } = origins[i];
  const n = num(i + 1);
  if (original) {
    return en ? `Line ${n} · Original ${original}` : `第${n}行 · 原有${original === 'ending' ? '末行' : '开篇'}`;
  }
  const book = num(lender + 1), line = num(loans[lender]);
  return en ? `Line ${n} ← Vol. ${book}, line ${line}` : `第${n}行 ← 第${book}册第${line}行`;
}

export const smallInk = { x: -29, y: -29, pitch: 6.3, scale: 0.31 };
// Keep the entire hit box below the title rule (y=65) and above the ribbon
// and foot rule (y=357). Scale these lanes with the page, never with the font.
export const slot = i => ({ x: i < 7 ? 40 : 344, y: 72 + (i % 7) * 40, width: 256, height: 40, inset: 21 });

const clamp = n => Math.max(0, Math.min(1, n));
const ease = n => n * n * (3 - 2 * n);
const mix = (a, b, u) => a + (b - a) * u;
const between = (a, b, u) => [mix(a[0], b[0], u), mix(a[1], b[1], u)];

// 12% opening, eleven 7% turns (including a short dry-ink rest), 11% closing.
// No accumulating deltas: a jump, a rewind and a first visit agree.
function frame(t) {
  if (t < 0.12) return { phase: 0, filled: 0, lender: -1, u: 0 };
  if (t >= 0.89) return { phase: 2, filled: loans.length, lender: -1, u: 1 };
  const turn = (t - 0.12) / 0.07;
  const lender = Math.min(loans.length - 1, Math.floor(turn));
  const u = ease(clamp((turn - lender - 0.06) / 0.75));
  return { phase: 1, filled: lender + Number(u === 1), lender, u };
}

function course(plate, i) {
  const [x, y, angle] = plate.books[i];
  const rad = angle * Math.PI / 180;
  const sx = smallInk.x * plate.scale;
  const sy = (smallInk.y + (loans[i] - 1) * smallInk.pitch) * plate.scale;
  const from = [x + sx * Math.cos(rad) - sy * Math.sin(rad), y + sx * Math.sin(rad) + sy * Math.cos(rad)];
  const [left, top, w, h] = plate.spread;
  const row = slot(i + 2);
  const to = [left + (row.x + row.inset) * w / 640, top + (row.y + row.height / 2) * h / 440];
  const bow = (i % 2 ? -1 : 1) * Math.min(94, Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.32);
  const a = between(from, to, 0.32);
  const b = between(from, to, 0.73);
  if (Math.abs(to[0] - from[0]) > Math.abs(to[1] - from[1])) {
    a[1] += bow;
    b[1] += bow * 0.5;
  } else {
    a[0] += bow;
    b[0] += bow * 0.5;
  }
  return { from, a, b, to, angle, start: smallInk.scale * plate.scale, endX: w / 640, endY: h / 440 };
}

function shuttle(svg) {
  const routes = loans.map((_, i) => course(plates[svg.getAttribute('data-vl-route')], i));
  const trace = svg.querySelector('[data-vl-trace]');
  const thread = svg.querySelector('[data-vl-thread]');
  const eye = svg.querySelector('[data-vl-eye]');
  const nib = svg.querySelector('[data-vl-nib]');
  const ink = svg.querySelector('[data-vl-flight]');
  let active = -1;

  return (i, u, tracing, stroke) => {
    if (active !== i) {
      active = i;
      svg.toggleAttribute('data-vl-on', i >= 0);
      if (i < 0) {
        thread.removeAttribute('d');
        eye.removeAttribute('transform');
        nib.removeAttribute('transform');
      } else {
        eye.setAttribute('transform', `translate(${routes[i].from})`);
      }
    }
    if (i < 0 || tracing) {
      trace.removeAttribute('opacity');
      ink.removeAttribute('d');
      ink.removeAttribute('transform');
    } else {
      // Lift the thread off the page just before the two impressions coincide.
      trace.setAttribute('opacity', String(ease(clamp(Math.min(u, 1 - u) * 8))));
    }
    if (i < 0) return;
    const { from, a, b, to, angle, start, endX, endY } = routes[i];
    // Split the cubic at u, rather than assuming arc length is linear in u.
    const q = between(from, a, u);
    const mid = between(a, b, u);
    const r = between(q, mid, u);
    const head = between(r, between(mid, between(b, to, u), u), u);
    thread.setAttribute('d', `M${from}C${q} ${r} ${head}`);
    nib.setAttribute('transform', `translate(${head})`);
    if (!tracing) {
      if (ink.getAttribute('d') !== stroke) ink.setAttribute('d', stroke);
      const rotate = angle * (1 - u) - 8 * Math.sin(Math.PI * u);
      ink.setAttribute('transform', `translate(${head}) rotate(${rotate}) scale(${mix(start, endX, u)} ${mix(start, endY, u)})`);
    }
  };
}

// The host owns scheduling, sticky geometry and scroll position. In particular,
// mounting doesn't issue a speculative paint(0) before a restored paint(1).
export function mountVerseLoom(root) {
  const all = selector => Array.from(root.querySelectorAll(selector));
  const steps = all('[data-vl-step]');
  const sources = all('[data-vl-source]');
  const rows = all('[data-vl-line]');
  const strokes = rows.map(row => row.querySelector('[data-vl-ink]').getAttribute('d'));
  const routes = all('[data-vl-route]').map(shuttle);
  const total = root.querySelector('[data-vl-total]');
  const credit = root.querySelector('[data-vl-credit]');
  let progress;
  let selected = -1;
  let previous = '';
  let disposed = false;

  // The opening and closing holds breathe independently of the eleven turns.
  // Transform the whole plate, never the endpoints in isolation.
  let open, close;
  function settle(t) {
    const opening = ease(clamp((t - 0.01) / 0.10));
    const closing = ease(clamp((t - 0.90) / 0.09));
    if (open !== opening) root.style.setProperty('--vl-open', String(opening));
    if (close !== closing) root.style.setProperty('--vl-close', String(closing));
    open = opening;
    close = closing;
  }

  function render() {
    const { phase, filled, lender, u } = frame(progress ?? 1);
    const manual = selected >= 0;
    const source = manual ? origins[selected].lender : lender;
    const kept = manual && source < 0;
    const flight = !manual && source >= 0 && u > 0 && u < 1;
    const key = `${phase}/${filled}/${source}/${selected}/${flight}`;
    if (!flight && key === previous) return;
    if (key !== previous) {
      previous = key;
      root.setAttribute('data-vl-phase', String(phase));
      root.toggleAttribute('data-vl-manual', manual);
      root.toggleAttribute('data-vl-kept', kept);
      steps.forEach((step, i) => step.setAttribute('aria-hidden', String(i !== phase)));
      sources.forEach((book, i) => {
        book.toggleAttribute('data-vl-lit', i === source);
        book.toggleAttribute('data-vl-lent', i < filled);
      });
      rows.forEach((row, i) => {
        const from = origins[i].lender;
        row.toggleAttribute('data-vl-empty', from >= filled && i !== selected);
        row.toggleAttribute('data-vl-lit', manual ? i === selected : source >= 0 && from === source);
        row.setAttribute('aria-pressed', String(i === selected));
      });
      // Looking into an empty slot previews only that loan, not subsequent turns.
      const preview = manual && source >= filled;
      total.textContent = String(3 + filled + Number(preview)).padStart(2, '0');
      credit.textContent = manual ? rows[selected].getAttribute('aria-label') : '';
    }
    const moving = flight || (manual && source >= 0);
    routes.forEach(draw => draw(moving ? source : -1, manual ? 1 : u, manual, strokes[source + 2]));
  }

  const clicks = rows.map((row, i) => {
    function click() {
      selected = selected === i ? -1 : i;
      render();
    }
    row.disabled = false;
    row.addEventListener('click', click);
    return click;
  });
  root.setAttribute('data-vl-ready', '');

  function paint(t) {
    if (disposed || !Number.isFinite(t)) return;
    const next = clamp(t);
    // Reader refreshes can repeat a position with a rounding error. A director
    // seek, even to that exact position, must instead discard any lookup. The
    // host switches this class without remounting the scene.
    if (selected < 0 && next === progress) return;
    if (selected >= 0 && Math.abs(next - (progress ?? 1)) <= Number.EPSILON &&
        !root.ownerDocument?.documentElement?.classList.contains('directing')) return;
    settle(next);
    progress = next;
    selected = -1;
    render();
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    rows.forEach((row, i) => {
      row.removeEventListener('click', clicks[i]);
      row.disabled = true;
      row.removeAttribute('data-vl-empty');
      row.removeAttribute('data-vl-lit');
      row.removeAttribute('aria-pressed');
    });
    sources.forEach(book => {
      book.removeAttribute('data-vl-lent');
      book.removeAttribute('data-vl-lit');
    });
    steps.forEach(step => step.removeAttribute('aria-hidden'));
    routes.forEach(draw => draw(-1));
    total.textContent = '14';
    credit.textContent = '';
    root.style.removeProperty('--vl-open');
    root.style.removeProperty('--vl-close');
    for (const name of ['phase', 'manual', 'kept', 'ready']) root.removeAttribute(`data-vl-${name}`);
  }

  return { paint, destroy };
}
