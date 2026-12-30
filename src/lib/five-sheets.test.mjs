import assert from 'node:assert/strict';
import test from 'node:test';
import { sheetStack } from './five-sheets.mjs';

const row = [120, 310, 500, 690, 880].map(x => ({
  x, y: 240, turn: 0, scale: 1, opacity: 1,
}));

test('both stacks are centered and sheet zero goes from front to back', () => {
  const start = sheetStack(0);
  const end = sheetStack(1);
  assert.deepEqual(start[0], { x: 490, y: 232, turn: -6, scale: 1, opacity: 1 });
  assert.deepEqual(end[0], { x: 504, y: 246, turn: 0, scale: 0.94, opacity: 0.8 });

  for (const stack of [start, end]) {
    assert.equal(stack.reduce((sum, s) => sum + s.x, 0) / 5, 500);
    assert.equal(stack.reduce((sum, s) => sum + s.y, 0) / 5, 240);
    assert.ok(stack.every(s => Math.abs(s.x - 500) <= 10 && Math.abs(s.y - 240) <= 8));
  }
  assert.equal(new Set(start.map(s => s.turn)).size, 5);
  assert.ok(end.every(s => s.turn === 0));
  assert.ok(start.slice(1).every(s => s.scale < start[0].scale));
  assert.ok(end.slice(1).every(s => s.scale > end[0].scale && s.opacity > end[0].opacity));
});

test('the proof row stays exactly still from 0.42 through 0.58 inclusive', () => {
  for (let tick = 420; tick <= 580; tick++) {
    assert.deepEqual(sheetStack(tick / 1000), row);
  }
});

test('motion is staggered on both sides of the hold', () => {
  const opening = sheetStack(0.01);
  assert.ok(opening[0].x < sheetStack(0)[0].x);
  assert.deepEqual(opening.slice(1), sheetStack(0).slice(1));

  const arriving = sheetStack(0.41);
  assert.deepEqual(arriving.slice(0, 4), row.slice(0, 4));
  assert.ok(arriving[4].x < row[4].x);

  const binding = sheetStack(0.59);
  assert.ok(binding[0].x > row[0].x && binding[0].y > 240);
  assert.deepEqual(binding.slice(1), row.slice(1));
  assert.ok(sheetStack(0.62)[4].x < row[4].x);
});

test('progress clamps at both ends', () => {
  for (const p of [-Infinity, -0.1, NaN]) assert.deepEqual(sheetStack(p), sheetStack(0));
  for (const p of [1.1, Infinity]) assert.deepEqual(sheetStack(p), sheetStack(1));
});

test('reverse scrolling and mutating a previous result do not change poses', () => {
  const samples = [0, 0.04, 0.21, 0.42, 0.5, 0.58, 0.74, 0.97, 1];
  const forward = samples.map(sheetStack);
  const other = sheetStack(0.21);
  other[0].x = -1;
  other.pop();
  for (let i = samples.length - 1; i >= 0; i--) {
    assert.deepEqual(sheetStack(samples[i]), forward[i]);
  }
});

test('all four transformed corners of every sheet stay on the canvas', () => {
  for (let tick = 0; tick <= 1000; tick++) {
    const p = tick / 1000;
    const sheets = sheetStack(p);
    assert.equal(sheets.length, 5);
    for (const [i, sheet] of sheets.entries()) {
      assert.deepEqual(Object.keys(sheet).sort(), ['opacity', 'scale', 'turn', 'x', 'y']);
      assert.ok(Object.values(sheet).every(Number.isFinite));
      const { x, y, turn, scale, opacity } = sheet;
      assert.ok(scale > 0 && scale <= 1);
      assert.ok(opacity >= 0 && opacity <= 1);
      const angle = turn * Math.PI / 180;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      for (const dx of [-75, 75]) {
        for (const dy of [-102.5, 102.5]) {
          const cx = x + scale * (dx * cos - dy * sin);
          const cy = y + scale * (dx * sin + dy * cos);
          assert.ok(cx >= 0 && cx <= 1000 && cy >= 0 && cy <= 480,
            `sheet ${i} at ${p}: corner (${cx}, ${cy})`);
        }
      }
    }
  }
});

import { mountSheets } from './five-sheets.mjs';

// Only the DOM surface used by the player. In particular, reparenting a node
// loses focus and hidden reflects an attribute, just as in the browser.
class ProofNode {
  constructor(attributes = {}) {
    this.attrs = new Map(Object.entries(attributes));
    this.children = [];
    this.listeners = new Map();
  }
  getAttribute(key) { return this.attrs.get(key) ?? null; }
  setAttribute(key, value) { this.attrs.set(key, String(value)); }
  removeAttribute(key) { this.attrs.delete(key); }
  get hidden() { return this.attrs.has('hidden'); }
  set hidden(value) {
    if (value) this.setAttribute('hidden', '');
    else this.removeAttribute('hidden');
  }
  getRootNode() { return this.parentNode?.getRootNode() ?? this; }
  focus() { this.getRootNode().activeElement = this; }
  appendChild(node) { return this.insertBefore(node, null); }
  insertBefore(node, next) {
    if (node.parentNode) {
      const root = node.getRootNode();
      if (root.activeElement === node) root.activeElement = null;
      const siblings = node.parentNode.children;
      siblings.splice(siblings.indexOf(node), 1);
    }
    node.parentNode = this;
    const offset = next === null ? this.children.length : this.children.indexOf(next);
    assert.ok(offset >= 0);
    this.children.splice(offset, 0, node);
    return node;
  }
  querySelectorAll(selector) {
    const attr = selector.slice(1, -1);
    return this.children.flatMap(node => [
      ...(node.attrs.has(attr) ? [node] : []), ...node.querySelectorAll(selector),
    ]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  addEventListener(type, fn) { this.listeners.set(fn, type); }
  removeEventListener(type, fn) {
    if (this.listeners.get(fn) === type) this.listeners.delete(fn);
  }
  fire(type, init = {}) {
    const event = { ...init, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    for (const [fn, name] of this.listeners) if (type === name) fn(event);
    return event.defaultPrevented;
  }
}

function proofTrip() {
  const root = new ProofNode({ 'data-motion': 'sheets', 'data-travel': '15000' });
  const layer = root.appendChild(new ProofNode({ 'data-sheet-layer': '' }));
  const sheets = row.map(({ x }, i) => layer.appendChild(new ProofNode({
    'data-sheet': String(i), transform: `translate(${x} 240)`, 'aria-label': `Leaf ${i + 1}`,
  })));
  const readings = row.map((_, i) => {
    const reading = root.appendChild(new ProofNode({ 'data-reading': String(i) }));
    reading.hidden = i !== 2;
    return reading;
  });
  const snapshot = () => [root, layer, ...layer.children, ...readings].map(n => Object.fromEntries(n.attrs));
  function expectReading(index) {
    sheets.forEach((sheet, i) => {
      assert.equal(sheet.getAttribute('role'), 'button');
      assert.equal(sheet.getAttribute('aria-pressed'), String(i === index));
      assert.equal(sheet.getAttribute('tabindex'), i === index ? '0' : '-1');
      assert.equal(readings[i].hidden, i !== index);
    });
  }
  return { root, layer, sheets, readings, snapshot, expectReading };
}

test('the SVG uses centered, degree-based poses and keeps the push-in inside the frame', () => {
  const { root, layer, sheets } = proofTrip();
  const player = mountSheets(root);
  for (let tick = 0; tick <= 1000; tick++) {
    const p = tick / 1000;
    player.paint(p);
    const camera = layer.getAttribute('transform');
    const zoom = Number(camera.match(/^translate\(500 240\) scale\(([\d.]+)\) translate\(-500 -240\)$/)[1]);
    assert.ok(zoom >= 1 && zoom <= 1.5);
    if (p >= 0.42 && p <= 0.58) assert.equal(zoom, 1);
    const poses = sheetStack(p);
    let previous = 0;
    for (const node of layer.children) {
      const i = sheets.indexOf(node);
      const { x, y, turn, scale, opacity } = poses[i];
      assert.equal(node.getAttribute('transform'), `translate(${x} ${y}) rotate(${turn}) scale(${scale})`);
      assert.equal(Number(node.getAttribute('opacity')), opacity);
      assert.ok(scale >= previous, `paint order at ${p}`);
      previous = scale;
      const angle = Math.abs(turn) * Math.PI / 180;
      const dx = scale * (75 * Math.cos(angle) + 102.5 * Math.sin(angle));
      const dy = scale * (75 * Math.sin(angle) + 102.5 * Math.cos(angle));
      assert.ok(zoom * (Math.abs(x - 500) + dx) <= 500);
      assert.ok(zoom * (Math.abs(y - 240) + dy) <= 240);
    }
  }
  player.destroy();
});

test('scrubbing rotates the reading, reverses exactly and never steals focus', () => {
  const { root, sheets, layer, snapshot, expectReading } = proofTrip();
  const { paint, destroy } = mountSheets(root);
  expectReading(2);
  const samples = [[0, 0], [0.35, 1], [0.42, 2], [0.58, 3], [0.66, 4], [1, 1]];
  const frames = samples.map(([p, index]) => {
    paint(p);
    expectReading(index);
    return snapshot();
  });
  assert.equal(layer.children[0], sheets[0]);
  assert.equal(layer.children.at(-1), sheets[1]);
  paint(Infinity);
  assert.deepEqual(snapshot(), frames.at(-1));
  for (let i = samples.length - 1; i >= 0; i--) {
    paint(samples[i][0]);
    assert.deepEqual(snapshot(), frames[i]);
  }
  for (const p of [-1, NaN, undefined]) {
    paint(p);
    assert.deepEqual(snapshot(), frames[0]);
  }
  assert.equal(root.activeElement, undefined);
  destroy();
});

test('a tap survives repeated frames and jitter, then yields to renewed travel in either direction', () => {
  const { root, sheets, layer, expectReading } = proofTrip();
  const { paint, destroy } = mountSheets(root);
  for (const direction of [-1, 1]) {
    paint(0.5);
    sheets[4].fire('click');
    paint(0.5);
    paint(0.5 + direction * 0.001);
    expectReading(4);
    paint(0.5 + direction * 0.01);
    expectReading(2);
  }
  paint(1);
  for (const i of [2, 3, 4, 0, 1]) {
    layer.children.at(-1).fire('click');
    paint(1);
    expectReading(i);
    assert.equal(layer.children.at(-1), sheets[i]);
  }
  destroy();
});

test('roving keyboard controls stay local and reordering preserves real focus', () => {
  const { root, sheets, expectReading } = proofTrip();
  const { paint, destroy } = mountSheets(root);
  sheets[2].focus();
  for (const [key, target] of [['Home', 0], ['ArrowLeft', 4], ['ArrowRight', 0], ['End', 4], [' ', 4], ['Enter', 4], ['Escape', 2]]) {
    assert.ok(root.activeElement.fire('keydown', { key }));
    expectReading(target);
    assert.equal(root.activeElement, sheets[target]);
  }
  assert.equal(sheets[2].fire('keydown', { key: 'Tab' }), false);
  assert.equal(sheets[2].fire('keydown', { key: 'ArrowLeft', altKey: true }), false);
  paint(0.8);
  expectReading(1);
  assert.equal(root.activeElement, sheets[2]);
  destroy();
});

test('trips are independent; remount and repeated teardown restore the original static row', () => {
  const a = proofTrip();
  const b = proofTrip();
  a.sheets[1].setAttribute('opacity', '0.99');
  const initial = a.snapshot();
  const old = mountSheets(a.root);
  const other = mountSheets(b.root);
  old.paint(1);
  b.expectReading(2);
  const player = mountSheets(a.root);
  player.paint(0);
  old.destroy();
  old.paint(1);
  a.expectReading(0);
  a.sheets[0].fire('click');
  a.expectReading(1);
  b.expectReading(2);
  player.destroy();
  player.destroy();
  player.paint(1);
  a.sheets[3].fire('click');
  assert.ok(a.sheets.every(n => n.listeners.size === 0));
  assert.deepEqual(a.snapshot(), initial);
  other.destroy();
});

test('mismatched static markup fails before attaching any listeners', () => {
  assert.throws(() => mountSheets(null), TypeError);
  assert.throws(() => mountSheets(new ProofNode()), /five ordered/);
  const { root, readings, sheets, snapshot } = proofTrip();
  readings[3].setAttribute('data-reading', '4');
  const original = snapshot();
  assert.throws(() => mountSheets(root), /five ordered/);
  assert.deepEqual(snapshot(), original);
  assert.ok(sheets.every(n => n.listeners.size === 0));
});
