import assert from 'node:assert/strict';
import test from 'node:test';
import { typeFlight } from './lead-type.mjs';

const start = [60, 156, 252, 348, 444, 540].map(x => ({
  x, y: 150, turn: 0, opacity: 1,
}));
const middle = start.slice(1, 5);
const end = [start[5], ...middle, start[0]];

test('progress clamps to exact resting poses in original glyph order', () => {
  for (const t of [-Infinity, -0.1, 0, NaN]) assert.deepEqual(typeFlight(t), start);
  for (const t of [1, 1.1, Infinity]) assert.deepEqual(typeFlight(t), end);
});

test('at halfway the first glyph passes above the row and the last below', () => {
  assert.deepEqual(typeFlight(0.5), [
    { x: 300, y: 40, turn: -5, opacity: 1 },
    ...middle,
    { x: 300, y: 260, turn: 5, opacity: 1 },
  ]);
});

test('the entire sweep keeps the middle fixed and all centers safely separated', () => {
  let previousX = 60;
  for (let step = 0; step <= 2048; step++) {
    const t = step / 2048;
    const row = typeFlight(t);
    assert.equal(row.length, 6);
    assert.deepEqual(row.slice(1, 5), middle);
    assert.ok(row[0].x >= previousX);
    previousX = row[0].x;
    assert.ok(row[0].y <= 150 && row[5].y >= 150);
    assert.ok(Math.abs(row[0].x + row[5].x - 600) < 1e-9);
    assert.ok(Math.abs(row[0].y + row[5].y - 300) < 1e-9);

    for (const [i, glyph] of row.entries()) {
      const { x, y, turn, opacity } = glyph;
      assert.ok(x >= 34 && x <= 566 && y >= 34 && y <= 266, `bounds: ${i} at ${t}`);
      assert.ok(Math.abs(turn) <= 5);
      assert.equal(opacity, 1);
      for (let j = 0; j < i; j++) {
        const distance = Math.hypot(x - row[j].x, y - row[j].y);
        assert.ok(distance >= 70, `spacing: ${i} and ${j} at ${t}`);
      }
    }
  }
});

test('scrubbing backward reproduces the same poses with time-symmetric arcs', () => {
  const times = [0, 0.08, 0.25, 0.49, 0.5, 0.78, 0.93, 1];
  const forward = times.map(typeFlight);
  for (let i = times.length - 1; i >= 0; i--) {
    const row = typeFlight(times[i]);
    assert.deepEqual(row, forward[i]);
    const mirrored = typeFlight(1 - times[i]);
    for (const index of [0, 5]) {
      assert.ok(Math.abs(row[index].x + mirrored[index].x - 600) < 1e-9);
      assert.ok(Math.abs(row[index].y - mirrored[index].y) < 1e-9);
      assert.ok(Math.abs(row[index].turn - mirrored[index].turn) < 1e-9);
    }
  }
});

test('motion eases into and out of rest at both ends', () => {
  for (const [t, dt] of [[0, 0.001], [1, -0.001]]) {
    const rest = typeFlight(t);
    const near = typeFlight(t + dt);
    const farther = typeFlight(t + 2 * dt);
    for (const i of [0, 5]) {
      const travel = p => Math.hypot(p.x - rest[i].x, p.y - rest[i].y);
      // Halving the time step near rest should roughly quarter the motion.
      assert.ok(travel(near[i]) < 0.3 * travel(farther[i]));
      assert.ok(Math.abs(near[i].turn) < 0.3 * Math.abs(farther[i].turn));
    }
  }
});

import { mountType } from './lead-type.mjs';

// Only the events, direct-child selectors and inline declarations used here.
class LocalTarget {
  listeners = new Map();
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) {
    this.listeners.get(type)?.delete(fn);
  }
  fire(type, options = {}) {
    const event = {
      target: this, defaultPrevented: false, ...options,
      preventDefault() { this.defaultPrevented = true; },
    };
    for (let node = this; node; node = node.parent) {
      for (const fn of node.listeners.get(type) ?? []) fn(event);
    }
    return event;
  }
}

function element(selector, attrs = {}, ...children) {
  const el = Object.assign(new LocalTarget(), {
    attrs, children, textContent: '',
    matches: query => query === selector,
    getAttribute: key => attrs[key] ?? null,
    hasAttribute: key => Object.hasOwn(attrs, key),
    setAttribute(key, value) { attrs[key] = String(value); },
    removeAttribute(key) { delete attrs[key]; },
    querySelectorAll(query) {
      const parts = query.replace(/^:scope > /, '').split(' > ');
      return parts.reduce((nodes, part) => nodes.flatMap(node =>
        node.children.filter(child => child.matches(part))), [this]);
    },
    querySelector(query) { return this.querySelectorAll(query)[0] ?? null; },
  });
  for (const child of children) child.parent = el;
  return el;
}

function plate({ absolute = false, reduced = false } = {}) {
  const media = Object.assign(new LocalTarget(), { matches: reduced });
  const frames = new Map();
  let nextId = 0;
  const view = {
    matchMedia(query) {
      assert.equal(query, '(prefers-reduced-motion: reduce)');
      return media;
    },
    requestAnimationFrame(fn) { frames.set(nextId, fn); return nextId++; },
    cancelAnimationFrame(id) { frames.delete(id); },
  };
  function tick(time) {
    const pending = [...frames.values()];
    frames.clear();
    for (const fn of pending) fn(time);
  }

  const groups = start.map(({ x, y }, i) => {
    const rect = element('rect', {
      x: String((absolute ? x : 0) - 34), y: String((absolute ? y : 0) - 34),
      width: '68', height: '68',
    });
    const letter = element('text');
    letter.textContent = '我在桥头看你'[i];
    const attrs = absolute ? {} : { transform: `translate(${x},${y})` };
    return element('g', attrs, rect, element('rect'), letter);
  });
  const svg = element('svg', { viewBox: '0 0 600 300', role: 'img', 'aria-hidden': 'true' },
    element('defs', {}, element('g')), ...groups);
  const readings = element('div', {}, element('p'), element('p'));
  readings.children[0].textContent = 'I see you.';
  readings.children[1].textContent = 'You see me.';
  const stage = element('figure.class-stage.gold-stage', {}, element('figcaption'), svg, readings);
  const declarations = new Map();
  stage.style = {
    getPropertyValue: key => declarations.get(key)?.value ?? '',
    getPropertyPriority: key => declarations.get(key)?.priority ?? '',
    get cssText() { return [...declarations.keys()].join(';'); },
    setProperty(key, value, priority = '') {
      declarations.set(key, { value, priority });
      stage.setAttribute('style', this.cssText);
    },
    removeProperty(key) {
      declarations.delete(key);
      stage.setAttribute('style', this.cssText);
    },
  };
  const root = element('.class-trip.gold-trip[data-motion="turn"]', {}, stage);
  root.ownerDocument = { defaultView: view };
  return { root, stage, svg, groups, readings, media, frames, tick, view };
}

function checkFrame({ groups, stage, svg, readings }, t) {
  const row = typeFlight(t);
  for (const [i, { x, y, turn }] of row.entries()) {
    assert.equal(groups[i].attrs.transform, `translate(${x} ${y}) rotate(${turn})`);
    assert.equal(groups[i].attrs.opacity, '1');
  }
  assert.equal(svg.attrs['aria-pressed'], String(t >= 0.5));
  assert.equal(readings.children[0].attrs['aria-current'], String(t < 0.5));
  assert.equal(readings.children[1].attrs['aria-current'], String(t >= 0.5));
  assert.equal(stage.style.getPropertyValue('--lead-turn'), String((row[0].x - 60) / 480));
}

test('the mounted graphic is one button; scrubbing never replaces the two readings', () => {
  const p = plate();
  const controller = mountType(p.root);
  assert.equal(p.svg.attrs.role, 'button');
  assert.equal(p.svg.attrs.tabindex, '0');
  assert.ok(!p.svg.hasAttribute('aria-hidden'));
  assert.match(p.svg.attrs['aria-label'], /我在桥头看你.*交换/);
  checkFrame(p, 0);
  for (const t of [0.3, 0.5, 1, 0.875, 0.3, 0]) {
    controller.paint(t);
    checkFrame(p, t);
  }
  controller.paint(Infinity);
  checkFrame(p, 1);
  controller.paint(NaN);
  checkFrame(p, 0);
  assert.deepEqual(p.readings.children.map(n => n.textContent), ['I see you.', 'You see me.']);
  assert.equal(p.frames.size, 0);
  controller.destroy();
  assert.ok(!p.stage.hasAttribute('style'));
  assert.ok(p.readings.children.every(line => !line.hasAttribute('aria-current')));
});

test('the page language selects the hint and button name, never the printed glyphs', () => {
  const p = plate();
  const original = '我在桥头看你';
  p.svg.setAttribute('aria-label', original);
  p.svg.setAttribute('aria-labelledby', 'plate-title');
  for (const lang of ['en', 'EN-GB', 'zh-Hans']) {
    p.root.ownerDocument.documentElement = { lang };
    const controller = mountType(p.root);
    controller.paint(0.5);
    checkFrame(p, 0.5);
    const hint = p.readings.getAttribute('data-lead-hint');
    if (lang === 'zh-Hans') {
      assert.equal(hint, '点按活字，交换首尾');
      assert.equal(p.svg.attrs['aria-label'], `${original}，交换首尾活字`);
    } else {
      assert.equal(hint, 'Tap to swap the first and last characters.');
      assert.equal(p.svg.attrs['aria-label'], 'Swap the first and last characters');
    }
    assert.ok(!p.svg.hasAttribute('aria-labelledby'));
    assert.equal(p.groups.map(g => g.querySelector('text').textContent).join(''), original);
    controller.destroy();
    assert.equal(p.svg.attrs['aria-label'], original);
    assert.equal(p.svg.attrs['aria-labelledby'], 'plate-title');
    assert.ok(!p.readings.hasAttribute('data-lead-hint'));
  }
});

test('absolute SVG artwork rotates around the original block center', () => {
  const p = plate({ absolute: true });
  const controller = mountType(p.root);
  controller.paint(0.5);
  assert.equal(p.groups[0].attrs.transform, 'translate(300 40) rotate(-5) translate(-60 -150)');
  assert.equal(p.groups[5].attrs.transform, 'translate(300 260) rotate(5) translate(-540 -150)');
  controller.destroy();
  assert.ok(p.groups.every(g => !g.hasAttribute('transform')));
});

test('a glyph click starts at the displayed frame and survives identical host paints', () => {
  const p = plate();
  const controller = mountType(p.root);
  controller.paint(0.25);
  p.groups[3].querySelector('text').fire('click');
  p.tick(0);
  checkFrame(p, 0.25);
  controller.paint(0.25);
  p.tick(215);
  checkFrame(p, 0.5);
  p.tick(645);
  controller.paint(0.25);
  checkFrame(p, 1);
  assert.equal(p.frames.size, 0);

  p.groups[5].fire('click');
  p.tick(700);
  p.tick(915);
  checkFrame(p, 0.75);
  const [stale] = p.frames.values();
  controller.paint(0.4);
  assert.equal(p.frames.size, 0);
  stale(2000);
  checkFrame(p, 0.4);
  controller.destroy();
});

test('rapid activation reverses in place; keyboard activation handles only Enter and Space', () => {
  const p = plate();
  const controller = mountType(p.root);
  const key = (key, options) => p.svg.fire('keydown', { key, ...options }).defaultPrevented;
  assert.equal(key('Tab'), false);
  assert.equal(key('Enter', { ctrlKey: true }), false);
  assert.equal(p.frames.size, 0);
  assert.ok(key('Enter'));
  assert.ok(key('Enter', { repeat: true }));
  p.tick(0);
  p.tick(215);
  checkFrame(p, 0.25);
  assert.ok(key(' '));
  assert.equal(p.frames.size, 1);
  p.tick(216);
  checkFrame(p, 0.25);
  p.tick(323.5);
  checkFrame(p, 0.125);
  p.tick(431);
  checkFrame(p, 0);
  p.svg.fire('click');
  p.svg.fire('click');
  assert.equal(p.frames.size, 0);
  controller.destroy();
});

test('reduced motion snaps both inputs and can change during a replay', () => {
  const p = plate({ reduced: true });
  const controller = mountType(p.root);
  controller.paint(0.49);
  checkFrame(p, 0);
  controller.paint(0.5);
  checkFrame(p, 1);
  p.svg.fire('click');
  checkFrame(p, 0);
  assert.equal(p.frames.size, 0);
  controller.paint(0.25);
  p.media.matches = false;
  p.media.fire('change');
  checkFrame(p, 0.25);
  p.svg.fire('click');
  p.tick(0);
  p.tick(100);
  p.media.matches = true;
  p.media.fire('change');
  checkFrame(p, 1);
  assert.equal(p.frames.size, 0);
  controller.destroy();
});

test('destroy cancels even frame zero, restores author state and ignores late callbacks', () => {
  const p = plate();
  p.stage.style.setProperty('--lead-turn', '0.2', 'important');
  p.svg.setAttribute('aria-label', 'Original label');
  p.groups[0].setAttribute('opacity', '0.9');
  const savedSvg = { ...p.svg.attrs };
  const savedGroups = p.groups.map(g => ({ ...g.attrs }));
  const controller = mountType(p.root);
  p.stage.style.setProperty('--host', 'still here');
  p.svg.fire('click');
  const stale = p.frames.get(0);
  controller.destroy();
  controller.destroy();
  stale(100);
  controller.paint(0.7);
  p.svg.fire('click');
  assert.equal(p.frames.size, 0);
  assert.equal(p.media.listeners.get('change').size, 0);
  assert.equal(p.svg.listeners.get('click').size, 0);
  assert.equal(p.svg.listeners.get('keydown').size, 0);
  assert.deepEqual(p.svg.attrs, savedSvg);
  assert.deepEqual(p.groups.map(g => g.attrs), savedGroups);
  assert.equal(p.stage.style.getPropertyValue('--lead-turn'), '0.2');
  assert.equal(p.stage.style.getPropertyPriority('--lead-turn'), 'important');
  assert.equal(p.stage.style.getPropertyValue('--host'), 'still here');
});

test('remount replaces only the local controller; missing browser scheduling is safe', () => {
  const a = plate();
  const b = plate();
  b.root.ownerDocument.defaultView = null;
  const old = mountType(a.root);
  const other = mountType(b.root);
  a.svg.fire('click');
  b.svg.fire('click');
  const current = mountType(a.root);
  old.destroy();
  old.paint(1);
  assert.equal(a.frames.size, 0);
  assert.equal(a.svg.listeners.get('click').size, 1);
  checkFrame(a, 0);
  checkFrame(b, 1);
  current.destroy();
  other.destroy();
});

test('absent, unrelated or incomplete plates are inert', () => {
  const short = plate();
  short.svg.children.pop();
  const missing = plate();
  missing.readings.children.pop();
  for (const root of [null, element('section'), short.root, missing.root]) {
    const controller = mountType(root);
    controller.paint(1);
    controller.destroy();
  }
  assert.equal(short.svg.attrs.role, 'img');
  assert.equal(missing.svg.attrs.role, 'img');
});
