// The pauses are also the three views available without motion.
const rests = [0.26, 0.60, 1];
const strikes = [0.162, 0.41, 0.758];
const clamp = n => Math.max(0, Math.min(1, n));
const mix = (a, b, u) => a + (b - a) * u;
const round = n => Math.round(n * 1000) / 1000;
const rotate = angle => `rotate(${round(angle)})`;
const pose = (x, y, angle = 0, scale = 1) =>
  `translate(${round(x)} ${round(y)}) ${rotate(angle)} scale(${round(scale)})`;

function ease(t, a, b) {
  const u = clamp((t - a) / (b - a));
  return u * u * (3 - 2 * u);
}

// Three passes over the manuscript. The pen lifts on each return journey.
function writing(t) {
  const runs = [0, 1, 2].map(i => ease(t, 0.012 + i * 0.05, 0.048 + i * 0.05));
  const row = Math.min(2, Math.max(0, Math.floor((t - 0.012) / 0.05)));
  const lift = row === 2 ? 0 : ease(t, 0.048 + row * 0.05, 0.062 + row * 0.05);
  const x = -32 + (row === 2 ? 115 : 164) * runs[row] * (1 - lift);
  const y = -59 + 31 * (row + lift) - 18 * Math.sin(Math.PI * lift);
  return { runs, x, y };
}

// A rack raises the shoe, brings it down, and clears the paper before it flies.
// The link has fixed length: from the axle (855,420) to (735,445) on contact.
function stroke(t, hit) {
  return -93 * ease(t, hit - 0.106, hit - 0.042)
    + (23 + contact) * ease(t, hit - 0.04, hit)
    - (23 + contact) * ease(t, hit + 0.012, hit + 0.04)
    + 93 * ease(t, hit + 0.04, hit + 0.088);
}
const contact = Math.atan2(25, 120) * 180 / Math.PI;
const link = Math.hypot(120, 25);
// At the bearing between the two centres, align a tooth with a gap.
// The 10-tooth pinion turns twice as far as the 20-tooth wheel.
const pinionRest = 3 * Math.atan2(42, 62) * 180 / Math.PI - 90;

// Shared by Astro (the finished, unenhanced plate) and the host. No accumulated
// transforms, elapsed time, viewport measurements or previous frame required.
export function inkDeskFrame(progress) {
  const t = clamp(progress);
  const turn = (a, b) => ease(t, a, b);
  const settle = turn(0.16, 0.245);
  const feed = turn(0.636, 0.724);
  const file = turn(0.839, 0.946);
  const mail = turn(0.287, 0.384);
  const pin = turn(0.491, 0.563);
  const dip = turn(0.154, 0.239);
  const pen = writing(t);
  const marks = strikes.map(hit => t >= hit);
  const swing = 70 + stroke(t, strikes[1]) + stroke(t, strikes[2]);
  const theta = swing * Math.PI / 180;
  const gear = (70 - swing) * 1.5 + 36 * (pin + file);

  const ax = 556 - 68 * settle + 162 * feed - 132 * file;
  const ay = 462 + 4 * settle - 40 * feed - 242 * file - 31 * Math.sin(Math.PI * file);
  const tilt = -5 - 2 * settle + 7 * feed - 3 * file + 9 * Math.sin(Math.PI * file);
  const radians = tilt * Math.PI / 180;
  const tipX = ax + pen.x * Math.cos(radians) - pen.y * Math.sin(radians);
  const tipY = ay + pen.x * Math.sin(radians) + pen.y * Math.cos(radians);

  // Only the bottle and mailbox move in narrower compositions. CSS supplies
  // those two offsets, continuously weighted to zero at the writing/press bed.
  return {
    page: t < 0.287 ? 0 : t < 0.636 ? 1 : 2,
    marks,
    offsets: { '--ink-dip': round(dip), '--ink-mail': round(1 - mail) },
    parts: {
      original: { transform: pose(ax, ay, tilt, 1 - 0.21 * file) },
      line1: { 'stroke-dashoffset': round(1 - pen.runs[0]) },
      line2: { 'stroke-dashoffset': round(1 - pen.runs[1]) },
      line3: { 'stroke-dashoffset': round(1 - pen.runs[2]) },
      drafted: { opacity: round(turn(strikes[0], 0.181)) },
      published: { opacity: +marks[2] },
      pinA: { opacity: round(turn(0.93, 0.951)) },
      quill: {
        transform: pose(mix(tipX, 246, dip), mix(tipY, 412, dip) - 109 * Math.sin(Math.PI * dip),
          mix(32 + 0.045 * pen.x, 8, dip), 1 - 0.16 * dip),
      },
      flap: { transform: `scale(1 ${round(1 - 0.85 * (turn(0.269, 0.302) - turn(0.334, 0.38)))})` },
      second: {
        opacity: round(turn(0.287, 0.299)),
        transform: pose(mix(1006, 735, mail) + 4 * pin - 27 * Math.sin(pin * Math.PI),
          mix(200, 442, mail) - 271 * pin - 42 * Math.sin(mail * Math.PI),
          6 * pin + 14 * Math.sin(mail * Math.PI) - 9 * Math.sin(pin * Math.PI),
          0.16 + 0.84 * mail - 0.16 * pin),
      },
      firstPost: { opacity: +marks[1] },
      pinB: { opacity: round(turn(0.55, 0.57)) },
      crank: { transform: rotate(-swing) },
      wheel: { transform: rotate(gear) },
      pinion: { transform: rotate(pinionRest - gear * 2) },
      shoe: { transform: pose(855 - link * Math.cos(theta), 420 + link * Math.sin(theta)) },
    },
  };
}

export function mountInkDesk(root) {
  const plate = root.querySelector('[data-ink-plate]');
  const parts = Array.from(root.querySelectorAll('[data-ink-part]'), node =>
    [node.getAttribute('data-ink-part'), node]);
  const pages = root.querySelectorAll('[data-ink-page]');
  const buttons = Array.from(root.querySelectorAll('[data-ink-stop]'));
  // Pointer shortcuts only: the original buttons remain the keyboard and AT controls.
  const entries = [...buttons, ...root.querySelectorAll('[data-ink-read]')];
  let previous;
  // Only paint advances the return position. A selected stop is independent
  // of the automatic caption, even when both refer to the same page.
  let host;
  let selected = null;
  let disposed = false;

  function show(t) {
    const next = inkDeskFrame(t);
    for (const [name, node] of parts) {
      for (const [attr, value] of Object.entries(next.parts[name])) {
        if (previous?.parts[name][attr] !== value) node.setAttribute(attr, String(value));
      }
    }
    for (const [name, value] of Object.entries(next.offsets)) {
      if (previous?.offsets[name] !== value) plate.style.setProperty(name, String(value));
    }
    buttons.forEach((button, i) => {
      if (previous?.page !== next.page) {
        button.setAttribute('aria-pressed', String(next.page === i));
        pages[i].setAttribute('aria-hidden', String(next.page !== i));
      }
      if (previous?.marks[i] !== next.marks[i]) button.toggleAttribute('data-imprinted', next.marks[i]);
    });
    previous = next;
  }

  function revisit({ currentTarget }) {
    const shortcut = currentTarget.getAttribute('data-ink-read');
    // A click can also be dispatched directly, bypassing SVG hit testing. Use
    // the opacity actually rendered (including the sheet), not the host time:
    // a manual revisit may have hidden an impression since the last paint.
    if (shortcut !== null && currentTarget.closest('[opacity="0"]')) return;
    const stop = shortcut === null ? buttons.indexOf(currentTarget) : Number(shortcut);
    selected = selected === stop ? null : stop;
    show(selected === null ? (host ?? 1) : rests[selected]);
  }

  // Keep the engraved still until the host supplies its first real position.
  show(1);
  entries.forEach(entry => entry.addEventListener('click', revisit));
  root.setAttribute('data-ink-live', '');

  return {
    paint(value) {
      if (disposed || !Number.isFinite(value)) return;
      const t = clamp(value);
      // Reflow/font notifications from follow() are not new scroll positions.
      if (t === host || (selected !== null && host !== undefined && Math.abs(t - host) <= Number.EPSILON)) return;
      const first = host === undefined;
      host = t;
      if (first && selected !== null) return;
      selected = null;
      show(t);
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      selected = null;
      host = undefined;
      entries.forEach(entry => entry.removeEventListener('click', revisit));
      root.removeAttribute('data-ink-live');
      show(1);
      buttons.forEach(button => {
        button.removeAttribute('aria-pressed');
        button.removeAttribute('data-imprinted');
      });
      for (const page of pages) page.removeAttribute('aria-hidden');
      for (const name of Object.keys(previous.offsets)) plate.style.removeProperty(name);
    },
  };
}
