const clamp = t => Math.max(0, Math.min(1, t));

function ease(t) {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
}

// x counts beats, not frames. Only the seven internal boundaries trip the escapement.
function escapement(x) {
  const edge = Math.round(x);
  if (edge === 0 || edge === 8) return { step: edge ? 7 : 0, pull: 0 };
  const step = edge - 1 + ease((x - edge + 0.18) / 0.36);
  const pull = 1 - ease(Math.abs(x - edge) / 0.28);
  return { step, pull };
}

export function mountFableDial(root) {
  const part = name => root.querySelector(`[data-fd-${name}]`);
  const parts = name => Array.from(root.querySelectorAll(`[data-fd-${name}]`));
  const cells = parts('beat');
  const hub = part('hub');
  const controls = [...cells, hub];
  const chapters = parts('chapter');
  const papers = parts('paper');
  const scripts = parts('script');
  const ordinal = part('ordinal');
  const signal = part('signal');
  const icon = part('icon');
  const glyphs = cells.map(cell => cell.querySelector('use').getAttribute('href'));
  const wheel = part('wheel');
  const pendulum = part('pendulum');
  const rope = part('rope');
  const pen = part('pen');
  let current = -1;
  let lastProgress;
  let destroyed = false;

  function select(index) {
    if (index === current) return;
    current = index;
    cells.forEach((cell, i) => {
      cell.dataset.state = i < index ? 'past' : i === index ? 'now' : 'waiting';
      cell.setAttribute('aria-pressed', String(i === index));
    });
    const chapter = index === 0 ? 0 : index === 7 ? 2 : 1;
    chapters.forEach((page, i) => page.setAttribute('aria-hidden', String(i !== chapter)));
    const letter = Math.floor(index / 2);
    papers.forEach((paper, i) => {
      paper.setAttribute('visibility', i === letter ? 'visible' : 'hidden');
      paper.removeAttribute('transform');
      scripts[i].removeAttribute('stroke-dashoffset');
    });
    pen.setAttribute('visibility', index % 2 ? 'visible' : 'hidden');
    pen.removeAttribute('transform');
    ordinal.textContent = String(index + 1).padStart(2, '0');
    signal.textContent = cells[index].dataset.signal;
    icon.setAttribute('href', glyphs[index]);
  }

  function write(letter, phase) {
    const written = ease((phase - 0.06) / 0.64);
    const next = papers[letter + 1];
    const change = next ? ease((phase - 0.73) / 0.27) : 0;
    scripts[letter].setAttribute('stroke-dashoffset', String(100 * (1 - written)));
    pen.setAttribute('transform', `translate(${116 * written - 58} ${16 * change - 14}) scale(${0.76 * (1 - change)})`);
    // The following sheet rises in front before the old one leaves. Never wrap IV to I.
    if (next) {
      papers[letter].setAttribute('transform', `translate(0 ${16 * change})`);
      next.setAttribute('visibility', change > 0 ? 'visible' : 'hidden');
      next.setAttribute('transform', `translate(0 ${128 * (1 - change)}) rotate(${4 * (1 - change)})`);
    }
  }

  function render(x) {
    const index = Math.min(7, Math.floor(x));
    select(index);
    const { step, pull } = escapement(x);
    const swing = -9 * Math.cos(Math.PI * x);
    wheel.setAttribute('transform', `rotate(${22.5 + 45 * step})`);
    pendulum.setAttribute('transform', `rotate(${swing} 400 408)`);
    rope.setAttribute('transform', `translate(113 ${28 * pull})`);
    if (index % 2) write(Math.floor(index / 2), x - index);
  }

  function paint(t) {
    if (destroyed || !Number.isFinite(t)) return;
    const progress = clamp(t);
    // Resize/font/visibility measurements may repeat the last scroll sample after a click.
    if (progress === lastProgress) return;
    lastProgress = progress;
    render(8 * progress);
  }

  function choose({ currentTarget }) {
    const index = currentTarget === hub ? (current + 1) % cells.length : cells.indexOf(currentTarget);
    // Park after the ink dries, before the pull. Don't move the host's scroll coordinate.
    render(index + 0.71);
  }

  paint(0);
  controls.forEach(button => {
    button.disabled = false;
    button.addEventListener('click', choose);
  });
  root.setAttribute('data-fd-live', '');

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    root.removeAttribute('data-fd-live');
    controls.forEach(button => {
      button.removeEventListener('click', choose);
      button.disabled = true;
    });
    render(0);
  }

  return { paint, destroy };
}
