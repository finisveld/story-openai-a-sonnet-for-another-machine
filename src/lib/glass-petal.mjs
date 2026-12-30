// One pitch: a half-hold on either side of a fade / slide / fade.
// Extend the two ends of the trip so even the first and last get a full hold.
const halfHold = .26;
const release = halfHold + .08;

// Fuse sRGB luma and its window into one matrix row. Rounding Y to an
// intermediate byte first would discard detail in strokes only 3 levels apart.
function exposure(low, high, strength) {
  const row = [.299 * 255, .587 * 255, .114 * 255, 0, -low]
    .map(x => (x / (high - low)).toFixed(6)).join(' ');
  return { matrix: `${row}  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0`, strength };
}

const exposures = [
  exposure(27, 38, .83),
  exposure(27, 43, .74),
  exposure(30, 80, .58),
  exposure(30, 80, .49),
];
const ordinary = exposure(0, 255, 0);

function ease(t) {
  const s = Math.max(0, Math.min(1, t));
  return s * s * (3 - 2 * s);
}

export function mountGlassPetal(root) {
  const plate = root.querySelector('.gp-plate');
  const pick = root.querySelector('.gp-pick');
  const loupe = root.querySelector('.gp-loupe');
  const crop = root.querySelector('.gp-crop');
  const light = root.querySelector('.gp-window');
  const mix = root.querySelector('.gp-mix');
  const entry = root.querySelector('.gp-entry');
  const glyph = root.querySelector('.gp-glyph');
  const count = root.querySelector('.gp-count');
  const buttons = Array.from(root.querySelectorAll('button.gp-letter'));
  const stops = buttons.map(({ dataset, title }) => ({
    x: Number(dataset.x), y: Number(dataset.y),
    cx: Number(dataset.cx), cy: Number(dataset.cy),
    u: Number(dataset.u), v: Number(dataset.v),
    letter: dataset.glyph, tint: dataset.tint, note: title,
  }));
  const last = stops.length - 1;
  let selected = -1;
  let parked = -1;
  let lastStrength;

  function show(position) {
    const i = Math.round(position);
    const { matrix, strength } = exposures[i] ?? ordinary;
    const distance = Math.abs(position - i);
    const still = distance <= release;
    // Change the transcription only under zero opacity. It starts returning
    // after the glass has arrived, including when scrubbing backwards.
    entry.style.opacity = String(1 - ease((distance - halfHold) / (release - halfHold)));
    if (i !== selected) {
      selected = i;
      buttons.forEach((button, j) => button.setAttribute('aria-pressed', String(i === j)));
      glyph.textContent = stops[i].letter;
      count.textContent = stops[i].note;
      entry.dataset.tint = stops[i].tint;
      light.setAttribute('values', matrix);
    }
    if (still && parked === i) return;
    parked = still ? i : -1;

    // Keep the full exposure while parked, then fade to the ordinary wash
    // before crossing brighter paint. Change windows only at zero weight.
    const amount = strength * (1 - ease((distance - release) / .12));
    if (amount !== lastStrength) {
      mix.setAttribute('k2', amount.toFixed(6));
      mix.setAttribute('k3', (1 - amount).toFixed(6));
      lastStrength = amount;
    }

    const left = Math.floor(position);
    const a = stops[left];
    const b = stops[Math.ceil(position)];
    const s = ease((position - left - release) / (1 - 2 * release));
    // A slight inward bow on long pushes. The brass shoe and the optical
    // centre share the same curve, always inside their respective bounds.
    const bow = .2 * s * (1 - s) * Math.hypot(b.cx - a.cx, b.cy - a.cy) / 860;
    const along = key => (a[key] * (1 - s) + b[key] * s) * (1 - bow) + 550 * bow;
    loupe.setAttribute('transform', `translate(${along('cx')} ${along('cy')})`);
    crop.setAttribute('x', String(-along('u')));
    crop.setAttribute('y', String(-along('v')));
  }

  function choose(event) {
    show(buttons.indexOf(event.currentTarget));
  }

  function nearest(event) {
    // Measure the unframed 1100 square, not the SVG including its mount.
    const box = pick.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = 1100 * (event.clientX - box.left) / box.width;
    const y = 1100 * (event.clientY - box.top) / box.height;
    let best = Infinity;
    let winner = 0;
    stops.forEach((point, i) => {
      const d = (x - point.x) ** 2 + (y - point.y) ** 2;
      if (d < best) {
        best = d;
        winner = i;
      }
    });
    show(winner);
  }

  plate.addEventListener('click', nearest);
  buttons.forEach(button => button.addEventListener('click', choose));
  return {
    paint(t) {
      // The driver suppresses stationary follow calls after a click. Every
      // paint it actually delivers must reclaim the pose, even at the same t.
      show(Math.max(0, Math.min(last, t * (last + 2 * halfHold) - halfHold)));
    },
    destroy() {
      plate.removeEventListener('click', nearest);
      buttons.forEach(button => button.removeEventListener('click', choose));
    },
  };
}
