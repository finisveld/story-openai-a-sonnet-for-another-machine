import test from 'node:test';
import assert from 'node:assert/strict';
import { frostMap, mountFrostPath } from './frost-path.mjs';

const { edges, lanes, start, fork, join, sill } = frostMap;

// The actual printed path data, not a second drawing of the routes.
test('one stem, two arms, four crossings and one threshold, with no gaps', () => {
  const coordinates = d => d.match(/-?\d+(?:\.\d+)?/g).map(Number);
  assert.deepEqual([0, 1, 2, 3, 4].map(p => edges.filter(e => e.phase === p).length), [1, 2, 4, 4, 1]);
  for (const [i, lane] of lanes.entries()) {
    const path = edges.filter(e => e.members.includes(i));
    assert.deepEqual(path.map(e => e.phase), [0, 1, 2, 3, 4]);
    const points = [start, fork, lane.from, lane.stone, join, sill];
    path.forEach(({d}, j) => {
      const numbers = coordinates(d);
      assert.deepEqual(numbers.slice(0, 2), points[j]);
      assert.deepEqual(numbers.slice(-2), points[j + 1]);
    });
    const bridge = coordinates(path[3].d);
    assert.deepEqual(bridge.slice(2, 4), lane.bank);
    for (const [x, y] of [lane.bank, lane.stone]) {
      assert.equal(x, lane.x + (y - lane.y) * lane.skew);
    }
    assert.ok(lane.bank[1] < lane.y - 37 && lane.stone[1] > lane.y + 37);
    if (i) assert.ok(lane.stone[0] - lanes[i - 1].stone[0] > 800 * 0.18);
  }
});

// Only the DOM surface owned by the component. No browser, clock or layout.
class Element extends EventTarget {
  attrs = {};
  hidden = false;
  style = { removeProperty(name) { delete this[name]; } };
  getAttribute(name) { return this.attrs[name] ?? null; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  removeAttribute(name) { delete this.attrs[name]; }
  click() { this.dispatchEvent(new Event('click')); }
}

function plate(moving = true) {
  const root = new Element();
  const modes = new Set(moving ? ['moving'] : []);
  root.ownerDocument = { documentElement: { classList: { contains: c => modes.has(c) } } };
  const groups = {};
  const add = (name, values) => {
    const attr = `data-fp-${name}`;
    groups[`[${attr}]`] = values.map(value => {
      const el = new Element();
      el.setAttribute(attr, value);
      el.hidden = name === 'stone' || name === 'window';
      return el;
    });
    return groups[`[${attr}]`];
  };
  const keys = add('count', [1, 2, 4]);
  const leaves = add('leaf', [0, 1, 2]);
  const pins = add('stone', lanes.map((_, i) => i));
  const [windowButton] = add('window', ['']);
  const seals = add('seal', lanes.map((_, i) => i));
  const paper = add('tier', [...edges, ...lanes].map(item => item.tier));
  const ink = add('ink', edges.map((_, i) => i));
  const [light] = add('light', ['']);
  add('snow', [1, 2]);
  root.querySelectorAll = selector => groups[selector];
  const snapshot = () => [root, ...Object.values(groups).flat()].map(el =>
    [{...el.attrs}, el.hidden, el.style.left, el.style.top]);
  const initial = snapshot();
  const state = () => ({
    count: keys.filter(k => k.getAttribute('aria-pressed') === 'true').map(k => +k.getAttribute('data-fp-count')),
    leaf: leaves.filter(l => l.getAttribute('aria-hidden') === 'false').map(l => +l.getAttribute('data-fp-leaf')),
    stones: pins.filter(s => !s.hidden).map(s => +s.getAttribute('data-fp-stone')),
  });
  const offsets = () => ink.map(e => Number(e.getAttribute('stroke-dashoffset')));
  return {root, modes, keys, pins, windowButton, seals, paper, light, initial, snapshot, state, offsets};
}

test('same frame after arbitrary seeks, forward and backward; still holds at both ends', () => {
  const dom = plate();
  const { paint, destroy } = mountFrostPath(dom.root);
  const at = t => { paint(t); return dom.snapshot(); };
  const opening = at(0);
  assert.deepEqual(at(0.03), opening);
  const closing = at(1);
  assert.deepEqual(at(0.98), closing);
  assert.notDeepEqual(opening, closing);
  const stops = [0, 0.19, 0.2, 0.31, 0.38, 0.4, 0.5, 0.56, 0.73, 0.8, 0.88, 0.94, 1];
  const forward = stops.map(at);
  for (let i = stops.length - 1; i >= 0; i--) assert.deepEqual(at(stops[i]), forward[i]);
  assert.deepEqual(at(2), closing);
  assert.deepEqual(at(-1), opening);
  destroy();
});

test('available targets follow the forks and the ink crosses all decks in one phase', () => {
  const dom = plate();
  const { paint, destroy } = mountFrostPath(dom.root);
  assert.deepEqual(dom.state(), {count: [1], leaf: [0], stones: [1]});
  paint(0.29);
  assert.deepEqual(dom.state(), {count: [2], leaf: [1], stones: [1, 2]});
  paint(0.5);
  assert.deepEqual(dom.state(), {count: [4], leaf: [1], stones: [0, 1, 2, 3]});
  paint(0.69);
  const offsets = dom.offsets();
  const crossing = offsets.filter((_, i) => edges[i].phase === 3);
  assert.ok(crossing[0] > 0 && crossing[0] < 1);
  assert.equal(new Set(crossing).size, 1);
  assert.ok(offsets.every((v, i) => edges[i].phase === 3 || v === Number(edges[i].phase === 4)));
  paint(1);
  assert.deepEqual(dom.state(), {count: [4], leaf: [2], stones: [0, 1, 2, 3]});
  assert.ok(dom.offsets().every(x => x === 0));
  assert.equal(dom.light.getAttribute('opacity'), '1');
  destroy();
});

test('count and stone choices survive repaint, but not a new scroll position in either direction', () => {
  const dom = plate();
  const { paint, destroy } = mountFrostPath(dom.root);
  paint(0.3);
  for (const [k, n] of [1, 2, 4].entries()) {
    dom.keys[k].click();
    const available = dom.state().stones;
    assert.equal(available.length, n);
    assert.deepEqual(dom.state().count, [n]);
    for (const i of available) {
      const pin = dom.pins[i];
      assert.equal(parseFloat(pin.style.left) * 8, lanes[i].stone[0]);
      assert.equal(parseFloat(pin.style.top) * 8, lanes[i].stone[1]);
      pin.click();
      assert.equal(pin.getAttribute('aria-pressed'), 'true');
      assert.equal(dom.seals[i].getAttribute('opacity'), '1');
      assert.deepEqual(dom.offsets(), edges.map(e => Number(!e.members.includes(i))));
      const chosen = dom.snapshot();
      paint(0.3);
      assert.deepEqual(dom.snapshot(), chosen);
      pin.click();
      assert.deepEqual(dom.offsets(), edges.map(e => Number(e.tier > n)));
    }
  }
  dom.pins[3].click();
  paint(0.1 + 0.2);
  assert.equal(dom.pins[3].getAttribute('aria-pressed'), 'true');
  paint(0.299);
  assert.deepEqual(dom.state(), {count: [2], leaf: [1], stones: [1, 2]});
  assert.ok(dom.seals.every(el => el.getAttribute('opacity') === '0'));
  dom.keys[0].click();
  paint(0.301);
  assert.deepEqual(dom.state().count, [2]);
  destroy();
});

test('window clears each stone back to its own overview, then opens all four paths', () => {
  const dom = plate(false);
  const { destroy } = mountFrostPath(dom.root);
  assert.equal(dom.windowButton.hidden, false);
  for (const key of dom.keys) {
    key.click();
    const overview = dom.snapshot();
    for (const i of dom.state().stones) {
      dom.pins[i].click();
      assert.equal(dom.pins[i].getAttribute('aria-pressed'), 'true');
      dom.windowButton.click();
      assert.deepEqual(dom.snapshot(), overview);
    }
    dom.windowButton.click();
    assert.deepEqual(dom.state(), {count: [4], leaf: [2], stones: [0, 1, 2, 3]});
    assert.ok(dom.offsets().every(v => v === 0));
  }
  destroy();
});

test('window opens four paths directly from a partial frame without changing later seeks', () => {
  const dom = plate();
  const { paint, destroy } = mountFrostPath(dom.root);
  paint(0.69);
  const crossing = dom.snapshot();
  paint(0.29);
  const fork = dom.snapshot();
  dom.windowButton.click();
  assert.deepEqual(dom.state(), {count: [4], leaf: [2], stones: [0, 1, 2, 3]});
  assert.ok(dom.offsets().every(v => v === 0));
  const expanded = dom.snapshot();
  paint(0.29);
  assert.deepEqual(dom.snapshot(), expanded);
  paint(0.69);
  assert.deepEqual(dom.snapshot(), crossing);
  paint(0.29);
  assert.deepEqual(dom.snapshot(), fork);
  destroy();
});

test('still reader can explore; switching motion re-evaluates the same position', () => {
  const dom = plate(false);
  const { paint, destroy } = mountFrostPath(dom.root);
  const still = dom.snapshot();
  paint(0.6);
  assert.deepEqual(dom.snapshot(), still);
  dom.keys[1].click();
  assert.deepEqual(dom.state().stones, [1, 2]);
  paint(0.7);
  dom.modes.add('moving');
  paint(0.7);
  assert.deepEqual(dom.state().stones, [0, 1, 2, 3]);
  destroy();
});

test('destroy restores the print and detaches handlers, including across remount', () => {
  const dom = plate();
  const first = mountFrostPath(dom.root);
  first.paint(1);
  dom.pins[0].click();
  first.destroy();
  first.destroy();
  assert.equal(dom.windowButton.hidden, true);
  dom.windowButton.click();
  dom.keys[1].click();
  first.paint(0.4);
  assert.deepEqual(dom.snapshot(), dom.initial);
  const second = mountFrostPath(dom.root);
  second.paint(0.51);
  dom.pins[0].click();
  assert.equal(dom.pins[0].getAttribute('aria-pressed'), 'true');
  dom.windowButton.click();
  assert.equal(dom.pins[0].getAttribute('aria-pressed'), 'false');
  second.destroy();
  assert.deepEqual(dom.snapshot(), dom.initial);
});
