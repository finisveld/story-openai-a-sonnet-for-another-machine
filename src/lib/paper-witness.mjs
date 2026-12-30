// The measurements are fractions of one unfolded sheet, not screen pixels.
const stops = [.555, .795, 1];
const duration = 460;

function ease(t, a, b) {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

// Project a hinged leaf onto the desk. Only its outward-facing side is
// painted; in particular the typeset face never passes through a reflection.
function hinge(turn) {
  const y = Math.cos(turn * Math.PI);
  return [Math.max(0, y), Math.max(0, -y), Math.sin(turn * Math.PI)];
}

function frame(t) {
  const lift = ease(t, .096, .236);
  const exit = ease(t, .216, .338);
  const settle = ease(t, .225, .405);
  const approach = ease(t, .402, .535);
  const cross = ease(t, .595, .761);
  const retreat = ease(t, .829, .972);
  const close = approach - retreat;
  const direction = 1 - 2 * cross;
  const light = ease(t, .612, .757) - .48 * retreat;
  return {
    selected: close < .5 ? 2 : cross < .5 ? 0 : 1,
    pose: {
      bank: -5 + 7 * lift - 2 * settle - .65 * close * direction,
      // At full magnification the date rule (19%) lands just below the tabs.
      scale: .837 + .163 * settle + .52 * close,
      x: 24 * direction * close,
      y: -26 + 8 * ease(t, .025, .114) - 30 * lift + 48 * settle - 1.9 * close,
      mailY: 62 * lift + 109 * exit,
      mailR: 4 * lift + 5 * exit,
      mail: 1 - ease(t, .289, .338),
      flap: ease(t, .018, .115),
      fold: ease(t, .252, .396),
      heat: .2 + .8 * light,
      focus: close,
      coda: ease(t, .925, .987),
    },
  };
}

function styles(pose) {
  const [lid, lining, lip] = hinge(pose.flap);
  const [verso, face, edge] = hinge(pose.fold);
  return {
    '--pw-bank': `${pose.bank}deg`,
    '--pw-scale': pose.scale,
    '--pw-x': `${pose.x}%`,
    '--pw-y': `${pose.y}%`,
    '--pw-mail-y': `${pose.mailY}%`,
    '--pw-mail-r': `${pose.mailR}deg`,
    '--pw-mail': pose.mail,
    '--pw-lid': lid,
    '--pw-lining': lining,
    '--pw-lip': `${-3 * lip}deg`,
    '--pw-verso': verso,
    '--pw-face': face,
    '--pw-curl': `${4.5 * edge}deg`,
    '--pw-shadow': edge,
    '--pw-heat': pose.heat,
    '--pw-focus': pose.focus,
    '--pw-coda': pose.coda,
  };
}

export function mountPaperWitness(root) {
  const page = root.querySelector('.pw-frame');
  const marks = Array.from(root.querySelectorAll('button.pw-mark'));
  const columns = Array.from(root.querySelectorAll('[data-pw-column]'));
  if (!page || marks.length !== stops.length || columns.length !== 2) {
    throw new Error('PaperWitness: incomplete scene');
  }
  const { defaultView: view, documentElement } = root.ownerDocument;
  const reduced = view.matchMedia?.('(prefers-reduced-motion: reduce)');
  const controlled = () => documentElement.classList.contains('directing') ||
    documentElement.classList.contains('recording');
  let lastTime = 1;
  let current = frame(lastTime).pose;
  let selectedIndex, manual;

  function select(index) {
    if (index === selectedIndex) return;
    marks.forEach((mark, i) => mark.setAttribute('aria-pressed', String(i === index)));
    for (const column of columns) {
      column.toggleAttribute('data-pw-focused', Number(column.dataset.pwColumn) === index);
    }
    selectedIndex = index;
  }

  function render(pose) {
    current = pose;
    for (const [name, value] of Object.entries(styles(pose))) {
      page.style.setProperty(name, String(value));
    }
    for (const column of columns) {
      const hidden = pose.fold !== 1;
      if (column.hidden !== hidden) column.hidden = hidden;
    }
  }

  function cancel() {
    if (!manual) return;
    const { id } = manual;
    manual = undefined;
    if (id !== undefined) view.cancelAnimationFrame(id);
    view.removeEventListener?.('scroll', onScroll);
  }

  // The driver is authoritative, even when it repeats an earlier sample.
  // Never interpolate its time: that would replay the pan on the way home.
  function paint(t) {
    cancel();
    lastTime = t;
    const { selected, pose } = frame(t);
    select(selected);
    render(pose);
  }

  function onScroll() {
    // Release before the next follow sample, including an out-and-back scroll
    // whose net displacement is zero by the time follow measures the stage.
    if (manual && view.scrollY !== manual.y) paint(lastTime);
  }

  function choose(index) {
    cancel();
    const from = current;
    const to = frame(stops[index]).pose;
    const job = { y: view.scrollY };
    manual = job;
    view.addEventListener?.('scroll', onScroll, { passive: true });
    select(index);
    if (controlled() || reduced?.matches || !view.requestAnimationFrame || !view.cancelAnimationFrame) {
      render(to);
      return;
    }

    let start;
    function step(now) {
      if (manual !== job) return; // An already dequeued callback may outlive cancellation.
      job.id = undefined;
      if (view.scrollY !== job.y || controlled()) return paint(lastTime);
      start ??= now;
      const amount = ease(now - start, 0, duration);
      if (amount === 1 || reduced?.matches) return render(to);
      const pose = {};
      for (const key of Object.keys(from)) pose[key] = from[key] + (to[key] - from[key]) * amount;
      render(pose);
      job.id = view.requestAnimationFrame(step);
    }
    job.id = view.requestAnimationFrame(step);
  }

  const disposers = [];
  function listen(node, handler) {
    node.addEventListener('click', handler);
    disposers.push(() => node.removeEventListener('click', handler));
  }
  marks.forEach((mark, i) => listen(mark, () => choose(i)));
  for (const column of columns) {
    const index = Number(column.dataset.pwColumn);
    listen(column, event => {
      if (column.hidden || current.fold !== 1) return;
      // A magnified sheet can extend behind the fixed settings corner.
      if (event.clientX >= documentElement.clientWidth - 66 && event.clientY >= view.innerHeight - 66) return;
      choose(selectedIndex === index ? 2 : index);
    });
  }

  return {
    paint,
    destroy() {
      cancel();
      for (const dispose of disposers) dispose();
      for (const name of Object.keys(styles(current))) page.style.removeProperty(name);
      select(2);
      for (const column of columns) column.hidden = true;
    },
  };
}
