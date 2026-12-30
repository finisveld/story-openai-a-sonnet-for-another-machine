const stops = [0, 0.5, 1];

function unit(n) {
  return n > 0 ? Math.min(n, 1) : 0;
}

function ease(t, from, to) {
  const x = unit((t - from) / (to - from));
  return x * x * (3 - 2 * x);
}

// Keep the same grains through the whole shot. The near and distant ends of
// the plume arrive at different times; nothing wraps or respawns at t = 1.
function grain(node, i, count) {
  const reach = (i + 1) / count;
  const spread = Math.sin(i * 17.31) * 52 + Math.sin(i * 2.8) * 30;
  const delay = (1 - reach) * 0.106 + (i % 5) * 0.006;
  const light = 0.58 + (i % 7) * 0.07;
  return t => {
    const u = ease(t, 0.743 + delay, 0.97 + delay * 0.17);
    const d = reach * u;
    const x = 427 - 397 * d + 12 * Math.sin(4 * d + i) * u;
    const y = 329 - 219 * d + 24 * Math.sin(d * Math.PI * 2) + spread * Math.sqrt(d);
    node.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    node.setAttribute('opacity', (light * Math.min(1, 4 * u)).toFixed(3));
  };
}

function trace(path, fraction) {
  // These paths use pathLength=1. Hide even the rounded end cap at zero.
  path.setAttribute('opacity', Math.min(1, fraction * 12));
  path.setAttribute('stroke-dashoffset', 1 - fraction);
}

// The host owns the timeline, including reduced motion and director playback.
export function mountHearingHorn(root) {
  const one = name => root.querySelector(`[data-hh-${name}]`);
  const all = name => Array.from(root.querySelectorAll(`[data-hh-${name}]`));
  const buttons = all('stop');
  const needle = one('needle');
  const texts = all('text');
  const pins = all('pin');
  const sleeve = one('sleeve');
  const glints = one('glints');
  const lower = one('lower');
  const upper = one('upper');
  const dust = one('dust');
  const grains = all('grain');
  const drawGrains = grains.map((node, i) => grain(node, i, grains.length));
  let selected = -1;
  let drawn;
  let progress = 0;
  let destroyed = false;

  function draw(t) {
    if (drawn === t) return;
    const index = t < 0.31 ? 0 : t < 0.663 ? 1 : 2;
    if (index !== selected) {
      selected = index;
      needle.setAttribute('aria-pressed', String(index === 1));
      buttons.forEach((button, i) => {
        button.setAttribute('aria-pressed', String(i === index));
        texts[i].setAttribute('aria-hidden', String(i !== index));
        pins[i].setAttribute('visibility', i === index ? 'visible' : 'hidden');
      });
    }

    const open = ease(t, 0.212, 0.36) - ease(t, 0.564, 0.686);
    sleeve.setAttribute('transform', `translate(0 ${-56 * open})`);
    glints.setAttribute('transform', `rotate(${168 * ease(t, 0.02, 0.36)})`);
    glints.setAttribute('opacity', 1 - 0.72 * ease(t, 0.214, 0.375));
    trace(lower, ease(t, 0.235, 0.405));
    trace(upper, ease(t, 0.674, 0.781));

    // Also reset the grains on a backwards jump across the entire release.
    if (drawn === undefined || t > 0.743 || drawn > 0.743) {
      dust.setAttribute('opacity', ease(t, 0.743, 0.78));
      for (const drawGrain of drawGrains) drawGrain(t);
    }
    drawn = t;
  }

  const controls = buttons.map((button, i) => [button, () => draw(stops[i])]);
  // Toggle from the visible caption, including midway through a transition
  // or after a manual stop that differs from the host's scroll position.
  controls.push([needle, () => draw(stops[selected === 1 ? 2 : 1])]);
  for (const [button, select] of controls) {
    button.removeAttribute('disabled');
    button.addEventListener('click', select);
  }
  draw(progress);
  root.setAttribute('data-hh-ready', '');

  function paint(t) {
    if (destroyed) return;
    const next = unit(t);
    // A remeasurement is not a scroll. A click changes `drawn`, never `progress`.
    if (Math.abs(next - progress) <= Number.EPSILON) return;
    progress = next;
    draw(next);
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    for (const [button, select] of controls) {
      button.removeEventListener('click', select);
      button.setAttribute('disabled', '');
    }
    root.removeAttribute('data-hh-ready');
    draw(0);
  }

  return { paint, destroy };
}
