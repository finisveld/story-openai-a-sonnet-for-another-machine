import test from 'node:test';
import assert from 'node:assert/strict';
import { mountLeafPress } from './leaf-press.mjs';

// No clock, browser globals, font measurements or requestAnimationFrame.
function element(initial = {}) {
  const attrs = new Map(Object.entries(initial));
  const clicks = new Set();
  return {
    getAttribute: key => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, String(value)),
    removeAttribute: key => attrs.delete(key),
    addEventListener(type, fn) {
      assert.equal(type, 'click');
      clicks.add(fn);
    },
    removeEventListener(type, fn) {
      assert.equal(type, 'click');
      clicks.delete(fn);
    },
    clicks,
    click() {
      assert.equal(this.disabled, false);
      for (const fn of clicks) fn({ currentTarget: this });
    },
  };
}

function fixture() {
  const css = new Map([['--host', 'keep']]);
  const book = { style: {
    setProperty: (name, value) => css.set(name, value),
    removeProperty: name => css.delete(name),
  } };
  const lines = Array.from({ length: 8 }, (_, i) => ({
    ...element({ 'data-lp-line': String(i % 4), 'aria-pressed': String(i % 4 === 0) }),
    disabled: true,
  }));
  const copies = [0, 1, 2].map(i => element({ 'aria-hidden': String(i !== 0) }));
  const root = {
    ...element(),
    querySelector: selector => selector === '[data-lp-book]' ? book : null,
    querySelectorAll(selector) {
      if (selector === 'button[data-lp-line]') return lines;
      if (selector === '[data-lp-copy]') return copies;
      throw new Error(selector);
    },
  };
  const snapshot = () => ({
    live: root.getAttribute('data-lp-live'),
    props: Object.fromEntries(css),
    buttons: lines.map(line => [line.disabled, line.clicks.size, line.getAttribute('aria-pressed')]),
    captions: copies.map(copy => copy.getAttribute('aria-hidden')),
  });
  const expectPair = (row, caption) => {
    assert.deepEqual(snapshot().buttons, lines.map((_, i) => [false, 1, String(i % 4 === row)]));
    assert.deepEqual(snapshot().captions, copies.map((_, i) => String(i !== caption)));
    assert.equal(css.get('--lp-y'), `${row * 100}%`);
    assert.equal(css.get(`--lp-ink-${row}`), '1');
    assert.equal(css.get(`--lp-mark-${row}`), '1');
  };
  return { root, lines, css, snapshot, expectPair };
}

test('both pages rest on matching lines; the last plate inks the entire poem', () => {
  const f = fixture();
  const view = mountLeafPress(f.root);
  f.expectPair(0, 0);
  assert.equal(f.css.get('--lp-ink-2'), '0');
  view.paint(0.27);
  f.expectPair(1, 0);
  view.paint(0.36);
  f.expectPair(1, 1);
  view.paint(0.56);
  f.expectPair(2, 1);
  view.paint(1);
  f.expectPair(3, 2);
  assert.ok(Number(f.css.get('--lp-ink-2')) > 0.8);
  const end = f.snapshot();
  view.paint(2);
  assert.deepEqual(f.snapshot(), end);
  view.paint(-1);
  f.expectPair(0, 0);
  view.destroy();
});

test('the leaf crosses continuously, not as a succession of discrete jumps', () => {
  const f = fixture();
  const view = mountLeafPress(f.root);
  let previous = 0;
  for (let i = 0; i <= 200; i++) {
    view.paint(i / 200);
    const y = parseFloat(f.css.get('--lp-y'));
    assert.ok(y >= previous && y - previous < 7);
    previous = y;
    const marks = [0, 1, 2, 3].map(row => Number(f.css.get(`--lp-mark-${row}`)));
    assert.ok(marks.every(m => m >= 0 && m <= 1));
    assert.ok(Math.abs(marks.reduce((s, m) => s + m, 0) - 1) < 1e-12);
  }
  assert.equal(previous, 300);
  view.paint(0.44);
  assert.ok(Math.abs(parseFloat(f.css.get('--lp-y')) - 150) < 1e-9);
  assert.ok(Math.abs(Number(f.css.get('--lp-ink-1')) - 0.5) < 1e-9);
  assert.ok(Math.abs(Number(f.css.get('--lp-ink-2')) - 0.5) < 1e-9);
  view.destroy();
});

test('reverse travel and seeks reproduce direct renders, including both caption cuts', () => {
  const f = fixture();
  const view = mountLeafPress(f.root);
  const positions = [0, 0.185, 0.31 - Number.EPSILON, 0.31, 0.44, 0.67, 0.692, 0.88, 1];
  const direct = positions.map(p => {
    const fresh = fixture();
    const v = mountLeafPress(fresh.root);
    v.paint(p);
    const frame = fresh.snapshot();
    v.destroy();
    return frame;
  });
  for (const index of [8, 7, 6, 5, 4, 3, 2, 1, 0, 7, 2, 3, 6, 4, 8, 0]) {
    view.paint(positions[index]);
    assert.deepEqual(f.snapshot(), direct[index]);
  }
  view.destroy();
});

test('either page can pin a pair across host refreshes, never across travel', () => {
  const f = fixture();
  const view = mountLeafPress(f.root);
  view.paint(0.56);
  f.lines[7].click();
  view.paint(0.56);
  f.expectPair(3, 1);
  f.lines[0].click();
  view.paint(0.56);
  f.expectPair(0, 1);
  view.paint(0.55);
  f.expectPair(2, 1);
  view.paint(1);
  f.lines[5].click();
  view.paint(1.01);
  f.expectPair(1, 2);
  assert.equal(f.css.get('--lp-ink-2'), '0');
  view.paint(0.99);
  f.expectPair(3, 2);
  view.destroy();
});

test('the automatic current line still takes two taps to focus and return to reading together', () => {
  const f = fixture();
  const view = mountLeafPress(f.root);
  view.paint(1);
  const together = f.snapshot();
  for (const [first, second] of [[3, 7], [7, 7], [7, 3]]) {
    f.lines[first].click();
    view.paint(1);
    f.expectPair(3, 2);
    assert.equal(f.css.get('--lp-ink-0'), '0');
    f.lines[second].click();
    assert.deepEqual(f.snapshot(), together);
  }
  view.destroy();
});

test('switching pairs preserves the initial fractional leaf, ink, and partial final wash', () => {
  const f = fixture();
  const view = mountLeafPress(f.root);
  for (const [p, part] of [[0.185, 0], [0.44, 1], [0.692, 2], [0.87, 2]]) {
    view.paint(p);
    const original = f.snapshot();
    const current = f.lines.findIndex(line => line.getAttribute('aria-pressed') === 'true');
    f.lines[current].click();
    f.expectPair(current, part);
    assert.notDeepEqual(f.snapshot(), original);
    const other = current === 1 ? 2 : 1;
    f.lines[4 + other].click();
    f.expectPair(other, part);
    f.lines[0].click();
    view.paint(p);
    f.expectPair(0, part);
    f.lines[4].click();
    assert.deepEqual(f.snapshot(), original);
  }
  view.destroy();
});

test('travel clears the toggle even at a clamped end and on a tiny reverse seek', () => {
  const f = fixture();
  const viewport = { scrollY: 500 };
  f.root.ownerDocument = { defaultView: viewport };
  const view = mountLeafPress(f.root);
  view.paint(1);
  const original = f.snapshot();
  f.lines[0].click();
  view.paint(1.1);
  f.expectPair(0, 2);
  viewport.scrollY++;
  view.paint(1);
  assert.deepEqual(f.snapshot(), original);
  f.lines[4].click();
  f.expectPair(0, 2);
  view.paint(1 - Number.EPSILON);
  assert.deepEqual(f.snapshot(), original);
  f.lines[0].click();
  f.expectPair(0, 2);
  f.lines[4].click();
  assert.deepEqual(f.snapshot(), original);
  view.destroy();
});

test('director takes over synchronously on same-progress paint or click and leaves no pin', () => {
  const f = fixture();
  const classes = new Set();
  f.root.ownerDocument = { documentElement: { classList: { contains: name => classes.has(name) } } };
  const view = mountLeafPress(f.root);
  view.paint(0.44);
  const original = f.snapshot();
  for (const takeover of [() => view.paint(0.44), () => f.lines[3].click()]) {
    f.lines[4].click();
    f.expectPair(0, 1);
    classes.add('directing');
    takeover();
    assert.deepEqual(f.snapshot(), original);
    f.lines[7].click();
    assert.deepEqual(f.snapshot(), original);
    classes.delete('directing');
  }
  view.destroy();
});

test('a class-only takeover releases the pair without a paint; destroy stops observation', () => {
  const f = fixture();
  const initial = f.snapshot();
  let directing = false;
  let notify;
  const html = { classList: { contains: name => name === 'directing' && directing } };
  class MutationObserver {
    constructor(callback) { this.callback = callback; }
    observe(target, options) {
      assert.equal(target, html);
      assert.deepEqual(options.attributeFilter, ['class']);
      notify = this.callback;
    }
    disconnect() { notify = null; }
  }
  f.root.ownerDocument = { documentElement: html, defaultView: { MutationObserver } };
  const view = mountLeafPress(f.root);
  view.paint(0.87);
  const original = f.snapshot();
  f.lines[0].click();
  notify(); // unrelated html class change
  f.expectPair(0, 2);
  directing = true;
  notify();
  assert.equal(notify, null);
  assert.deepEqual(f.snapshot(), original);
  directing = false;
  f.lines[4].click();
  f.expectPair(0, 2);
  const stale = notify;
  view.destroy();
  assert.equal(notify, null);
  directing = true;
  stale();
  assert.deepEqual(f.snapshot(), initial);
});

test('destroy restores static artwork, detaches handlers and cannot disturb a remount', () => {
  const f = fixture();
  const initial = f.snapshot();
  const first = mountLeafPress(f.root);
  first.paint(0.84);
  f.lines[0].click();
  first.destroy();
  assert.deepEqual(f.snapshot(), initial);
  const second = mountLeafPress(f.root);
  second.paint(0.56);
  const active = f.snapshot();
  first.destroy();
  first.paint(0);
  assert.deepEqual(f.snapshot(), active);
  f.lines[1].click();
  f.expectPair(1, 1);
  second.destroy();
  assert.deepEqual(f.snapshot(), initial);
});
