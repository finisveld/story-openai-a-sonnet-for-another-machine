const stops = [.09, .55, 1];
const turn = .57;
const tau = 2 * Math.PI;

function phase(t, start = 0, end = 1) {
  return Math.max(0, Math.min(1, (t - start) / (end - start)));
}

function ease(u) {
  return u * u * (3 - 2 * u);
}

// The two arcs share their endpoints and have zero speed at both windows.
// The goose turns during the pause on the far bank, with its wing folded.
function pose(t) {
  const out = phase(t, .11, .49);
  const back = phase(t, .59, .97);
  const returning = t >= turn;
  const across = ease(out) - ease(back);
  const arch = 4 * across * (1 - across);
  const x = 23 + 52 * across;
  const y = 53 - 12 * across - (returning ? 10.5 : 15) * arch;

  // A quicker lift and landing, a longer stroke over open water. Use the
  // leg's progress, not a clock or the sign of the latest scroll delta.
  const leg = returning ? back : out;
  const spread = ease(phase(leg, 0, .16)) * (1 - ease(phase(leg, .78, 1)));
  const cycle = tau * leg;
  const angle = spread * (5 + 15 * Math.sin(3 * cycle + .68 * Math.sin(cycle)));

  return {
    bird: `translate(${x}%, ${y}%)`,
    wing: `rotate(${angle}deg)`,
    facing: returning ? 'scaleX(-1)' : 'scaleX(1)',
    home: .9 - .46 * across + .1 * ease(back),
    twin: .4 + .56 * across,
    reach: .22 + arch * (.56 + .08 * Math.cos(2 * cycle)),
  };
}

function keyframes(part, frames, from, to) {
  const { name, property } = part;
  if (name !== 'facing') return frames.map(frame => ({ [property]: frame[name] }));

  const first = { transform: frames[0].facing };
  const last = { transform: frames.at(-1).facing };
  if (first.transform === last.transform) return [first, last];
  // Duplicate the offset so a mirror change never squeezes the bird to zero.
  const offset = (turn - from) / (to - from);
  return [first, { ...first, offset }, { ...last, offset }, last];
}

export function mountReturnPost(root) {
  const caption = root.querySelector('.rp-caption');
  const tags = [...root.querySelectorAll('.rp-tag')];
  const notes = [...root.querySelectorAll('.rp-note')];
  const parts = Array.from(root.querySelectorAll('[data-rp]'), node => {
    const name = node.dataset.rp;
    const property = ['bird', 'wing', 'facing'].includes(name) ? 'transform' : 'opacity';
    return { node, name, property, original: node.style[property] };
  });
  const targets = new Map(tags.map((tag, i) => [tag, stops[i]]));
  for (const pick of root.querySelectorAll('[data-rp-pick]')) {
    targets.set(pick, stops[pick.dataset.rpPick]);
  }
  const doc = root.ownerDocument;
  let current = 1;
  let selected = -1;
  let flight;

  function cancel() {
    if (!flight) return;
    for (const animation of flight.animations) animation.cancel();
    flight = undefined;
  }

  function paint(t) {
    // Even a repeated director frame must take over an in-flight choice.
    cancel();
    current = phase(t);
    const frame = pose(current);
    for (const { node, name, property } of parts) node.style[property] = frame[name];

    const focus = current < .313 ? 0 : current < .672 ? 1 : 2;
    if (focus === selected) return;
    selected = focus;
    tags.forEach((tag, i) => {
      tag.setAttribute('aria-pressed', String(i === focus));
      notes[i].setAttribute('aria-hidden', String(i !== focus));
    });
  }

  // Native clicks on the picture and on the tags both reach the shared driver.
  function choose(event) {
    const to = targets.get(event.currentTarget);
    let from = current;
    if (flight) {
      const elapsed = flight.animations[0].currentTime ?? 0;
      if (elapsed < flight.duration) {
        from = flight.from + (current - flight.from) * phase(elapsed, 0, flight.duration);
      }
    }
    paint(to);
    const flags = doc.documentElement.classList;
    if (from === to || flags.contains('recording') || flags.contains('directing') ||
        doc.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
        !parts.every(({ node }) => typeof node.animate === 'function')) return;

    const duration = 2200 * Math.abs(to - from);
    const count = Math.max(2, Math.ceil(duration / 16));
    const frames = Array.from({ length: count + 1 }, (_, i) => pose(from + (to - from) * (i / count)));
    const animations = parts.map(part => part.node.animate(keyframes(part, frames, from, to), duration));
    flight = { from, duration, animations };
  }

  caption.setAttribute('data-ready', '');
  for (const tag of tags) tag.disabled = false;
  for (const target of targets.keys()) target.addEventListener('click', choose);
  paint(1);

  return {
    paint,
    destroy() {
      cancel();
      for (const target of targets.keys()) target.removeEventListener('click', choose);
      tags.forEach((tag, i) => {
        tag.disabled = true;
        tag.removeAttribute('aria-pressed');
        notes[i].removeAttribute('aria-hidden');
      });
      caption.removeAttribute('data-ready');
      for (const { node, property, original } of parts) {
        if (original == null || original === '') node.style.removeProperty(property);
        else node.style[property] = original;
      }
    },
  };
}
