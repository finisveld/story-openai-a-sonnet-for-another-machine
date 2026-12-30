import test from 'node:test';
import assert from 'node:assert/strict';
import { watchArt } from './art-arrivals.mjs';

class Target {
  listeners = new Map();
  additions = 0;

  addEventListener(type, fn, { capture = false } = {}) {
    assert.ok(!this.listeners.has(type), `duplicate ${type} listener`);
    this.listeners.set(type, { fn, capture });
    this.additions++;
  }

  removeEventListener(type, fn, { capture = false } = {}) {
    const entry = this.listeners.get(type);
    if (entry?.fn === fn && entry.capture === capture) this.listeners.delete(type);
  }

  emit(type) {
    this.listeners.get(type)?.fn({ type, currentTarget: this, target: {} });
  }
}

function page({ recording = false, missing = false } = {}) {
  const view = Object.assign(new Target(), { innerHeight: 100, scrollY: 0 });
  const doc = {
    defaultView: view,
    documentElement: { classList: { contains: name => recording && name === 'recording' } },
  };
  const observers = [];
  if (!missing) {
    view.IntersectionObserver = class {
      targets = new Set();
      disconnected = false;
      constructor(callback, { rootMargin }) {
        this.callback = callback;
        this.margin = rootMargin;
        observers.push(this);
      }
      observe(root) { this.targets.add(root); }
      unobserve(root) { this.targets.delete(root); }
      disconnect() { this.disconnected = true; this.targets.clear(); }
      // Deliberately allow delivery after unobserve or disconnect.
      send(target, isIntersecting) { this.callback([{ target, isIntersecting }]); }
    };
  }

  function art(name, top, height = 50) {
    return Object.assign(new Target(), {
      name, top, height, ownerDocument: doc, reads: 0,
      getBoundingClientRect() {
        this.reads++;
        return { top: this.top, height: this.height };
      },
    });
  }

  function scroll(y) {
    view.scrollY = y;
    view.emit('scroll');
  }

  const shown = [];
  const watch = roots => watchArt(roots, root => shown.push(root.name));
  return { view, observers, art, scroll, shown, watch };
}

test('empty iterable needs no document, observer or listeners', () => {
  const p = page();
  const stop = p.watch(new Set());
  stop();
  stop();
  assert.equal(p.view.additions, 0);
  assert.equal(p.observers.length, 0);
  assert.deepEqual(p.shown, []);
});

test('inclusive vertical margins, unique elements and live geometry for stale records', () => {
  const p = page();
  const above = p.art('above', -250), visible = p.art('visible', 10);
  const below = p.art('below', 300), far = p.art('far', 301);
  function* roots() { yield* [above, visible, visible, below, far, far]; }
  const stop = p.watch(roots());
  const [io] = p.observers;
  assert.equal(io.margin, '200px 0px');
  assert.deepEqual(p.shown, ['above', 'visible', 'below']);
  assert.deepEqual([...io.targets], [far]);
  assert.equal(visible.listeners.size, 0);
  io.send(visible, true);
  assert.equal(visible.reads, 1);
  io.send(far, true);
  assert.equal(p.shown.length, 3);
  far.top = 0;
  io.send(far, false);
  assert.deepEqual(p.shown, ['above', 'visible', 'below', 'far']);
  assert.equal(far.listeners.size, 0);
  assert.equal(io.disconnected, true);
  assert.equal(p.view.listeners.size, 0);
  stop();
});

test('small scrolls do not read all rectangles; jumps and reversals sweep immediately', () => {
  const p = page();
  const a = p.art('a', 5000), b = p.art('b', 8000);
  const stop = p.watch([a, b]);
  for (let y = 1; y <= 40; y++) p.scroll(y);
  assert.deepEqual([a.reads, b.reads], [1, 1]);
  a.top = 0;
  p.scroll(5000);
  assert.deepEqual(p.shown, ['a']);
  b.top = 5;
  p.scroll(5060);
  assert.deepEqual(p.shown, ['a']);
  p.scroll(5000);
  assert.deepEqual(p.shown, ['a', 'b']);
  assert.equal(a.reads, 2);
  stop();
});

test('resize replaces the margin, ignores old callbacks and checks width-only reflows', () => {
  const p = page();
  const a = p.art('a', 360), b = p.art('b', 600);
  const stop = p.watch([a, b]);
  const [old] = p.observers;
  p.view.innerHeight = 125;
  p.view.emit('resize');
  assert.equal(old.disconnected, true);
  const current = p.observers[1];
  assert.equal(current.margin, '250px 0px');
  assert.deepEqual([...current.targets], [b]);
  assert.deepEqual(p.shown, ['a']);
  b.top = 340;
  old.send(b, true);
  assert.deepEqual(p.shown, ['a']);
  p.view.emit('resize');
  assert.deepEqual(p.shown, ['a', 'b']);
  assert.equal(current.disconnected, true);
  stop();
});

test('descendant focus reveals just its root; beforeprint synchronously flushes the rest', () => {
  const p = page();
  const a = p.art('a', 900), b = p.art('b', 1100), c = p.art('c', -700);
  const stop = watchArt([a, b, c], root => {
    assert.equal(root.listeners.size, 0);
    p.shown.push(root.name);
    root.emit('focusin'); // Synchronous focus during reveal must not recurse.
  });
  b.emit('focusin');
  assert.deepEqual(p.shown, ['b']);
  assert.deepEqual([...p.observers[0].targets], [a, c]);
  p.view.emit('beforeprint');
  assert.deepEqual(p.shown, ['b', 'a', 'c']);
  assert.equal(p.view.listeners.size, 0);
  p.view.emit('beforeprint');
  a.emit('focusin');
  assert.equal(p.shown.length, 3);
  stop();
});

test('disposal during reveal cancels remaining work, including queued observer records', () => {
  const p = page();
  const a = p.art('a', 700), b = p.art('b', 900);
  const stop = watchArt([a, b], root => { p.shown.push(root.name); stop(); });
  const [io] = p.observers;
  a.top = b.top = 0;
  io.send(a, true);
  assert.equal(io.disconnected, true);
  assert.equal(b.listeners.size, 0);
  assert.equal(p.view.listeners.size, 0);
  io.send(b, true);
  b.emit('focusin');
  p.view.emit('beforeprint');
  stop();
  assert.deepEqual(p.shown, ['a']);
  assert.equal(b.reads, 1);
});

for (const mode of ['recording', 'missing']) {
  test(`${mode} fallback reveals everything once without watchers or layout reads`, () => {
    const p = page({ [mode]: true });
    const a = p.art('a', 800), b = p.art('b', -900);
    const stop = p.watch([a, b, a]);
    assert.deepEqual(p.shown, ['a', 'b']);
    assert.equal(p.observers.length, 0);
    assert.equal(p.view.additions + a.additions + b.additions, 0);
    assert.equal(a.reads + b.reads, 0);
    stop();
    stop();
  });
}
