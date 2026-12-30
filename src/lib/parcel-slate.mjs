// The identity of a sort never changes: even = in, odd = out, pair = box.
// Queue positions, unlike identities, depend on the setting of the two levers.
const slotCounts = [1, 2, 4];

export function parcelOrder(mode, slots) {
  if (!slotCounts.includes(slots)) throw new RangeError('Expected 1, 2 or 4 slots');
  const size = mode === 'batch' ? slots : 1;
  const order = [];
  for (let first = 0; first < 4; first += size) {
    for (const direction of [0, 1]) {
      for (let i = 0; i < size; i++) order.push(2 * (first + i) + direction);
    }
  }
  return order;
}

const letter = slot => 'ABCD'[slot];
const lane = (pin, slots) => Math.floor(pin / 2) % slots;

// columns[i] records the beat on which queue item i left the rack. This is
// also the entire undo log: the only other possible last action is one tick.
function start(mode, slots) {
  return { mode, slots, order: parcelOrder(mode, slots), beat: 0, columns: [] };
}

function options({ order, slots, columns, beat }) {
  const next = order[columns.length];
  const done = next === undefined;
  const target = done ? -1 : lane(next, slots);
  const used = columns.some((column, i) => column === beat && lane(order[i], slots) === target);
  return {
    next, target, done,
    send: !done && !used,
    tick: !done && columns.at(-1) === beat,
    undo: columns.length > 0,
    reset: columns.length > 0,
  };
}

function step(state, action) {
  const { mode, slots, columns, beat } = state;
  if (action === mode || action === String(slots)) return state;
  if (action === 'serial' || action === 'batch') return start(action, slots);
  if (action === '1' || action === '2' || action === '4') return start(mode, Number(action));
  if (!options(state)[action]) return state;
  switch (action) {
    case 'send': return { ...state, columns: [...columns, beat] };
    case 'tick': return { ...state, beat: beat + 1 };
    case 'undo': return columns.at(-1) === beat
      ? { ...state, columns: columns.slice(0, -1) }
      : { ...state, beat: beat - 1 };
    case 'reset': return start(mode, slots);
    default: return state;
  }
}

// Build a plate only when a result is requested, never while scrubbing.
// At each fork, send puts the next item in an earlier column than tick.
// Visiting it first thus yields lexicographic order within every beat group.
const plates = [];
function indexPlate(mode, slots) {
  const groups = new Map();
  function visit(state) {
    const allowed = options(state);
    if (allowed.done) {
      const beats = state.beat + 1;
      if (!groups.has(beats)) groups.set(beats, []);
      groups.get(beats).push(state.columns);
      return;
    }
    if (allowed.send) visit(step(state, 'send'));
    if (allowed.tick) visit(step(state, 'tick'));
  }
  visit(start(mode, slots));
  return groups;
}

// Both one-slot settings are the same plate. Membership checks the entire
// schedule, including the initial zero, contiguous beats and lane conflicts.
export function parcelResult(mode, slots, columns) {
  const index = slotCounts.indexOf(slots);
  if (index < 0 || (mode !== 'serial' && mode !== 'batch')) {
    throw new RangeError('Invalid parcel setting');
  }
  if (!Array.isArray(columns) || columns.length !== 8 || !Number.isInteger(columns[7])) {
    throw new RangeError('Expected eight parcel columns');
  }
  const plate = mode === 'batch' && slots !== 1 ? index + 2 : index;
  const groups = plates[plate] ??= indexPlate(mode, slots);
  const beats = columns[7] + 1;
  const group = groups.get(beats) ?? [];
  const ordinal = group.findIndex(path => path.every((column, i) => column === columns[i]));
  if (ordinal < 0) throw new RangeError('Invalid parcel schedule');
  return { plate, beats, ordinal, count: group.length };
}

// Taking the longest legal prefix on each beat is optimal: cutting that
// prefix out of any partition can't increase the beats needed for the rest.
function demonstration(initial) {
  const frames = [initial];
  while (!options(frames.at(-1)).done) {
    const state = frames.at(-1);
    frames.push(step(state, options(state).send ? 'send' : 'tick'));
  }
  return frames;
}

const first = demonstration(start('serial', 2));
const second = demonstration(start('batch', 4));
const clamp = value => Math.max(0, Math.min(1, value));
const ease = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

// Each stroke leaves a still interval for reading the new arrangement. A
// frame is evaluated from absolute progress, never integrated from deltas.
function run(frames, chapter, t) {
  const position = clamp(t) * (frames.length - 1);
  const i = Math.floor(position);
  const from = frames[i];
  const to = frames[i + 1] ?? from;
  const travel = clamp((position - i) / 0.67);
  return { from, to, chapter, travel, sweep: false };
}

function exchange(from, to, chapter, travel) {
  return { from, to, chapter: travel < 0.5 ? chapter : chapter + 1, travel, sweep: true };
}

function score(t) {
  if (t < 0.47) return run(first, 0, (t - 0.045) / 0.38);
  if (t < 0.55) return exchange(first.at(-1), second[0], 0, (t - 0.47) / 0.08);
  if (t < 0.88) return run(second, 1, (t - 0.575) / 0.255);
  if (t < 0.96) return exchange(second.at(-1), first[0], 1, (t - 0.88) / 0.08);
  return run(first, 2, 0);
}

function location(state, id) {
  const i = state.order.indexOf(id);
  const column = state.columns[i];
  if (column === undefined) return [200 + 100 * i, i === state.columns.length ? 121 : 127];
  return [200 + 100 * column, 292 + 100 * lane(id, state.slots)];
}

function place(pin, id, { from, to, travel, sweep }) {
  const [x, y] = location(from, id);
  const [endX, endY] = location(to, id);
  // On a change of setting, lift the sorts out of the channels in a wave.
  const u = sweep ? clamp((travel - id * 0.037) / 0.74) : travel;
  const k = ease(u);
  const lift = Math.abs(y - endY) < 10 ? 0 : 4 * u * (1 - u);
  const tx = mix(x, endX, k);
  const ty = mix(y, endY, k) - lift * (sweep ? 58 : 34);
  const motion = lift ? ` rotate(${(sweep ? 6 : -5) * lift}) scale(${1 + 0.065 * lift})` : '';
  attr(pin, 'transform', `translate(${tx} ${ty})${motion}`);
}

const messages = {
  en: { begin: 'Send first', wait: 'Busy · next beat', more: 'Same beat OK', done: 'All sent', in: 'in', out: 'out' },
  zh: { begin: '先发一枚', wait: '槽已用，走一拍', more: '同拍可再发', done: '已发完', in: '入', out: '出' },
};

function attr(node, name, value) {
  if (node.getAttribute(name) !== String(value)) node.setAttribute(name, String(value));
}

function text(node, value) {
  if (node.textContent !== String(value)) node.textContent = String(value);
}

function announceResult(root, { mode, slots, columns }) {
  const doc = root.ownerDocument;
  const flags = doc?.documentElement?.classList;
  if (flags?.contains('directing') || flags?.contains('recording')) return;
  const CustomEvent = doc?.defaultView?.CustomEvent ?? globalThis.CustomEvent;
  if (typeof root.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
  const detail = parcelResult(mode, slots, columns);
  root.dispatchEvent(new CustomEvent('parcel-result', { detail, bubbles: true }));
}

export function mountParcelSlate(root) {
  const elements = name => Array.from(root.querySelectorAll(`[data-ps-${name}]`));
  const pins = elements('pin');
  const feeds = elements('feed');
  const lanes = elements('lane');
  const copies = elements('copy');
  const buttons = elements('action');
  const [hand] = elements('hand');
  const [cursor] = elements('cursor');
  const [count] = elements('count');
  const [next] = elements('next');
  const [hint] = elements('hint');
  const en = root.getAttribute('lang') === 'en';
  const words = en ? messages.en : messages.zh;
  let state;
  let chapter;
  let last = 0;
  let manual = false;
  let disposed = false;

  function describe(current, page) {
    const { order, columns, beat, slots, mode } = current;
    const opts = options(current);
    const status = opts.done ? 'done' : !opts.send ? 'wait' : opts.tick ? 'more' : 'begin';
    copies.forEach((copy, i) => attr(copy, 'aria-hidden', i !== page));
    feeds.forEach((feed, i) => {
      text(feed, letter(lane(order[i], slots)));
      attr(feed, 'data-state', i < columns.length ? 'sent' : i === columns.length ? 'next' : 'ready');
    });
    lanes.forEach((row, i) => {
      attr(row, 'data-open', i < slots);
      attr(row, 'data-light', i !== opts.target ? 'off' : opts.send ? 'go' : 'stop');
    });
    text(count, beat + 1);
    if (opts.done) {
      text(next, words.done);
    } else {
      const direction = opts.next % 2 ? words.out : words.in;
      const box = Math.floor(opts.next / 2) + 1;
      text(next, `${box}${en ? ' ' : ''}${direction} → ${letter(opts.target)}`);
    }
    attr(next, 'data-wait', status === 'wait');
    text(hint, opts.done ? '' : words[status]);
    for (const button of buttons) {
      const key = button.getAttribute('data-ps-action');
      if (button.hasAttribute('aria-pressed')) {
        attr(button, 'aria-pressed', key === mode || key === String(slots));
      } else if (button.disabled !== !opts[key]) {
        button.disabled = !opts[key];
      }
    }
  }

  function render(frame) {
    const { from, to, travel, sweep } = frame;
    const current = travel >= (sweep ? 0.5 : 1) ? to : from;
    if (current !== state || chapter !== frame.chapter) describe(current, frame.chapter);
    state = current;
    chapter = frame.chapter;
    pins.forEach((pin, id) => place(pin, id, frame));
    const k = ease(travel);
    const beat = mix(from.beat, to.beat, k);
    const issued = mix(from.columns.length, to.columns.length, k);
    attr(hand, 'transform', `rotate(${issued * 45 + beat * 15})`);
    attr(cursor, 'transform', `translate(${200 + 100 * beat} 210)`);
  }

  function choose(event) {
    if (disposed) return;
    const key = event.currentTarget.getAttribute('data-ps-action');
    const updated = step(state, key);
    if (updated === state) return;
    manual = true;
    render({ from: updated, to: updated, chapter, travel: 0, sweep: false });
    // Only the successful last button stroke publishes, including a re-send
    // after undo. Rendering or seeking a completed demonstration never does.
    if (key === 'send' && updated.columns.length === updated.order.length) {
      announceResult(root, updated);
    }
  }

  function paint(t) {
    if (disposed) return;
    const progress = Number.isFinite(t) ? clamp(t) : 0;
    const flags = root.ownerDocument?.documentElement?.classList;
    const explicitHostPaint = flags?.contains('directing') || flags?.contains('recording');
    // Resize, font loading and sticky remeasurement can all replay a frame.
    // A reader owns that position until the host actually moves on. Director
    // and recording paints reclaim the frame even at unchanged progress.
    if (manual && !explicitHostPaint && Math.abs(last - progress) < 1e-7) return;
    manual = false;
    last = progress;
    const frame = score(progress);
    if (flags && !flags.contains('moving')) {
      // Reduced-motion hosts can still seek to an illustration, but never
      // leave a sort suspended over a different channel.
      frame.travel = frame.travel >= 0.5 ? 1 : 0;
    }
    render(frame);
  }

  paint(0);
  buttons.forEach(button => button.addEventListener('click', choose));
  return {
    paint,
    destroy() {
      if (disposed) return;
      disposed = true;
      buttons.forEach(button => button.removeEventListener('click', choose));
    },
  };
}
