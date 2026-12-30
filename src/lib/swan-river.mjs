// A seek, not a simulation. All the impressions of the bird share one carriage;
// the table meets it at (804,455), at the end of the camera move.
const marks = [0, 0.5, 1];
const clamp = t => Math.min(1, Math.max(0, t));
function ease(t, from, to) {
  const u = clamp((t - from) / (to - from));
  return u * u * (3 - 2 * u);
}

export function mountSwanRiver(root) {
  const layers = new Map();
  for (const node of root.querySelectorAll('[data-sr]')) {
    const key = node.getAttribute('data-sr');
    if (!layers.has(key)) layers.set(key, []);
    layers.get(key).push(node);
  }
  const captions = [...root.querySelectorAll('[data-sr-caption]')];
  const seals = [...root.querySelectorAll('[data-sr-seal]')];
  const previous = new Map();
  function set(key, attr, value) {
    if (previous.get(key) === value) return;
    previous.set(key, value);
    for (const node of layers.get(key)) node.setAttribute(attr, value);
  }
  const fade = (key, alpha) => set(key, 'opacity', alpha);
  const move = (key, transform) => set(key, 'transform', transform);

  let chapter = -1;
  let drawn;
  let host = 0;
  let pinned = false;
  let disposed = false;

  function render(t) {
    if (drawn === t) return;
    drawn = t;
    const push = ease(t, 0.025, 0.965);
    const glide = ease(t, 0.025, 0.565);
    const x = 714 + 90 * glide;
    const y = 536 - 81 * push;
    const scale = 0.88 + 0.27 * push;
    move('distance', `translate(760 432) scale(${1 + 0.1 * push}) translate(-760 -432)`);
    move('water', `translate(${-115 * push} 0)`);
    move('rushes', `translate(${-140 * push} ${60 * push})`);
    move('sedges', `translate(${115 * push} ${54 * push})`);
    move('bird', `translate(${x} ${y}) scale(${scale}) translate(-340 -212)`);
    move('rings', `translate(315 415) scale(${1 + 0.22 * glide} ${1 + 0.53 * glide}) translate(-315 -415)`);
    move('table', `translate(804 ${y}) scale(${scale / 1.15}) translate(-804 -455)`);

    // The thread appears in the waves before the riverbank disappears. Never
    // cross-fade the silhouette: lay metal and a moving glint inside its cuts.
    fade('lace', ease(t, 0.32, 0.68));
    fade('room', ease(t, 0.45, 0.8));
    fade('wild', 1 - ease(t, 0.4, 0.73));
    fade('silver', ease(t, 0.31, 0.65));
    fade('foot', ease(t, 0.5, 0.75));
    fade('setting', ease(t, 0.53, 0.82));
    move('glint', `translate(${990 * ease(t, 0.38, 0.92)} 0)`);

    const next = t < 0.33 ? 0 : t < 0.67 ? 1 : 2;
    if (next !== chapter) {
      chapter = next;
      captions.forEach((caption, i) => { caption.hidden = i !== chapter; });
      seals.forEach((seal, i) => seal.setAttribute('aria-pressed', String(i === chapter)));
    }
  }

  function select(event) {
    if (disposed) return;
    pinned = true;
    render(marks[seals.indexOf(event.currentTarget)]);
  }

  function paint(t) {
    if (disposed || !Number.isFinite(t)) return;
    const position = clamp(t);
    // follow() may send the same position again on font load, resize or entry.
    // Keep the original anchor, not a rolling tolerance on consecutive frames.
    if (pinned && Math.abs(position - host) < 1e-9) return;
    pinned = false;
    host = position;
    render(position);
  }

  render(0);
  for (const seal of seals) {
    seal.addEventListener('click', select);
    seal.disabled = false;
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    for (const seal of seals) {
      seal.removeEventListener('click', select);
      seal.disabled = true;
    }
    seals.length = 0;
    captions.length = 0;
    layers.clear();
    previous.clear();
  }
  return { paint, destroy };
}
