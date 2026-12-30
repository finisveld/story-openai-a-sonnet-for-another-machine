// The plate and the player share one set of coordinates, in 960 x 800 plate units.
// The fourth stop is the dispatch of the two incoming tapes, not another message.
const rests = [0.18, 0.425, 0.755, 1];
const clamp = n => Math.max(0, Math.min(1, n));
const round = n => Math.round(n * 1000) / 1000;
const mix = (a, b, f) => a + (b - a) * f;
const translate = (x, y) => `translate(${round(x)} ${round(y)})`;
const rotate = angle => `rotate(${round(angle)})`;

function ease(t, start, end) {
  const u = clamp((t - start) / (end - start));
  return u * u * (3 - 2 * u);
}

// Leave a fixed measure for the proof character, even on a very short line.
export function nightDeskCell(en, line, index, length) {
  if (line === 2 && index === length - 1) return 565;
  return 145 + (en ? 19 : 35) * index;
}

export function nightDeskFrame(t, lengths, en) {
  const feed = ease(t, 0.21, 0.294);
  const returnFeed = ease(t, 0.45, 0.54);
  const proof = ease(t, 0.673, 0.744);
  const gather = ease(t, 0.764, 0.836);
  const insert = ease(t, 0.843, 0.918);
  const post = ease(t, 0.922, 0.985);
  const pin = ease(t, 0.972, 0.995);
  const stop = t < 0.25 ? 0 : t < 0.495 ? 1 : t < 0.84 ? 2 : 3;
  const page = Math.min(stop, 2);

  // Count impressions, not frames. The last strike has its own dwell.
  const prefix = Math.max(0, lengths[2] - 1);
  const type = [
    lengths[0] * clamp((t - 0.014) / 0.136),
    lengths[1] * clamp((t - 0.295) / 0.108),
    prefix * clamp((t - 0.54) / 0.097) + (lengths[2] ? ease(t, 0.639, 0.667) : 0),
  ];
  const counts = type.map(n => Math.floor(n + 1e-9));
  const current = type[page];
  const index = Math.max(0, Math.ceil(current) - 1);
  const cell = i => nightDeskCell(en, page, i, lengths[page]);
  const travel = ease(current - index, 0, 0.65);
  const carriage = mix(cell(Math.max(0, index - 1)), cell(index), travel);
  const strike = Math.max(0, 1 - 5 * Math.abs(current - index - 0.8));
  const changing = Math.max(4 * feed * (1 - feed), 4 * returnFeed * (1 - returnFeed));

  // In the dispatch group only 0 and 2 travel with the pocket. Its front lip
  // occludes both lower edges once inserted. The reply stays on the rack.
  const mailY = mix(1020, 552, ease(t, 0.762, 0.84)) - 56 * post;
  const down = 208 * insert - 56 * post;
  const shift = (from, to) => mix(from, to, gather);
  const tilt = `rotate(${round(-3 * post)} 380 550)`;
  const tape = (x, y, angle) => ({ transform: `${tilt} ${translate(x, y)} ${rotate(angle)}` });
  const pocket = { transform: `${tilt} ${translate(45, mailY)}` };
  const parts = {
    aperture: { height: round(mix(424, 800, ease(t, 0.74, 0.76))) },
    platen: { transform: `rotate(${round(120 * (feed + returnFeed))} 75 386)` },
    carriage: {
      transform: translate(121 + carriage, 422 - strike * 12),
      opacity: round((1 - ease(t, 0.672, 0.702)) * clamp(1 - changing * 2)),
    },
    lower: { transform: translate(0, 115 * (1 - post)), opacity: round(post) },
    back: pocket,
    front: pocket,
    pin: { transform: `${translate(332, -136 - 22 * (1 - pin))} scale(${round(1.35 - 0.35 * pin)})`, opacity: round(pin) },
    first: tape(shift(121 - 51 * feed + 4 * returnFeed, 61),
      shift(324 - 111 * feed - 64 * returnFeed, 264) + down, shift(-3 * feed + returnFeed, -1)),
    reply: {
      transform: `${translate(121 + 25 * returnFeed + 114 * gather, 426 - 102 * feed - 106 * returnFeed - 77 * gather)} ${rotate(1.15 * returnFeed + 2.5 * gather)}`,
      opacity: round(1 - 0.22 * gather),
    },
    third: tape(shift(121, 73), shift(426 - 102 * returnFeed, 335) + down, 0.5 * gather),
    lens: {
      transform: `${translate(686 + 56 * gather, 373 - 60 * gather)} scale(${round(0.25 + 0.75 * proof)})`,
      opacity: round(ease(t, 0.673, 0.695)),
    },
  };
  return { stop, page, counts, parts };
}

export function mountNightDesk(root) {
  const all = selector => Array.from(root.querySelectorAll(selector));
  const parts = all('[data-nd-part]');
  const tapes = [0, 1, 2].map(i => all(`[data-nd-ink="${i}"]`));
  const lengths = tapes.map(tape => tape.length);
  const en = root.getAttribute('lang') === 'en';
  const pages = all('[data-nd-page]');
  const times = all('[data-nd-time]');
  const buttons = all('[data-nd-read]');
  const advance = root.querySelector('[data-nd-advance]');
  const papers = all('[data-nd-paper]');
  const plate = papers[0]?.ownerSVGElement;
  let progress = null;
  let current;
  let disposed = false;

  function render(t) {
    const frame = nightDeskFrame(t, lengths, en);
    for (const node of parts) {
      const name = node.getAttribute('data-nd-part');
      for (const [key, value] of Object.entries(frame.parts[name])) {
        if (current?.parts[name][key] !== value) node.setAttribute(key, String(value));
      }
    }
    tapes.forEach((tape, line) => {
      const was = current?.counts[line] ?? tape.length;
      const now = frame.counts[line];
      for (let i = Math.min(was, now); i < Math.max(was, now); i++) {
        if (i < now) tape[i].removeAttribute('visibility');
        else tape[i].setAttribute('visibility', 'hidden');
      }
    });
    if (current?.page !== frame.page) {
      pages.forEach((node, i) => node.setAttribute('aria-hidden', String(i !== frame.page)));
      buttons.forEach((node, i) => node.setAttribute('aria-pressed', String(i === frame.page)));
    }
    if (current?.stop !== frame.stop) {
      times.forEach((node, i) => node.setAttribute('aria-hidden', String(i !== frame.stop)));
    }
    current = frame;
  }

  function beneathAdvance({ detail, clientX, clientY }) {
    // Keyboard/AT activation always advances. Let the browser resolve the actual
    // SVG transforms, clip paths and paint order only on a positional click.
    if (!detail || !plate) return;
    return root.ownerDocument.elementsFromPoint?.(clientX, clientY)
      .find(node => node.ownerSVGElement === plate);
  }

  function read(event) {
    if (disposed) return;
    const target = event.currentTarget;
    const index = buttons.indexOf(target);
    if (index >= 0) return render(rests[index]);

    // An exposed edge can extend outside the inset advance button. In either
    // case stop at the FIRST surface: even unprinted stock covers older paper.
    const surface = target === advance ? beneathAdvance(event) : target;
    const line = surface?.getAttribute('data-nd-paper');
    if (line != null && current.counts[line] > 0) return render(rests[line]);
    if (target === advance) render(rests[(current.stop + 1) % rests.length]);
  }

  // Retain the composed, printed end plate until the host supplies a position.
  render(1);
  const controls = [...buttons, advance];
  const targets = [...controls, ...papers];
  controls.forEach(node => { node.disabled = false; });
  targets.forEach(node => node.addEventListener('click', read));
  root.setAttribute('data-nd-live', '');

  return {
    paint(t) {
      // follow() can repaint for a font load or resize without moving the reader.
      // Compare to the host's last sample, never to a manually chosen rest.
      const next = Number.isFinite(t) ? clamp(t) : 0;
      if (disposed || progress === next) return;
      progress = next;
      render(next);
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      targets.forEach(node => node.removeEventListener('click', read));
      controls.forEach(node => { node.disabled = true; });
      render(1);
      root.removeAttribute('data-nd-live');
      buttons.forEach(node => node.removeAttribute('aria-pressed'));
      for (const node of [...pages, ...times]) node.removeAttribute('aria-hidden');
    },
  };
}
