// The plate, the HTML hit targets and the paper trajectories share drawing units.
// Reflow the wings, not the numbers: rank pairs by distance from the editor.
function plan(key, width, height, columns, top, officeY, boardY) {
  const mid = width / 2;
  const rows = 8 / columns;
  const pairs = Array.from({ length: 8 }, (_, i) => {
    const dx = 205 + 130 * (i % columns);
    const y = top + 170 * Math.floor(i / columns);
    return { dx, y, distance: Math.hypot(dx, y + 85 - officeY - 110) };
  }).sort((a, b) => a.distance - b.distance);
  const rooms = [{ x: mid - 110, y: officeY, w: 220, h: 220 }];
  for (const { dx, y } of pairs) {
    for (const side of [-1, 1]) rooms.push({ x: mid + side * dx - 65, y, w: 130, h: 170 });
  }

  const papers = rooms.slice(1).map(({ x, y }, i) => {
    // Pin opposite wings on opposite halves; keep the four rows legible at rest.
    const side = i % 2 ? 1 : -1;
    const toX = mid + side * (23 + (Math.floor(i / 2) % 2) * 46);
    const toY = boardY - 46.5 + Math.floor(i / 4) * 31;
    const angle = (i * 7) % 11 - 5;
    return {
      x: x + 65, y: y + 71, toX, toY, angle, side,
      rest: `translate(${toX} ${toY}) rotate(${angle})`,
    };
  });
  return { key, width, height, mid, columns, rows, top, floor: top + rows * 170,
    officeY, boardY, rooms, papers };
}

export const roomPlans = [
  plan('folio', 1440, 810, 4, 348, 150, 465),
  plan('leaf', 848, 914, 2, 174, 126, 458),
];

const clamp = n => Math.min(1, Math.max(0, n));
function ease(t) {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
}

// One beat per name. Each end has a still interval, including after the last pin.
const first = 0.12;
const beat = 0.034;
const post = 0.68;
const ignition = i => first + (i - 1) * beat;

function flight(paper, i, t) {
  // Alternating quick and slow arcs keep the board visible between waves.
  const u = clamp((t - post - 0.012 * i) / (i % 3 === 1 ? 0.112 : 0.093));
  if (u === 0 || u === 1) return [u, paper.rest];
  const { x, y, toX, toY, angle, side } = paper;
  const v = ease(u);
  const bow = Math.sin(u * Math.PI);
  const turn = Math.sin(u * 2 * Math.PI);
  const px = x + (toX - x) * v + side * turn * 35;
  const py = y + (toY - y) * v - bow * (90 + 23 * (i % 4));
  const tilt = angle + side * (turn * 38 - bow * 16);
  const scale = 1 + 0.68 * bow;
  return [ease(u * 7), `translate(${px.toFixed(2)} ${py.toFixed(2)}) rotate(${tilt.toFixed(2)}) scale(${scale.toFixed(3)})`];
}

function attr(node, key, value) {
  if (node.getAttribute(key) === value) return;
  if (value === null) node.removeAttribute(key);
  else node.setAttribute(key, value);
}

export function mountLampRooms(root) {
  const all = selector => Array.from(root.querySelectorAll(selector));
  const windows = all('[data-lr-window]');
  const names = all('[data-lr-name]');
  const sorts = names.map(name => Array.from(name.querySelectorAll('[data-lr-sort]')));
  const captions = all('[data-lr-copy]');
  const mail = roomPlans.map(plan => all(`[data-lr-paper="${plan.key}"]`));
  const wheels = all('[data-lr-wheel]').map(node => ({
    node, start: ignition(Number(node.getAttribute('data-lr-wheel'))),
  }));
  const html = root.ownerDocument.documentElement;
  const [alias] = all('[data-lr-alias]');
  // Only enhanced reader visits are transient. Leave legacy plates untouched.
  const presenting = () => alias && (html.classList.contains('directing') || html.classList.contains('recording'));
  let progress;
  let choice = null;
  let disposed = false;

  // null is the printed plate: every lamp lit, all three captions, all slips pinned.
  function render(t) {
    const printed = t === null;
    const chapter = printed || t < first ? 0 : t < post ? 1 : 2;
    const automatic = chapter === 1 ? Math.min(16, 1 + Math.floor((t - first) / beat)) : 0;
    const selected = choice ?? automatic;
    // The automatic spotlight is never a reveal, even on the very same room.
    if (alias) {
      const text = choice === null ? '' : names[choice].getAttribute('data-lr-also')?.trim() || '';
      if (alias.textContent !== text) alias.textContent = text;
      attr(alias, 'hidden', text ? null : '');
    }
    captions.forEach((node, i) => attr(node, 'aria-hidden', printed ? null : String(i !== chapter)));
    windows.forEach((node, i) => {
      const pressed = selected === i;
      attr(node, 'aria-pressed', String(pressed));
      // A visit to a dark window lights only that room, without advancing the sequence.
      const light = printed || choice === i ? 1 : i === 0
        ? 0.5 + 0.5 * ease((t - 0.02) / 0.07)
        : ease((t - ignition(i)) / (0.58 * beat));
      if (printed) node.style.removeProperty('--lr-light');
      else if (node.style.getPropertyValue('--lr-light') !== String(light)) {
        node.style.setProperty('--lr-light', String(light));
      }
      attr(names[i], 'hidden', pressed ? null : '');
      // Set the individual sorts down in order; no transition or time-based cleanup.
      const setting = pressed && choice === null && chapter === 1;
      sorts[i].forEach((sort, j, row) => {
        const phase = setting ? (t - ignition(i)) / beat - 0.37 * j / row.length : 1;
        const lift = 14 * (1 - ease(phase / 0.39));
        attr(sort, 'transform', lift === 0 ? null : `translate(0 ${lift.toFixed(2)})`);
      });
    });
    // The presses coast to an integral turn as the last sheets settle.
    wheels.forEach(({ node, start }) => {
      const span = 0.953 - start;
      const u = printed ? 0 : ease((t - start) / span);
      const degrees = 360 * Math.ceil(5 * span) * u;
      attr(node, 'transform', u === 0 || u === 1 ? null : `rotate(${degrees.toFixed(2)})`);
    });
    roomPlans.forEach(({ papers }, k) => {
      papers.forEach((paper, i) => {
        const node = mail[k][i];
        const [opacity, pose] = printed ? [1, paper.rest] : flight(paper, i, t);
        attr(node, 'opacity', printed ? null : String(opacity));
        attr(node, 'transform', pose);
      });
    });
  }

  function paint(t) {
    if (disposed) return;
    const next = html.classList.contains('moving') ? clamp(Number.isFinite(t) ? t : 0) : null;
    // Resize, font and intersection notifications may repaint the very same page.
    // Offline capture is independent of a visit in a live reader.
    const sameVisit = choice !== null && next !== null && progress !== null && Math.abs(next - progress) < 1e-7;
    if ((next === progress || sameVisit) && !(choice !== null && html.classList.contains('recording'))) return;
    choice = null;
    progress = next;
    render(next);
  }

  const handlers = windows.map((node, i) => {
    const visit = () => {
      choice = presenting() ? null : i;
      render(progress);
    };
    node.addEventListener('click', visit);
    return visit;
  });
  paint(0);
  root.setAttribute('data-lr-mounted', '');
  return {
    paint,
    selectedProgress() {
      if (choice === null) return undefined;
      return choice === 0 ? (progress >= post ? progress : .06) : ignition(choice) + .36 * beat;
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      windows.forEach((node, i) => node.removeEventListener('click', handlers[i]));
      choice = null;
      render(null);
      root.removeAttribute('data-lr-mounted');
    },
  };
}
