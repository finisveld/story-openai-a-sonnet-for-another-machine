import assert from 'node:assert/strict';
import test from 'node:test';
import { hourCoins } from './hour-coins.mjs';

const grid = [50, 92, 134, 176, 218, 260].flatMap(y =>
  [40, 86, 132, 178, 224, 270].map(x => ({ x, y, angle: 0, scale: 1 }))
);
const paidGrid = grid.map(coin => ({ ...coin, x: coin.x + 430 }));

test('rejects non-integers and out-of-range totals and costs', () => {
  for (const total of [0, 37, 1.5, NaN, Infinity, '6', undefined]) {
    assert.throws(() => hourCoins(total, 0), RangeError);
  }
  for (const cost of [-1, 7, 0.5, NaN, Infinity, '1', undefined]) {
    assert.throws(() => hourCoins(6, cost), RangeError);
  }
});

test('every valid pair starts on the left and pays from the last coin first', () => {
  for (let total = 1; total <= 36; total++) {
    for (let cost = 0; cost <= total; cost++) {
      const sample = hourCoins(total, cost);
      const left = total - cost;
      assert.deepEqual(sample(0), { coins: grid.slice(0, total), left: total, spent: 0 });
      assert.deepEqual(sample(1), {
        coins: grid.slice(0, left).concat(paidGrid.slice(0, cost).reverse()),
        left,
        spent: cost,
      });
    }
  }
});

test('clamps progress and supports seeking without sharing mutable poses', () => {
  const sample = hourCoins(8, 3);
  const expected = hourCoins(8, 3)(0.75);
  const frame = sample(0.75);
  for (const coin of frame.coins) coin.x = -1;
  frame.coins.pop();
  assert.deepEqual(sample(2), sample(1));
  assert.deepEqual(sample(-1), sample(0));
  assert.deepEqual(sample(0.75), expected);
});

test('departures overlap but start in reverse order across a row boundary', () => {
  const sample = hourCoins(8, 3);
  const early = sample(0.1).coins;
  assert.deepEqual(early.slice(0, 7), grid.slice(0, 7));
  assert.ok(early[7].x > grid[7].x);
  const later = sample(0.3).coins;
  assert.deepEqual(later.slice(0, 6), grid.slice(0, 6));
  assert.ok(later[6].x > grid[6].x);
  assert.ok(later[7].x > early[7].x && later[7].x < paidGrid[0].x);
});

test('a top-row flight arches upward and counts at x = 370, not at a fixed time', () => {
  const sample = hourCoins(6, 1);
  const mid = sample(0.5);
  assert.equal(mid.coins[5].x, 370);
  assert.ok(mid.coins[5].y < 50);
  assert.equal(sample(0.49).spent, 0);
  assert.equal(mid.spent, 1);
  assert.equal(hourCoins(1, 1)(0.5).spent, 0);
});

test('motion stays in bounds, preserves balances and never reverses a crossing', () => {
  for (const [total, cost] of [[1, 1], [8, 3], [36, 0], [36, 17], [36, 36]]) {
    const sample = hourCoins(total, cost);
    let previous = sample(0);
    for (let step = 1; step <= 400; step++) {
      const frame = sample(step / 400);
      const { coins, left, spent } = frame;
      assert.equal(coins.length, total);
      assert.equal(left + spent, total);
      assert.ok(previous.spent <= spent && spent <= cost);
      assert.equal(spent, coins.filter(coin => coin.x >= 370).length);
      coins.forEach((coin, i) => {
        const { x, y, angle, scale } = coin;
        assert.ok(x >= 0 && x <= 740 && y >= 0 && y <= 320);
        assert.ok(Number.isFinite(angle) && Number.isFinite(scale) && scale > 0);
        assert.ok(x >= previous.coins[i].x);
        assert.equal(x >= 370, i >= left);
        if (i < total - cost) assert.deepEqual(coin, grid[i]);
      });
      previous = frame;
    }
  }
});

import { mountCoins } from './hour-coins.mjs';

// Only the local tree operations used by the adapter, not a browser emulator.
class CoinElement {
  constructor(ownerDocument, tag) {
    this.ownerDocument = ownerDocument;
    this.tag = tag;
    this.parentElement = null;
    this.children = [];
    this.attributes = new Map();
    this.clicks = new Set();
    this.className = '';
    this.disabled = false;
    this.text = '';
    this.transformWrites = 0;
  }

  get classList() { return { contains: name => this.className.split(/\s+/).includes(name) }; }
  get textContent() { return this.text + this.children.map(n => n.textContent).join(''); }
  set textContent(value) {
    for (const child of this.children) child.parentElement = null;
    this.children.length = 0;
    this.text = String(value);
  }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  setAttribute(name, value) {
    if (name === 'transform') this.transformWrites++;
    this.attributes.set(name, String(value));
  }
  removeAttribute(name) { this.attributes.delete(name); }
  toggleAttribute(name, present) {
    if (!present) this.removeAttribute(name);
    else if (!this.attributes.has(name)) this.setAttribute(name, '');
  }

  insert(child, index = this.children.length) {
    const old = child.parentElement;
    if (old) old.children.splice(old.children.indexOf(child), 1);
    this.children.splice(index, 0, child);
    child.parentElement = this;
    return child;
  }
  append(...children) { for (const child of children) this.insert(child); }
  replaceWith(child) {
    const parent = this.parentElement;
    const index = parent.children.indexOf(this);
    parent.children.splice(index, 1);
    this.parentElement = null;
    parent.insert(child, index);
  }
  closest(selector) {
    for (let node = this; node; node = node.parentElement) {
      if (selector === 'defs' && node.tag === 'defs') return node;
      if (selector.startsWith('.') && node.classList.contains(selector.slice(1))) return node;
    }
    return null;
  }
  addEventListener(type, fn) {
    assert.equal(type, 'click');
    this.clicks.add(fn);
  }
  removeEventListener(type, fn) {
    assert.equal(type, 'click');
    this.clicks.delete(fn);
  }
  click() {
    if (this.disabled) return;
    const parent = this.parentElement;
    for (const fn of this.clicks) fn();
    parent?.click();
  }
  press(key) {
    // Model the native activation contract; there should be no extra key handler.
    assert.equal(this.tag, 'button');
    assert.equal(this.type, 'button');
    if (key === 'Enter' || key === ' ') this.click();
  }
}

function accountFixture(classes = '', lang = 'zh-CN') {
  const observers = new Set();
  class Observer {
    constructor(callback) { this.callback = callback; }
    observe(target, options) {
      assert.equal(target, html);
      assert.deepEqual(options, { attributes: true, attributeFilter: ['class', 'lang'] });
      observers.add(this);
    }
    disconnect() { observers.delete(this); }
  }
  const doc = {
    createElement: tag => new CoinElement(doc, tag),
    defaultView: { MutationObserver: Observer },
  };
  const make = doc.createElement;
  const html = make('html');
  doc.documentElement = html;
  html.className = classes;
  html.lang = lang;
  const host = html.insert(make('main'));
  const root = host.insert(make('section'));
  root.className = 'class-trip';
  root.setAttribute('data-motion', 'coins');
  const stage = root.insert(make('figure'));
  stage.className = 'class-stage time-account';
  stage.insert(make('figcaption'));
  const svg = stage.insert(make('svg'));
  const template = svg.insert(make('defs')).insert(make('use'));
  svg.insert(make('line'));
  const faces = Array.from({ length: 36 }, () => svg.insert(make('use')));
  for (const face of [template, ...faces]) face.setAttribute('href', '#coin-face');
  faces[0].setAttribute('x', '10');
  faces[0].setAttribute('y', '20');
  faces[0].setAttribute('transform', 'translate(3 4)');
  faces[0].setAttribute('data-hour-spent', 'original');
  const row = stage.insert(make('div'));
  const spans = [row.insert(make('span')), row.insert(make('span'))];
  const numbers = spans.map(span => span.insert(make('b')));
  numbers[0].textContent = '三十六';
  numbers[1].textContent = '零';
  stage.insert(make('small'));

  // Bind only the selectors from the supplied markup contract.
  root.querySelector = selector => selector === ':scope > figure.class-stage.time-account' ? stage : null;
  stage.querySelector = selector => selector === ':scope > svg' ? svg : null;
  svg.querySelectorAll = selector => selector === 'use[href="#coin-face"]' ? [template, ...faces] : [];
  stage.querySelectorAll = selector => selector === ':scope > div > span > b'
    ? spans.flatMap(span => span.children.filter(child => child.tag === 'b')) : [];
  function flushMode() {
    for (const observer of observers) observer.callback();
  }
  return { html, host, root, template, faces, spans, numbers, observers, flushMode };
}

function checkAccount({ faces, numbers }, t) {
  const { coins, left, spent } = hourCoins(36, 12)(t);
  assert.deepEqual(numbers.map(n => n.textContent), [String(left), String(spent)]);
  faces.forEach((face, i) => {
    const { x, y, angle, scale } = coins[i];
    const transform = face.getAttribute('transform');
    const parts = /^translate\((\S+) (\S+)\) rotate\((\S+)\) scale\((\S+)\)$/.exec(transform);
    assert.ok(parts, transform);
    assert.deepEqual(parts.slice(1).map(Number), [x, y, angle * 180 / Math.PI, scale]);
    assert.equal(face.attributes.has('data-hour-spent'), x >= 370);
  });
}

test('the director paints centered SVG poses, including reverse and repeated seeks', () => {
  const scene = accountFixture('moving directing');
  const { paint, destroy } = mountCoins(scene.root);
  checkAccount(scene, 0);
  assert.equal(scene.faces[0].getAttribute('x'), null);
  assert.equal(scene.faces[0].getAttribute('y'), null);
  assert.equal(scene.template.getAttribute('transform'), null);
  assert.ok(scene.numbers.every(number => number.parentElement.disabled));
  for (const t of [0.09, 0.5, 1, 2, 0.73, 0.27, -1, NaN]) {
    paint(t);
    checkAccount(scene, t);
  }
  const writes = scene.faces.map(face => face.transformWrites);
  paint(0);
  assert.deepEqual(scene.faces.map(face => face.transformWrites), writes);
  destroy();
});

test('paint also picks up mode changes in a document without a window', () => {
  const scene = accountFixture();
  scene.root.ownerDocument.defaultView = null;
  const { paint, destroy } = mountCoins(scene.root);
  const counts = () => scene.numbers.map(n => n.textContent);
  assert.deepEqual(counts(), ['36', '0']);
  paint(0.5);
  const start = scene.numbers[0].parentElement;
  start.press('Enter');
  checkAccount(scene, 0);
  scene.html.className = 'directing';
  paint(0.5);
  assert.deepEqual(counts(), ['30', '6']);
  assert.equal(start.disabled, true);
  scene.html.className = 'moving';
  paint(1);
  assert.deepEqual(counts(), ['24', '12']);
  start.press('Enter');
  assert.deepEqual(counts(), ['36', '0']);
  destroy();
});

test('manual previews survive repeated paints until scroll progress actually changes', () => {
  for (const classes of ['', 'moving']) {
    const scene = accountFixture(classes);
    const { paint, destroy } = mountCoins(scene.root);
    const [start, end] = scene.numbers.map(n => n.parentElement);
    assert.match(start.textContent, /回看初始/);
    assert.match(end.textContent, /回看结束/);
    paint(0.45);
    scene.numbers[1].click();
    checkAccount(scene, 1);
    paint(0.45);
    paint(0.45);
    checkAccount(scene, 1);
    scene.numbers[0].click();
    paint(0.45);
    checkAccount(scene, 0);
    paint(0.451); // The poses change even if the integer balances do not.
    checkAccount(scene, 0.451);
    end.press(' ');
    checkAccount(scene, 1);
    paint(0.44);
    checkAccount(scene, 0.44);
    paint(1);
    start.press('Enter');
    paint(2); // Still the same clamped endpoint.
    checkAccount(scene, 0);
    paint(0.9);
    checkAccount(scene, 0.9);
    destroy();
    assert.equal(start.clicks.size + end.clicks.size, 0);
  }
});

test('only the document sets language and playback, without losing a reading preview', () => {
  const scene = accountFixture('moving', 'en');
  scene.host.className = 'directing recording';
  const { paint, destroy } = mountCoins(scene.root);
  const [start, end] = scene.numbers.map(n => n.parentElement);
  const labels = () => [start, end].map(button => button.children[1].textContent);
  assert.deepEqual(labels(), ['Start', 'End']);
  end.click();
  paint(0);
  checkAccount(scene, 1);
  scene.html.lang = 'zh-Hant';
  scene.html.className = '';
  scene.flushMode();
  assert.deepEqual(labels(), ['回看初始', '回看结束']);
  checkAccount(scene, 1);
  scene.html.lang = 'EN-GB';
  scene.flushMode();
  assert.deepEqual(labels(), ['Start', 'End']);
  checkAccount(scene, 1);
  destroy();
});

test('directing and recording take over at unchanged progress without replacing control boxes', () => {
  const scene = accountFixture('moving');
  const { paint, destroy } = mountCoins(scene.root);
  const buttons = scene.numbers.map(n => n.parentElement);
  const labels = buttons.map(button => button.children[1]);
  function checkControls(disabled) {
    buttons.forEach((button, i) => {
      assert.equal(button.disabled, disabled);
      assert.equal(scene.spans[i].children[0], button);
      assert.equal(button.children[0], scene.numbers[i]);
      assert.equal(button.children[1], labels[i]);
      assert.ok(labels[i].textContent);
    });
  }
  for (const mode of ['directing', 'recording', 'directing recording']) {
    paint(0.45);
    buttons[1].click();
    checkAccount(scene, 1);
    scene.html.className = `moving ${mode}`;
    if (mode === 'directing') buttons[0].click(); // Before the class observer runs.
    else scene.flushMode();
    checkControls(true);
    checkAccount(scene, 0.45);
    paint(0.45);
    paint(0.6);
    buttons[1].press('Enter');
    checkAccount(scene, 0.6);
    scene.html.className = 'moving';
    scene.flushMode(); // No further director frame is required.
    checkControls(false);
    checkAccount(scene, 0.6);
    buttons[0].press(' ');
    checkAccount(scene, 0);
  }
  destroy();
});

test('remount replaces only its own controller; teardown restores the authored markup', () => {
  const a = accountFixture();
  const b = accountFixture();
  const original = a.faces.map(face => new Map(face.attributes));
  const stale = mountCoins(a.root);
  const other = mountCoins(b.root);
  const current = mountCoins(a.root);
  assert.equal(a.observers.size, 1);
  stale.destroy();
  stale.paint(1);
  checkAccount(a, 0);
  current.paint(1);
  checkAccount(b, 0);
  const button = a.numbers[1].parentElement;
  current.destroy();
  current.destroy();
  current.paint(0.5);
  button.click();
  assert.equal(a.observers.size, 0);
  assert.deepEqual(a.faces.map(face => face.attributes), original);
  assert.deepEqual(a.numbers.map(n => n.textContent), ['三十六', '零']);
  a.spans.forEach((span, i) => assert.equal(span.children[0], a.numbers[i]));
  other.paint(0.75);
  checkAccount(b, 0.75);
  other.destroy();
});

test('incomplete markup remains static, without partial mounts', () => {
  for (const missing of ['faces', 'spans']) {
    const scene = accountFixture();
    scene[missing].pop();
    const controller = mountCoins(scene.root);
    controller.paint(1);
    controller.destroy();
    assert.equal(scene.faces[0].getAttribute('transform'), 'translate(3 4)');
    assert.equal(scene.numbers[0].textContent, '三十六');
    assert.equal(scene.observers.size, 0);
  }
});
