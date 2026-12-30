const STEPS = 16;
const PRINT_END = .56;
const READS = [[PRINT_END, .68], [.68, .80], [.80, .92]];
const unit = x => Math.max(0, Math.min(1, x));

function ease(a, b, x) {
  const u = unit((x - a) / (b - a));
  return u * u * (3 - 2 * u);
}

// One tooth per impression. Feed, strike and release all use the same local
// clock, even when the director seeks across multiple impressions in one frame.
function poseAt(t) {
  const travel = STEPS * unit(t / PRINT_END);
  const head = Math.min(STEPS - 1, Math.floor(travel));
  const phase = travel - head;
  const feed = ease(0, .26, phase);
  const ink = ease(.25, .4, phase);

  // No ending is selected during the run or the closing overview. Each
  // reading fades on its own edges, with no overlap or elapsed-time state.
  const seed = READS.findIndex(([start, end]) => t > start && t < end);
  const weight = seed < 0 ? 0 : ease(0, .012, Math.min(t - READS[seed][0], READS[seed][1] - t));
  return {
    seed, weight,
    turn: 15 * (head + .67 * feed + .33 * ease(.26, 1, phase)),
    count: head + Number(ink > 0),
    head, ink,
    impact: ink - ease(.4, .68, phase),
    row: Math.max(0, head - 1 + feed),
    sweep: ease(.22, .91, phase),
    ray: ease(.22, .38, phase) - ease(.91, 1, phase),
    lit: ease(0, .012, t) - ease(PRINT_END - .012, PRINT_END, t),
  };
}

function set(node, name, value, suffix = '') {
  node.style.setProperty(`--sr-${name}`, `${+value.toFixed(5)}${suffix}`);
}

export function mountSeedRibbons(root) {
  const machine = root.querySelector('.sr-machine');
  const sight = machine.querySelector('.sr-sight');
  const strips = [...machine.querySelectorAll('.sr-strip')];
  const seeds = strips.map(strip => strip.querySelector('.sr-seed'));
  const runs = strips.map(strip => [...strip.querySelectorAll('.sr-cell')]);
  const notes = [...machine.querySelectorAll('.sr-note')];
  let pose = poseAt(1);
  let compared = -1;
  let selected = -1;

  function select(index, weight = 1) {
    set(machine, 'focus', weight);
    strips.forEach((strip, i) => {
      set(strip, 'weight', i === index ? weight : 0);
      if (index !== selected) {
        seeds[i].setAttribute('aria-pressed', String(i === index));
        notes[i].hidden = i !== index;
      }
    });
    selected = index;
  }

  function compare(row) {
    if (row !== compared) {
      for (const run of runs) {
        if (compared >= 0) run[compared].removeAttribute('aria-current');
        if (row >= 0) run[row].setAttribute('aria-current', 'true');
      }
      compared = row;
    }
    set(sight, 'y', 100 * (row < 0 ? pose.row : row), '%');
    set(sight, 'lit', row < 0 ? pose.lit : 1);
    set(sight, 'sweep', row < 0 ? pose.sweep : 1);
    set(sight, 'ray', row < 0 ? pose.ray : 1);
  }

  function paint(t) {
    const previous = pose;
    pose = poseAt(t);
    select(pose.seed, pose.weight);
    compare(-1);
    set(machine, 'turn', pose.turn, 'deg');
    for (const run of runs) {
      if (previous.count !== pose.count) {
        run.forEach((cell, i) => { cell.disabled = i >= pose.count; });
      }
      if (previous.head !== pose.head) clearStrike(run[previous.head]);
      const cell = run[pose.head];
      set(cell, 'ink', pose.ink);
      set(cell, 'drop', -24 * (1 - pose.ink) + 3 * pose.impact, '%');
      set(cell, 'size', 1 + .32 * (1 - pose.ink) + .09 * pose.impact);
      set(cell, 'press', 1 + .18 * (1 - pose.ink) - .16 * pose.impact);
    }
  }

  function clearStrike(cell) {
    for (const name of ['ink', 'drop', 'size', 'press']) cell.style.removeProperty(`--sr-${name}`);
  }

  function position(button) {
    const col = runs.findIndex(run => run.includes(button));
    if (col >= 0) return { col, row: runs[col].indexOf(button) };
  }

  function click(event) {
    const button = event.target.closest('button');
    const seed = seeds.indexOf(button);
    if (seed >= 0) return select(seed);
    const hit = position(button);
    if (hit && hit.row < pose.count) compare(hit.row === compared ? -1 : hit.row);
  }

  // One tab stop per printed run. Arrows inspect cells; native button
  // activation pins the crosshair. No pointer capture or scroll interception.
  function keydown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const hit = position(event.target);
    if (!hit || hit.row >= pose.count) return;
    let { col, row } = hit;
    switch (event.key) {
      case 'ArrowLeft': col--; break;
      case 'ArrowRight': col++; break;
      case 'ArrowDown': row++; break;
      case 'ArrowUp': row--; break;
      case 'Home': row = 0; break;
      case 'End': row = pose.count - 1; break;
      case 'Escape': compare(-1); return;
      default: return;
    }
    if (runs[col] && row >= 0 && row < pose.count) {
      event.preventDefault();
      runs[col][row].focus({ preventScroll: true });
    }
  }

  machine.addEventListener('click', click);
  machine.addEventListener('keydown', keydown);
  return {
    paint,
    destroy() {
      machine.removeEventListener('click', click);
      machine.removeEventListener('keydown', keydown);
      paint(1);
      machine.style.removeProperty('--sr-turn');
      machine.style.removeProperty('--sr-focus');
      for (const strip of strips) strip.style.removeProperty('--sr-weight');
      for (const run of runs) clearStrike(run[pose.head]);
      for (const name of ['y', 'lit', 'sweep', 'ray']) sight.style.removeProperty(`--sr-${name}`);
    },
  };
}
