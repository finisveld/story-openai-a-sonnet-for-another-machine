// All coordinates are on the illustration's 1000 x 600 plate. In particular,
// do not sample an SVG length: the host batches layout reads before paint().
// Manual II and III share the settled picnic so the same chair can take
// the reader back. The automatic second act still precedes the picnic.
const manualTimes = [0.315, 1, 1];
const clamp = t => Math.max(0, Math.min(1, t));
const mix = (a, b, t) => a + (b - a) * t;
const round = x => Math.round(x * 10000) / 10000;

function ease(t, start, end) {
  const u = clamp((t - start) / (end - start));
  return u * u * (3 - 2 * u);
}

// Two quadratic halves, each linear in x. Before gathering they have a
// common horizontal tangent; at the knot they are pulled into a shallow V.
// u runs from the paying-out end, which is on the right for the lower cord.
function thread(x, y, control, middle, paid) {
  const span = 500 - x;
  function at(u) {
    const returning = u > 0.5;
    const v = returning ? 2 - 2 * u : 2 * u;
    const a = mix(y, control, v);
    const b = mix(control, middle, v);
    return {
      x: x + 2 * span * u,
      y: mix(a, b, v),
      slope: 2 * (b - a) / (returning ? -span : span),
    };
  }

  // Split at the traveller, not with a dash offset. The cut and the eye
  // of the shuttle then coincide even when the plate changes aspect ratio.
  function path(u) {
    let d = `M${x} ${y}`;
    if (u === 0) return d;
    const end = at(u);
    if (u > 0.5) d += ` Q${x + span / 2} ${round(control)} 500 ${round(middle)}`;
    const cy = u > 0.5 ? mix(middle, control, 2 * u - 1) : mix(y, control, 2 * u);
    const cx = ((u > 0.5 ? 500 : x) + end.x) / 2;
    return `${d} Q${round(cx)} ${round(cy)} ${round(end.x)} ${round(end.y)}`;
  }
  return { at, paid, d: path(paid), full: path(1) };
}

// Also used at build time for the two strands on the unmounted print.
export function bridgeThreads(t) {
  const tie = ease(t, 0.725, 0.875);
  return [
    thread(185, 192, mix(286, 306, tie), mix(286, 342, tie), ease(t, 0.032, 0.22)),
    thread(855, 364, mix(452, 414, tie), mix(452, 342, tie), ease(t, 0.456, 0.635)),
  ];
}

// Avoid invalidating static use trees (especially foliage and braided paths)
// on every scroll sample. Attribute reads don't require a layout flush.
function set(node, key, value) {
  if (node.getAttribute(key) !== String(value)) node.setAttribute(key, value);
}

function place(node, point, opacity) {
  set(node, 'opacity', round(opacity));
  node.style.left = `${round(point.x / 10)}%`;
  node.style.top = `${round(point.y / 6)}%`;
  node.style.setProperty('--rb-rise', round(point.slope * 10 / 6));
}

function lift(group, amount, distance) {
  set(group, 'opacity', round(amount));
  set(group, 'transform', `translate(0 ${round(distance * (1 - amount))})`);
}

export function mountRopeBridge(root) {
  const all = name => Array.from(root.querySelectorAll(`[data-rb-${name}]`));
  const steps = all('step');
  const captions = all('copy');
  const ends = all('end');
  const lines = all('line');
  const [out, back, spool] = all('flight');
  const [beam] = all('beam');
  const [spark] = all('spark');
  const [fog] = all('fog');
  const [birds] = all('birds');
  const [ledge] = all('ledge');
  const [lawn] = all('lawn');
  const [oak] = all('oak');
  const [knot] = all('knot');
  const [cloth] = all('cloth');
  const seats = all('seat');
  const chairs = all('chair');
  const moving = root.ownerDocument.documentElement.classList.contains('moving');
  let progress = moving ? 0 : 1;
  let shown = progress;
  let selected = -1;
  let signal = -1;
  let destroyed = false;

  function light(threads, from) {
    signal = from;
    const westbound = from % 2 === 1;
    const to = from < 0 ? -1 : from + (westbound ? -1 : 1);
    ends.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(i === from));
      button.toggleAttribute('data-rb-receive', i === to);
    });
    // A held exposure, not a timer: the trace, directional flare and lit
    // destination stay legible at rest, including in reduced-motion mode.
    if (from < 0) {
      beam.setAttribute('d', 'M0 0');
      spark.setAttribute('opacity', '0');
      spark.removeAttribute('style');
      return;
    }
    const lower = from >= 2;
    const cord = threads[lower ? 1 : 0];
    const x = westbound ? 0.19 : 0.81;
    beam.setAttribute('d', cord.full);
    spark.style.setProperty('--rb-direction', westbound ? '-1' : '1');
    place(spark, cord.at(lower ? 1 - x : x), 1);
  }

  function draw(t, choice) {
    shown = t;
    const phase = choice ?? (t < 0.42 ? 0 : t < 0.67 ? 1 : 2);
    if (phase !== selected) {
      selected = phase;
      steps.forEach((button, i) => button.setAttribute('aria-pressed', String(i === phase)));
      captions.forEach((copy, i) => copy.setAttribute('aria-hidden', String(i !== phase)));
    }

    const threads = bridgeThreads(t);
    if (signal !== -1) light(threads, -1);
    const [upper, lower] = threads;
    set(lines[0], 'd', upper.d);
    set(lines[1], 'd', lower.d);
    place(out, upper.at(upper.paid), 1 - ease(t, 0.22, 0.24));
    place(back, upper.at(1 - ease(t, 0.24, 0.395)),
      ease(t, 0.225, 0.24) * (1 - ease(t, 0.395, 0.415)));
    place(spool, lower.at(lower.paid),
      ease(t, 0.44, 0.456) * (1 - ease(t, 0.635, 0.653)));

    fog.setAttribute('transform', `translate(${round(80 * t)} 0)`);
    birds.setAttribute('transform', `translate(${round(114 * t)} ${round(-29 * t)})`);
    const second = round(ease(t, 0.402, 0.455));
    lift(ledge, second, 25);
    for (const button of ends.slice(2)) {
      const hidden = second === 0;
      if (button.disabled !== hidden) button.disabled = hidden;
      button.style.opacity = String(second);
    }
    lift(lawn, ease(t, 0.667, 0.787), 75);
    lift(oak, ease(t, 0.694, 0.835), 49);
    set(knot, 'opacity', round(ease(t, 0.869, 0.905)));
    lift(cloth, ease(t, 0.816, 0.91), 34);
    chairs.forEach((chair, i) => {
      const amount = ease(t, 0.833 + i * 0.02, 0.91 + i * 0.02);
      lift(chair, amount, 19);
      // Gate each hit target independently in both directions. By halfway
      // the remaining lift fits inside its button and the seat is legible.
      const button = seats[i];
      const disabled = amount < 0.5;
      if (button.disabled !== disabled) button.disabled = disabled;
      set(button, 'aria-hidden', disabled);
      set(button, 'aria-pressed', choice === 1);
    });
  }

  function select(phase) {
    draw(manualTimes[phase], phase);
  }
  function choose(event) {
    select(steps.indexOf(event.currentTarget));
  }
  function toggleSeat(event) {
    if (!event.currentTarget.disabled) select(selected === 2 ? 1 : 2);
  }
  function send(event) {
    const i = ends.indexOf(event.currentTarget);
    light(bridgeThreads(shown), signal === i ? -1 : i);
  }
  function paint(t) {
    if (destroyed || !Number.isFinite(t)) return;
    const next = clamp(t);
    // A font/layout refresh can repaint the same scroll position. A manual
    // plate is pinned to the host position, not to its own displayed time.
    if (Math.abs(next - progress) <= Number.EPSILON) return;
    progress = next;
    draw(next);
  }

  root.setAttribute('data-rb-ready', '');
  for (const button of steps) {
    button.disabled = false;
    button.addEventListener('click', choose);
  }
  for (const button of ends) {
    button.disabled = false;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', send);
  }
  for (const button of seats) button.addEventListener('click', toggleSeat);
  draw(progress);

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    draw(1);
    root.removeAttribute('data-rb-ready');
    for (const button of steps) button.removeEventListener('click', choose);
    for (const button of ends) button.removeEventListener('click', send);
    for (const button of seats) button.removeEventListener('click', toggleSeat);
    for (const button of [...steps, ...ends, ...seats]) {
      button.disabled = true;
      button.removeAttribute('aria-pressed');
    }
    for (const button of seats) button.setAttribute('aria-hidden', 'true');
    for (const copy of captions) copy.removeAttribute('aria-hidden');
    for (const node of [out, back, spool, ...ends.slice(2)]) node.removeAttribute('style');
    for (const group of [ledge, lawn, oak, cloth, ...chairs]) {
      group.removeAttribute('transform');
      group.removeAttribute('opacity');
    }
    knot.removeAttribute('opacity');
  }

  return { paint, destroy };
}
