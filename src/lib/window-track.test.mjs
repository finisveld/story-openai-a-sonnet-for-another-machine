import assert from 'node:assert/strict';
import { test } from 'node:test';
import { windowsAt } from './window-track.mjs';

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} should be near ${expected}`);
}

test('every stop, including both endpoints, centers exactly one window', () => {
  for (let count = 2; count <= 12; count++) {
    for (let i = 0; i < count; i++) {
      const { focus, windows } = windowsAt(count, i / (count - 1));
      assert.equal(focus, i);
      assert.equal(windows.length, count);
      windows.forEach((window, j) => {
        assert.deepEqual(window, {
          x: 500 + (j - i) * 300,
          y: 240,
          scale: j === i ? 1 : 0.67,
          glow: j === i ? 1 : 0.12,
        });
      });
    }
  }
});

test('each step holds for the first and last 30% and eases in between', () => {
  assert.deepEqual(windowsAt(2, 0.3), windowsAt(2, 0));
  assert.deepEqual(windowsAt(2, 0.7), windowsAt(2, 1));
  close(windowsAt(2, 0.4).windows[0].x, 453.125);
  close(windowsAt(2, 0.6).windows[0].x, 246.875);
});

test('at a handoff the pair shares emphasis and only focus switches', () => {
  const { focus, windows } = windowsAt(3, 0.25);
  assert.equal(windowsAt(3, 0.249999).focus, 0);
  assert.equal(focus, 1);
  assert.equal(windowsAt(3, 0.250001).focus, 1);
  assert.deepEqual(windows.map(w => w.x), [350, 650, 950]);
  for (const w of windows.slice(0, 2)) {
    close(w.scale, 0.835);
    close(w.glow, 0.56);
  }
  assert.deepEqual(windows[2], { x: 950, y: 240, scale: 0.67, glow: 0.12 });
});

test('the full track moves left without gaps or jumps and mirrors in reverse', () => {
  let previous = windowsAt(12, 0);
  for (let k = 1; k <= 1100; k++) {
    const t = k / 1100;
    const current = windowsAt(12, t);
    const reverse = windowsAt(12, 1 - t).windows.reverse();
    const dx = previous.windows[0].x - current.windows[0].x;
    // At 100 samples per step, peak smoothstep speed is 300 * 1.5 / 40.
    assert.ok(dx >= -1e-9 && dx <= 11.25 + 1e-9);
    current.windows.forEach((w, i) => {
      assert.equal(w.y, 240);
      close(w.x, current.windows[0].x + 300 * i);
      close(w.x + reverse[i].x, 1000);
      close(w.scale, reverse[i].scale);
      close(w.glow, reverse[i].glow);
    });
    previous = current;
  }
});

test('rejects invalid counts and progress', () => {
  for (const count of [1, 2.5, 13, NaN, Infinity, '3']) {
    assert.throws(() => windowsAt(count, 0), RangeError);
  }
  for (const t of [-0.01, 1.01, NaN, Infinity, '0', undefined]) {
    assert.throws(() => windowsAt(2, t), RangeError);
  }
});

import { mountWindows } from './window-track.mjs';

// Only the host APIs used by the component, with no global window or document.
function element(attributes = {}) {
  const attrs = new Map(Object.entries(attributes));
  const styles = new Map();
  const listeners = new Map();
  return {
    textContent: '',
    style: {
      setProperty: (key, value) => styles.set(key, value),
      removeProperty: key => styles.delete(key),
      getPropertyValue: key => styles.get(key) ?? '',
    },
    hasAttribute: key => attrs.has(key),
    getAttribute: key => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, value),
    removeAttribute: key => attrs.delete(key),
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => listeners.get(type)?.delete(fn),
    listenerCount: () => [...listeners.values()].reduce((n, set) => n + set.size, 0),
    fire(type, options = {}) {
      const event = { preventDefault() { this.defaultPrevented = true; }, ...options };
      for (const fn of listeners.get(type) ?? []) fn(event);
      return event;
    },
    focus(options) { this.focusOptions = options; },
  };
}

function book({ moving = false, sticky = true, reduced = false, span = 24000 } = {}) {
  const root = element();
  const stage = element();
  const rail = element();
  const title = element();
  title.textContent = '湖上五时';
  const labels = ['曙色', '早晴', '日中', '落照', 'Moon & <stars>'];
  const keys = labels.map(label => element({ 'data-window-label': label }));
  const scenes = labels.map(() => element());
  const frames = new Map();
  const scrolls = [];
  let id = 0;
  const view = {
    scrollY: 4500,
    scrollTo(options) { scrolls.push(options); this.scrollY = options.top; },
    getComputedStyle(node) {
      assert.equal(node, stage);
      return { position: sticky ? 'sticky' : 'static' };
    },
    matchMedia(query) {
      assert.equal(query, '(prefers-reduced-motion: reduce)');
      return { matches: reduced };
    },
    requestAnimationFrame(fn) { frames.set(id, fn); return id++; },
    cancelAnimationFrame: key => frames.delete(key),
  };
  function tick(now) {
    const pending = [...frames.values()];
    frames.clear();
    for (const fn of pending) fn(now);
  }
  root.ownerDocument = { defaultView: view };
  root.closest = selector => selector === '.moving' && moving ? root : null;
  root.getBoundingClientRect = () => ({ top: 900 - view.scrollY, height: 568 + span });
  stage.getBoundingClientRect = () => ({ height: 568 });
  root.querySelector = selector => ({
    'figure.class-stage': stage,
    '[data-window-rail]': rail,
    '[data-window-title]': title,
  })[selector] ?? null;
  root.querySelectorAll = selector => ({
    '[data-window-scene]': scenes,
    '[data-window-label]': keys,
  })[selector] ?? [];
  return { root, rail, title, labels, scenes, keys, frames, tick, scrolls };
}

function checkPage(page, t) {
  const { focus, windows } = windowsAt(5, t);
  assert.equal(page.title.textContent, page.labels[focus]);
  windows.forEach(({ x, scale, glow }, i) => {
    const style = page.scenes[i].style;
    close(Number(style.getPropertyValue('--tw-offset')), (x - 500) / 300);
    close(Number(style.getPropertyValue('--tw-scale')), scale);
    close(Number(style.getPropertyValue('--tw-glow')), glow);
    assert.equal(page.keys[i].getAttribute('aria-current'), i === focus ? 'true' : null);
  });
}

test('mount reflects reversible host frames, clamps overscroll and stays local', () => {
  const a = book();
  const b = book();
  const first = mountWindows(a.root);
  const second = mountWindows(b.root);
  assert.ok(a.root.hasAttribute('data-windows-ready'));
  assert.equal(a.rail.getAttribute('aria-hidden'), 'true');
  checkPage(a, 0);
  for (const t of [0.125, 0.625, 1, 0.876, 0.51, 0.32, 0]) {
    first.paint(t);
    checkPage(a, t);
  }
  first.paint(1.01);
  first.paint(NaN);
  checkPage(a, 1);
  first.paint(-0.01);
  checkPage(a, 0);
  first.destroy();
  second.paint(0.75);
  checkPage(b, 0.75);
  assert.equal(b.scrolls.length, 0);
  second.destroy();
});

test('click seeks the measured sticky span once; repeated and rounded host echoes do not interrupt', () => {
  const page = book({ moving: true, span: 8001 });
  const player = mountWindows(page.root);
  player.paint(0.15);
  page.scenes[0].fire('click');
  assert.deepEqual(page.scrolls, [{ top: 900, behavior: 'instant' }]);
  player.paint(0);
  page.tick(0);
  page.tick(1100);
  checkPage(page, 0);
  page.scenes[1].fire('click');
  assert.deepEqual(page.scrolls[1], { top: 900 + 8001 / 4, behavior: 'instant' });
  player.paint(0);
  page.tick(1200);
  player.paint(2000 / 8001);
  page.tick(1396);
  const offset = Number(page.scenes[0].style.getPropertyValue('--tw-offset'));
  assert.ok(offset < 0 && offset > -1);
  page.tick(2000);
  checkPage(page, 0.25);
  assert.equal(page.frames.size, 0);
  assert.equal(page.scrolls.length, 2);
  player.destroy();
});

test('a parked selection never scrolls; a reverse scroll can preempt a pending seek', () => {
  const page = book({ moving: true });
  const player = mountWindows(page.root);
  player.paint(0.48);
  page.scenes[2].fire('click');
  assert.deepEqual(page.scrolls, []);
  page.scenes[3].fire('click');
  assert.equal(page.frames.size, 1);
  assert.equal(page.scrolls[0].top, 900 + 0.75 * 24000);
  player.paint(0.38);
  assert.equal(page.frames.size, 0);
  checkPage(page, 0.38);
  player.paint(0.75);
  checkPage(page, 0.75);
  player.destroy();
});

test('a new choice takes over mid-flight; real host movement cancels the local clock', () => {
  const page = book();
  const player = mountWindows(page.root);
  page.keys[4].fire('click');
  page.tick(10);
  page.tick(440);
  const before = page.scenes[0].style.getPropertyValue('--tw-offset');
  page.scenes[1].fire('click');
  assert.equal(page.frames.size, 1);
  assert.equal(page.scenes[0].style.getPropertyValue('--tw-offset'), before);
  player.paint(0);
  page.tick(450);
  player.paint(0.875);
  assert.equal(page.frames.size, 0);
  page.tick(2000);
  checkPage(page, 0.875);
  assert.deepEqual(page.scrolls, []);
  player.destroy();
});

test('keyboard selection bounds, reduced motion and non-pinned layout never force a tween', () => {
  for (const options of [{}, { moving: true, sticky: false }, { moving: true, span: 0 }]) {
    const page = book({ ...options, reduced: true });
    const player = mountWindows(page.root);
    const press = (i, key) => page.keys[i].fire('keydown', { key });
    assert.ok(press(0, 'ArrowLeft').defaultPrevented);
    checkPage(page, 0);
    press(0, 'ArrowRight');
    assert.deepEqual(page.keys[1].focusOptions, { preventScroll: true });
    checkPage(page, 0.25);
    press(1, 'End');
    press(4, 'ArrowRight');
    checkPage(page, 1);
    assert.ok(!press(4, 'Tab').defaultPrevented);
    press(4, 'Home');
    checkPage(page, 0);
    assert.equal(page.frames.size, 0);
    assert.deepEqual(page.scrolls, []);
    player.destroy();
  }
});

test('destroy releases even frame zero, restores the static page and allows a clean remount', () => {
  const page = book();
  const player = mountWindows(page.root);
  assert.throws(() => mountWindows(page.root), /previous/);
  page.keys[2].fire('click');
  const stale = page.frames.get(0);
  player.destroy();
  player.destroy();
  assert.equal(page.frames.size, 0);
  assert.ok(!page.root.hasAttribute('data-windows-ready'));
  assert.ok(!page.rail.hasAttribute('aria-hidden'));
  for (const node of [...page.scenes, ...page.keys]) {
    assert.equal(node.listenerCount(), 0);
    assert.ok(!node.hasAttribute('aria-current'));
    for (const prop of ['--tw-offset', '--tw-scale', '--tw-glow']) {
      assert.equal(node.style.getPropertyValue(prop), '');
    }
  }
  player.paint(1);
  page.scenes[3].fire('click');
  assert.equal(page.title.textContent, '湖上五时');
  page.root.ownerDocument.defaultView = null;
  const remount = mountWindows(page.root);
  page.scenes[1].fire('click');
  stale(2000);
  player.destroy();
  checkPage(page, 0.25);
  remount.destroy();
});

test('incomplete markup fails before any enhancement or listener is installed', () => {
  const page = book();
  page.keys.pop();
  assert.throws(() => mountWindows(page.root), TypeError);
  assert.ok(!page.root.hasAttribute('data-windows-ready'));
  assert.ok([...page.keys, ...page.scenes].every(node => !node.listenerCount()));
});
