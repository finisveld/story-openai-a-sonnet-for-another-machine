// Plate coordinates: the first six joints alternate left/right up the stalk.
// In each joint's local frame +x follows the bough and y crosses it. The
// last frame points straight up. Share these frames between SSR and seeking.
const joints = [
  [311, 528, 36, -5], [321, 504, 32, -8],
  [333, 386, -22, 32], [319, 358, -18, 32],
  [309, 220, -26, 30], [324, 191, -16, 28],
  [324, 191, -13, 15],
];
const lifts = [0.32, 0.265, 0.445, 0.30, 0.365];
const end = 248;
const round = n => Math.round(n * 10000) / 10000;
const matrix = (...values) => `matrix(${values.map(round).join(' ')})`;

function joint(k) {
  const [x, y, a, b] = joints[k];
  const sign = k % 2 ? 1 : -1;
  const start = k === 6 ? 0 : (x - 320) * sign;
  // Equidistant Bezier abscissas let each petiole land exactly on the wood.
  function at(u) {
    const t = (u - start) / (end - start);
    return 3 * t * (1 - t) * (a * (1 - t) + b * t);
  }
  return { x, y, a, b, sign, start, at };
}

function pose(k, lift, crown = 0.56) {
  const { x, y, sign, start } = joint(k);
  if (k === 6) return { wood: matrix(0, -0.52, crown, 0, x, y), pin: 'translate(320 24)' };
  return {
    wood: matrix(sign, -lift, 0, 1, 320, y + lift * start),
    pin: `translate(${320 + sign * 296} ${round(y - lift * (end - start) - 10)})`,
  };
}

export function engravedBoughs() {
  return joints.map((_, k) => {
    const { start, a, b, at } = joint(k);
    const x1 = round((start * 2 + end) / 3);
    const x2 = round((start + 2 * end) / 3);
    const line = (s, p, q, t) => `M${start} ${s}C${x1} ${a + p} ${x2} ${b + q} ${end} ${t}`;
    const edge = (s, p, q, t) => `${line(-s, -p, -q, -t)}L${end} ${t}C${x2} ${b + q} ${x1} ${a + p} ${start} ${s}Z`;
    const nicks = Array.from({ length: 5 }, (_, i) => {
      const u = 36 + i * 43 + (k * 13) % 21;
      const h = i % 2 ? 1 : -1;
      return `M${u} ${round(at(u))}l4 ${h * 5} -1 ${-h * 5}Z`;
    }).join('');
    return {
      ...pose(k, lifts[0], 0.4),
      axis: line(0, 0, 0, 0),
      woodcut: edge(7, 3.5, 2.6, 0.7) + nicks,
      grain: line(-4, -2, -0.6, 0) + line(-1, 0, 1, 0),
    };
  });
}

// One blade spans x=0..100, y=-25..25 in the drawing. Its origin, never
// the centre of its bounding box, is the hinge for unfurling.
function spray(k, count, plate) {
  const { at } = joint(k);
  const marks = [];
  const hand = plate % 2 ? -1 : 1;
  function leaf(x, y, tx, ty, width, face) {
    const dx = tx - x;
    const dy = ty - y;
    const length = Math.hypot(dx, dy);
    const scale = face * width / (50 * length);
    marks.push({
      matrix: matrix(dx / 100, dy / 100, -dy * scale, dx * scale, x, y),
      large: length > 80,
      twig: false,
    });
  }
  function terminal(x, width) {
    leaf(x, at(x), 268, -4, width, hand);
  }

  if (!count) return marks;
  if (count === 1) {
    if (k === 6) terminal(0, [148, 135, 156, 124, 122][plate]);
    else terminal(k === 0 ? 84 : 108, 62);
    return marks;
  }

  if (count <= 15) {
    const pairs = Math.ceil((count - 1) / 2);
    const pitch = 160 / pairs;
    for (let i = 0; i < count - 1; i++) {
      const side = (i % 2 ? 1 : -1) * hand;
      const x = 48 + Math.floor(i / 2) * pitch + (i % 2) * 7;
      const reach = pitch * 0.59 + 9;
      // The lowest tier shares its bottom margin with the engraved roots.
      const h = (k < 2 ? 52 : 60) + 11 * Math.sin((Math.floor(i / 2) + 0.5) * Math.PI / pairs);
      leaf(x, at(x), x + reach, at(x) + side * h, Math.min(46, pitch * 0.74), side);
    }
    terminal(211 - pitch * 0.46, Math.min(52, 26 + pitch * 0.2));
    return marks;
  }

  // Dense boughs carry opposed pinnules, at most two pairs and one tip
  // per pinnule. The remainder forms the terminal fan. No filler leaves.
  const pairs = Math.ceil((count - 5) / 10);
  const fan = Math.max(1, count - 10 * pairs);
  const lateral = count - fan;
  const pitch = 180 / pairs;
  const scale = Math.min(1.22, pitch / 60);
  const pinnule = [
    [6, 16, -16, 32], [6, 16, 33, 22],
    [12, 32, -10, 55], [12, 32, 39, 48], [16, 44, 21, 73],
  ];
  for (let i = 0; i < pairs * 2; i++) {
    const side = (i % 2 ? 1 : -1) * hand;
    const x = 45 + (Math.floor(i / 2) + 0.5) * pitch - 12 * scale + (i % 2 ? 3 : -3);
    const y = at(x);
    marks.push({ twig: true, matrix: matrix(scale, 0, 0, side, x, y) });
    const size = Math.floor((lateral + i) / (2 * pairs));
    // Smaller sprays keep their tip and the upper pair.
    for (const [u, v, a, b] of pinnule.slice(-size)) {
      leaf(x + u * scale, y + v * side, x + a * scale, y + b * side, 12.5 * scale, side);
    }
  }
  for (let i = 0; i < fan - 1; i++) {
    const side = i % 2 ? 1 : -1;
    const outer = i >= 2;
    const x = outer ? 234 : 223;
    leaf(x, at(x), outer ? 264 : 248, side * (outer ? 27 : 52), outer ? 12 : 14, side);
  }
  terminal(fan === 1 ? 211 : 241, fan === 1 ? 23 : 11);
  return marks;
}

export function herbariumPlates(counts) {
  if (!Array.isArray(counts) || counts.length !== lifts.length) throw new TypeError('Expected five plates');
  return Array.from(counts, (row, i) => {
    if (!Array.isArray(row) || row.length !== joints.length ||
        Array.from(row).some(n => !Number.isSafeInteger(n) || n < 0)) {
      throw new TypeError('Expected seven non-negative leaf counts per plate');
    }
    return {
      total: row.reduce((sum, n) => sum + n, 0),
      primary: row.indexOf(Math.max(...row)),
      sprays: row.map((n, k) => spray(k, n, i)),
    };
  });
}

const clamp = x => Math.max(0, Math.min(x, 1));
function ease(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

// Keep an engraved skeleton throughout the turn. Outgoing blades fold back
// onto it before the new plate opens. There is no clock or history here.
// At 0, 1/4, 1/2, 3/4 and 1 every blade of the respective plate is open.
const starts = [0, 0.142, 0.326, 0.548, 0.8];
const unfurl = [0, 0.082, 0.105, 0.13, 0.124];
const fold = 0.037;
function frame(t, moving) {
  let index = 0;
  while (index + 1 < starts.length && t >= starts[index + 1]) index++;
  if (!moving) return { index, open: 1, lift: lifts[index] };
  const since = t - starts[index];
  const until = (starts[index + 1] ?? 2) - t;
  const open = Math.min(index ? since / unfurl[index] : 1, until / fold, 1);
  let lift = lifts[0];
  for (let i = 1; i < starts.length; i++) {
    lift += (lifts[i] - lifts[i - 1]) * ease((t - starts[i] + fold) / (fold + unfurl[i]));
  }
  // The first specimen is already legible on entry; its bare arms rise first.
  lift += 0.052 * Math.sin(Math.PI * clamp(t / starts[1]));
  const crown = round(0.4 + 0.16 * ease(t / 0.1));
  return { index, open, lift: round(lift), crown };
}

function attr(node, name, value) {
  const text = String(value);
  if (node.getAttribute(name) !== text) node.setAttribute(name, text);
}

// Keep the reader’s route across director remounts, only in this document.
const readerRoutes = new WeakMap();
export function mountPathHerbarium(root) {
  const all = (selector, parent = root) => Array.from(parent.querySelectorAll(selector));
  const books = all('[data-ph-book]');
  const keys = all('[data-ph-key]');
  const boughs = all('[data-ph-bough]');
  const arms = boughs.map(bough => ({
    wood: bough.querySelector('[data-ph-wood]'),
    pin: bough.querySelector('[data-ph-pin]'),
    sprays: all('[data-ph-spray]', bough),
  }));
  const pages = books.map((book, i) => {
    const shoots = arms.map(arm => all('[data-ph-unfurl]', arm.sprays[i]));
    const sizes = shoots.map(nodes => nodes.filter(el => el.hasAttribute('data-ph-leaf')).length);
    const marks = shoots.flatMap((nodes, k) => nodes.map((node, j) => {
      // Allow each short stem to arrive before the leaves borne on it.
      const leaf = node.hasAttribute('data-ph-leaf');
      const hasTwigs = nodes.length !== sizes[k];
      const offset = 0.18 * k / 6 + 0.43 * j / Math.max(1, nodes.length - 1);
      return { node, start: offset + (leaf && hasTwigs ? 0.08 : 0), duration: leaf ? 0.31 : 0.08 };
    }));
    return {
      book, marks, copy: all(`[data-ph-page="${i}"]`),
      primary: sizes.indexOf(Math.max(...sizes)),
    };
  });
  let current = -1;
  let previousLift;
  let previousCrown;
  let previousOpen;
  let progress;
  let manual = false;
  let destroyed = false;

  function select(k) {
    keys.forEach((key, j) => {
      attr(key, 'aria-pressed', j === k);
      attr(boughs[j], 'data-ph-selected', j === k);
    });
  }

  function show({ index, open, lift, crown = 0.56 }, branch) {
    const page = pages[index];
    if (index !== current) {
      // A hidden print always returns to its untransformed SSR state.
      if (previousOpen < 1) {
        for (const { node } of pages[current].marks) node.removeAttribute('transform');
      }
      pages.forEach(({ book, copy }, i) => {
        attr(book, 'aria-pressed', i === index);
        for (const node of copy) attr(node, 'data-ph-current', i === index);
        for (const arm of arms) attr(arm.sprays[i], 'display', i === index ? 'inline' : 'none');
      });
      previousOpen = undefined;
      current = index;
    }
    select(branch ?? page.primary);
    if (lift !== previousLift || crown !== previousCrown) {
      arms.forEach((arm, k) => {
        const placement = pose(k, lift, crown);
        attr(arm.wood, 'transform', placement.wood);
        attr(arm.pin, 'transform', placement.pin);
      });
      previousLift = lift;
      previousCrown = crown;
    }
    if (open === previousOpen) return;
    for (const { node, start, duration } of page.marks) {
      const size = round(ease((open - start) / duration));
      if (size !== 1) attr(node, 'transform', `scale(${size})`);
      else if (node.hasAttribute('transform')) node.removeAttribute('transform');
    }
    previousOpen = open;
  }

  function paint(t) {
    if (destroyed) return;
    const next = Number.isFinite(t) ? clamp(t) : 0;
    // Font/viewport remeasurement is not a request to turn the page.
    if (manual && Math.abs(next - progress) <= 1e-9) return;
    manual = false;
    progress = next;
    const moving = root.ownerDocument.documentElement.classList.contains('moving');
    show(frame(progress, moving));
  }

  function click(event) {
    const hit = event.target.closest('[data-ph-book],[data-ph-key],[data-ph-bough]');
    if (!hit || !root.contains(hit)) return;
    const book = books.indexOf(hit);
    const index = book < 0 ? current : book;
    const branch = Math.max(keys.indexOf(hit), boughs.indexOf(hit));
    manual = true;
    show({ index, open: 1, lift: lifts[index] }, branch < 0 ? undefined : branch);
  }

  const find=root.querySelector('[data-ph-find]');
  const doc=root.ownerDocument;
  const hint=find.textContent;
  let result,leaf;
  function remember(event){
    const {plate,beats,ordinal,count}=event.detail??{};
    const branch=beats-2;
    const leaves=arms[branch]?.sprays[plate]?.querySelectorAll('[data-ph-leaf]');
    if(!leaves||leaves.length!==count||!Number.isInteger(ordinal)||!leaves[ordinal])return;
    leaf?.removeAttribute('data-ph-yours');
    leaf=leaves[ordinal];
    leaf.setAttribute('data-ph-yours','');
    result={plate,branch};
    readerRoutes.set(root,{plate,beats,ordinal,count});
    find.disabled=false;
    find.textContent=doc.documentElement.lang==='en'?'Find my leaf · '+beats:'找我的叶子 · '+beats+' 拍';
  }
  function focusResult(){
    if(!result)return;
    const {plate,branch}=result;
    manual=true;
    show({index:plate,open:1,lift:lifts[plate]},branch);
  }
  if(readerRoutes.has(root))remember({detail:readerRoutes.get(root)});
  doc.addEventListener('parcel-result',remember);
  find.addEventListener('click',focusResult);
  paint(0);
  root.addEventListener('click', click);
  return {
    paint,
    destroy() {
      if (destroyed) return;
      root.removeEventListener('click', click);
      doc.removeEventListener('parcel-result',remember);
      find.removeEventListener('click',focusResult);
      leaf?.removeAttribute('data-ph-yours');
      find.disabled=true;
      find.textContent=hint;
      destroyed = true;
    },
  };
}
