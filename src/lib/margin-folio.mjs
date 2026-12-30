const clamp = x => Math.max(0, Math.min(1, x));
const ease = (a, b, x) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

function ink(node, time) {
  const wet = ease(0, .32, time) * (1 - ease(.32, .88, time));
  const bloom = ease(.08, .82, time);
  node.style.setProperty('--mf-bead', 1 + 1.45 * wet);
  node.style.setProperty('--mf-bloom', bloom + .09 * wet);
  node.style.setProperty('--mf-density', .92 * ease(.08, .36, time));
  node.style.setProperty('--mf-lift', ease(.13, .79, time));
  node.style.setProperty('--mf-read', ease(.38, 1, time));
}

// Turn three leaves in a staggered fan. Only paper is reflected. Each printed
// face narrows on its own side of the gutter, and disappears before edge-on.
function bend(turn, n) {
  const p = clamp((turn - .11 * n) / .78);
  const angle = Math.PI * p;
  return { p, width: Math.cos(angle), lift: Math.sin(angle) };
}

function face(node, opacity, active, bend) {
  node.hidden = opacity === 0;
  node.setAttribute('aria-hidden', String(!active || !opacity));
  node.style.opacity = String(opacity);
  node.style.zIndex = bend ? '5' : '1';
  node.style.transform = bend && opacity
    ? `scaleX(${Math.abs(bend.width)}) skewX(${9 * bend.lift}deg)` : '';
}

function sheetNodes(svg) {
  return {
    svg, group: svg.querySelector('g'), shadow: svg.querySelector('[data-mf-shadow]'),
    paper: svg.querySelector('[data-mf-paper]'), light: svg.querySelector('[data-mf-light]'),
    rule: svg.querySelector('[data-mf-rule]'), mouth: svg.querySelector('[data-mf-mouth]'),
  };
}

function sheet(nodes, motion, n, strength) {
  const { svg, group, shadow, paper, light, rule, mouth } = nodes;
  const { p, width, lift } = motion;
  const back = p > .5;
  svg.toggleAttribute('data-lifted', strength > 0);
  svg.style.opacity = String(strength);
  svg.style.zIndex = String(back ? 2 + n : 4 - n);
  group.setAttribute('transform', back ? 'translate(1000 0) scale(-1 1)' : '');

  // Map the resting page's Bezier controls to the lifted surface. The spine
  // stays fixed; the upper corner travels ahead of the lower one in the gust.
  const scale = Math.abs(width);
  const slope = x => lift * (x - 500) / 470 / 305;
  const pt = (x, y) => {
    const wind = slope(x) * (y - 328);
    const dx = (x - 500) * scale + wind * width * 44;
    return `${(500 + dx).toFixed(2)} ${(y + wind * 28).toFixed(2)}`;
  };
  const contour = `M500 34C${pt(569, 17)} ${pt(687, 24)} ${pt(785, 22)}Q${pt(884, 20)} ${pt(969, 24)}`
    + `C${pt(970, 192)} ${pt(967, 422)} ${pt(971, 632)}Q${pt(874, 630)} ${pt(768, 633)}`
    + `C${pt(651, 631)} ${pt(565, 626)} 500 642Z`;
  shadow.setAttribute('d', contour);
  shadow.setAttribute('transform', `translate(${lift * 14} ${lift * 4})`);
  paper.setAttribute('d', contour);
  light.setAttribute('d', contour);
  light.setAttribute('opacity', String(1 - .4 * lift));
  rule.setAttribute('d', `M${pt(540, 98)}Q${pt(625, 90)} ${pt(930, 95)}L${pt(931, 562)}Q${pt(615, 557)} ${pt(540, 565)}Z`
    + `M${pt(545, 103)}Q${pt(625, 95)} ${pt(925, 100)}L${pt(926, 557)}Q${pt(615, 552)} ${pt(545, 560)}Z`);

  // At constant x the mapping is affine. Carry both fish tails on the fold
  // instead of leaving them painted on the book underneath.
  const s = slope(949);
  mouth.setAttribute('transform', `translate(${500 + 449 * scale} 328) matrix(${scale} 0 ${s * width * 44} ${1 + s * 28} 0 0) translate(0 -328)`);
}

export function mountMarginFolio(root) {
  const view = root.ownerDocument.defaultView;
  const all = name => [...root.querySelectorAll(`[data-mf-${name}]`)];
  const tabs = all('tab');
  const words = all('word');
  const margins = all('margin');
  const sheets = all('sheet').map(sheetNodes);
  const bookmark = root.querySelector('.mf-bookmark');
  let position, inkLevels, manual, flight, disposed = false, lastProgress = 1;

  function controlled() {
    const flags = root.ownerDocument.documentElement.classList;
    return flags.contains('directing') || flags.contains('recording');
  }

  // A whole position is a flat spread. Ink belongs to the printed face, not
  // to the fold: in reverse the old note stays underneath the incoming paper.
  function render(at, levels, choice) {
    if (position === at && choice === manual && levels.every((v, i) => v === inkLevels[i])) return;
    position = at;
    inkLevels = levels;
    manual = choice;
    const page = Math.floor(at);
    const turn = at - page;
    const current = page + (turn >= .5 ? 1 : 0);
    const pressed = choice ?? current;

    const fan = sheets.map((_, i) => bend(turn, i));
    const first = fan[0], last = fan[2];
    const strength = ease(0, .09, turn) * (1 - ease(.91, 1, turn));
    sheets.forEach((nodes, i) => sheet(nodes, fan[i], i, strength));
    bookmark.style.transform = `rotate(${3 * Math.sin(Math.PI * turn) ** 2}deg)`;

    const swap = ease(.26, .74, turn);
    tabs.forEach((tab, i) => {
      const here = i === page, next = turn > 0 && i === page + 1;
      const pull = choice == null ? (here ? 1 - swap : next ? swap : 0) : Number(i === pressed);
      tab.setAttribute('aria-pressed', String(i === pressed));
      tab.style.setProperty('--mf-out', `${9 * pull}%`);
      const active = i === current;
      // The old verso stays on the table until covered by the first leaf.
      face(words[i], here ? 1 - ease(.82, .99, first.p) : next ? ease(.53, .74, last.p) : 0,
        active, next ? last : null);
      face(margins[i], here ? 1 - ease(.26, .47, first.p) : next ? ease(0, .09, turn) : 0,
        active, here && turn > 0 ? first : null);
      ink(margins[i], levels[i]);
    });
  }

  function settle(index) {
    render(index, tabs.map((_, i) => Number(i === index)));
  }

  function stopChoice() {
    const previous = flight;
    flight = undefined;
    if (previous) view.cancelAnimationFrame(previous.frame);
  }

  function paint(t) {
    if (disposed) return;
    stopChoice();
    lastProgress = t;
    // Scroll and recording still use absolute time: ink, reading hold, turn.
    const clock = 4 * clamp(t);
    const page = Math.min(3, Math.floor(clock));
    const phase = clock - page;
    const turn = page === 3 ? 0 : clamp((phase - .68) / .32);
    render(page + turn, tabs.map((_, i) => i === page ? clamp(phase / .30) : 0));
  }

  function choose(event) {
    if (disposed) return;
    if (controlled()) return paint(lastProgress);
    stopChoice();
    const index = tabs.indexOf(event.currentTarget);
    const from = position, printed = inkLevels;
    if ((index === from && printed[index] === 1) || !view.requestAnimationFrame ||
        view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      settle(index);
      return;
    }
    // Clicks start at the actual fold, even after a change of mind. Turn at
    // once in either direction, then let the new ink spread as the leaf lands.
    const foldMs = 510 * Math.sqrt(Math.abs(index - from));
    const inkStart = Math.max(0, foldMs - 110);
    const run = {};
    flight = run;
    function advance(now) {
      // A callback copied into a frame batch can outlive cancellation. Never
      // let an old turn write into a newer one or a remounted scene.
      if (flight !== run) return;
      // A controlled hold may start before follow measures the stage again.
      if (controlled()) return paint(lastProgress);
      run.start ??= now;
      const elapsed = now - run.start;
      const progress = foldMs ? clamp(elapsed / foldMs) : 1;
      const reveal = clamp(printed[index] + Math.max(0, elapsed - inkStart) / 350);
      if (progress === 1 && reveal === 1) {
        flight = undefined;
        settle(index);
      } else {
        const levels = printed.slice();
        levels[index] = reveal;
        render(progress === 1 ? index : from + (index - from) * progress, levels, index);
        run.frame = view.requestAnimationFrame(advance);
      }
    }
    render(from, printed, index);
    run.frame = view.requestAnimationFrame(advance);
  }

  settle(3);
  tabs.forEach(tab => tab.addEventListener('click', choose));
  return {
    paint,
    destroy() {
      if (disposed) return;
      disposed = true;
      stopChoice();
      tabs.forEach(tab => tab.removeEventListener('click', choose));
      settle(3);
    },
  };
}
