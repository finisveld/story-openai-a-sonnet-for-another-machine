import test from 'node:test';
import assert from 'node:assert/strict';
import { watchChapters } from './chapter-arrivals.mjs';
import { mountClassMotion } from './class-motion.mjs';

class Events {
  listeners = new Map();

  addEventListener(type, fn, { capture = false } = {}) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Map());
    this.listeners.get(type).set(fn, capture);
  }

  removeEventListener(type, fn, { capture = false } = {}) {
    const handlers = this.listeners.get(type);
    if (handlers?.get(fn) !== capture) return;
    handlers.delete(fn);
    if (!handlers.size) this.listeners.delete(type);
  }

  emit(type, target = this) {
    const event = {
      type, target, currentTarget: this, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
    };
    for (const fn of this.listeners.get(type)?.keys() ?? []) fn(event);
    return event;
  }
}

function reader() {
  const view = Object.assign(new Events(), { innerHeight: 100, scrollY: 0 });
  const doc = {
    defaultView: view, activeElement: null,
    documentElement: { classList: { contains: () => false } },
  };
  const observers = [];
  view.IntersectionObserver = class {
    targets = new Set();
    constructor(callback, { rootMargin }) {
      this.callback = callback;
      this.margin = rootMargin;
      observers.push(this);
    }
    observe(root) { this.targets.add(root); }
    unobserve(root) { this.targets.delete(root); }
    disconnect() { this.targets.clear(); }
    // Queued records can still arrive after unobserve/disconnect.
    send(target, isIntersecting = true) { this.callback([{ target, isIntersecting }]); }
  };

  function scene(motion, top, height = 50) {
    return Object.assign(new Events(), {
      ownerDocument: doc, dataset: { motion }, top, height, control: {},
      contains(node) { return node === this || node === this.control; },
      getBoundingClientRect() { return { top: this.top, height: this.height }; },
    });
  }

  function jump(y) {
    view.scrollY = y;
    view.emit('scroll');
  }

  const requests = [], installs = [], cleaned = [], errors = [];
  function load(file) {
    let resolve, reject;
    const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
    // The loader awaits this promise before the test awaits its settlement.
    requests.push({
      file,
      succeed(mounts = new Map()) { resolve(mounts); return promise; },
      fail(error = new Error('offline')) { reject(error); return promise.catch(() => {}); },
    });
    return promise;
  }

  function install(roots, mounts) {
    installs.push({ roots, mounts });
    return () => cleaned.push(roots);
  }

  const watch = (roots, groups, attach = install) =>
    watchChapters(roots, groups, load, attach, (error, file) => errors.push({ error, file }));
  const files = () => requests.map(request => request.file);
  return { doc, view, observers, scene, jump, requests, files, installs, cleaned, errors, watch };
}

const group = (file, ...keys) => ({ file, keys: keys.length ? keys : [file] });

test('no matching chapter needs no DOM or listeners', () => {
  const r = reader();
  const stop = r.watch([{ dataset: { motion: 'other' } }], [group('unused')]);
  stop();
  stop();
  assert.deepEqual(r.files(), []);
  assert.equal(r.observers.length, 0);
  assert.equal(r.view.listeners.size, 0);
});

test('measure trips, not gaps; share one load and hand off every matching root in order', async () => {
  const r = reader();
  const unrelated = r.scene('other', 0);
  const before = r.scene('a', -260), after = r.scene('b', 310), repeat = r.scene('a', 800);
  const deep = r.scene('deep', 0);
  const stop = r.watch([unrelated, before, deep, after, repeat], [
    group('shared', 'b', 'a'), group('deep'), group('unused'),
  ]);
  const [io] = r.observers;
  assert.deepEqual(r.files(), ['deep']); // No initial IO delivery required.
  assert.equal(io.margin, '200px 0px');
  assert.deepEqual([...io.targets], [before, deep, after, repeat]);
  assert.equal(unrelated.listeners.size, 0);
  io.send(after); // Stale positive, live rect is still outside.
  assert.deepEqual(r.files(), ['deep']);

  after.top = 300;
  io.send(after);
  before.top = -250;
  io.send(before);
  repeat.emit('pointerdown');
  after.emit('focusin', after.control);
  assert.deepEqual(r.files(), ['deep', 'shared']);
  const mounts = new Map([['a', () => {}], ['b', () => {}]]);
  await r.requests[1].succeed(mounts);
  assert.deepEqual(r.installs[0].roots, [before, after, repeat]);
  assert.equal(r.installs[0].mounts, mounts);
  assert.deepEqual([...io.targets], [deep]);
  for (const root of [before, after, repeat]) assert.equal(root.listeners.size, 0);
  io.send(before);
  await r.requests[0].succeed();
  assert.deepEqual(r.files(), ['deep', 'shared']);
  assert.equal(r.installs.length, 2);
  assert.equal(io.targets.size, 0);
  assert.equal(r.view.listeners.size, 0);
  stop();
  stop();
  assert.equal(r.cleaned.length, 2);
});

test('sweep fast jumps and reversals; resize replaces only the current observer', async () => {
  const r = reader();
  const a = r.scene('a', 900), b = r.scene('b', 800), c = r.scene('c', 360), d = r.scene('d', 0, 0);
  const stop = r.watch([a, b, c, d], [group('a'), group('b'), group('c'), group('d')]);
  const [old] = r.observers;
  a.top = 0;
  r.jump(5000);
  assert.deepEqual(r.files(), ['a']);
  b.top = 0;
  r.jump(5060);
  assert.deepEqual(r.files(), ['a']);
  r.jump(5000); // Net zero from the last sweep, but 120px traveled.
  assert.deepEqual(r.files(), ['a', 'b']);
  await r.requests[0].succeed();
  r.view.innerHeight = 125;
  r.view.emit('resize');
  const current = r.observers[1];
  assert.equal(old.targets.size, 0);
  assert.equal(current.margin, '250px 0px');
  assert.deepEqual([...current.targets], [b, c, d]);
  assert.deepEqual(r.files(), ['a', 'b', 'c']);
  d.height = 10;
  old.send(d);
  assert.deepEqual(r.files(), ['a', 'b', 'c']);
  r.view.emit('resize'); // Width-only reflow.
  assert.deepEqual(r.files(), ['a', 'b', 'c', 'd']);
  stop();
  assert.equal(current.targets.size, 0);
  assert.equal(r.view.listeners.size, 0);
  current.send(d);
  await r.requests[1].succeed();
  await r.requests[2].fail();
  await r.requests[3].succeed();
  assert.equal(r.installs.length, 1);
  assert.equal(r.cleaned.length, 1);
  assert.deepEqual(r.errors, []);
});

for (const order of ['before', 'after']) {
  test(`stale IO ${order} rejection: live exit re-arms once, siblings cannot spin`, async () => {
    const r = reader();
    const a = r.scene('a', 0), b = r.scene('b', 700);
    const stop = r.watch([a, b], [group('shared', 'a', 'b')]);
    const [io] = r.observers;
    a.top = 800;
    b.top = 10; // Came into range while a's fetch was in flight.
    const error = new Error('offline');
    if (order === 'before') io.send(a, true);
    await r.requests[0].fail(error);
    if (order === 'after') io.send(a, true);
    assert.deepEqual(r.errors, [{ error, file: 'shared' }]);
    io.send(b, false);
    io.send(b, true);
    r.jump(400);
    r.view.emit('resize');
    assert.deepEqual(r.files(), ['shared']);

    b.top = 700;
    io.send(b);
    a.top = 0;
    io.send(a, false); // Delayed exit record; the trip is already back.
    io.send(a);
    assert.equal(r.requests.length, 2);
    await r.requests[1].fail();
    io.send(a, false);
    io.send(a);
    r.jump(0);
    assert.equal(r.requests.length, 2);
    a.top = 900;
    io.send(a, true);
    a.top = 0;
    io.send(a);
    assert.equal(r.requests.length, 3);
    await r.requests[2].succeed();
    assert.equal(r.installs.length, 1);
    stop();
  });
}

test('online checks current siblings and active focus, not every previously failed file', async () => {
  const r = reader();
  const gone = r.scene('gone', 0), focused = r.scene('focus', 0), idle = r.scene('idle', 900);
  const a = r.scene('a', 0), b = r.scene('b', 900);
  const stop = r.watch([gone, focused, a, b, idle], [
    group('gone'), group('focus'), group('shared', 'a', 'b'), group('idle'),
  ]);
  assert.deepEqual(r.files(), ['gone', 'focus', 'shared']);
  await Promise.all(r.requests.map(request => request.fail()));
  gone.top = focused.top = a.top = -900;
  b.top = 10;
  r.doc.activeElement = focused.control;
  r.view.emit('online'); // No IO or scroll notifications since rejection.
  r.view.emit('online');
  assert.deepEqual(r.files(), ['gone', 'focus', 'shared', 'focus', 'shared']);
  gone.top = 0;
  r.observers[0].send(gone);
  assert.equal(r.requests[5].file, 'gone'); // Online also recorded its exit.
  await r.requests[3].fail();
  await r.requests[4].succeed();
  await r.requests[5].succeed();
  r.jump(500);
  assert.equal(r.requests.length, 6); // Persistent focus alone isn't a gesture.
  r.doc.activeElement = null;
  r.view.emit('online');
  assert.equal(r.requests.length, 6);
  focused.emit('pointerdown', focused.control);
  focused.emit('click', focused.control);
  assert.equal(r.requests.length, 7);
  await r.requests[6].succeed();
  stop();
});

test('initial focus and new interactions can request distant trips', async () => {
  const r = reader();
  const root = r.scene('a', 1000);
  r.doc.activeElement = root.control;
  const stop = r.watch([root], [group('a')]);
  assert.equal(r.requests.length, 1);
  for (const type of ['focusin', 'input', 'click']) {
    const count = r.requests.length;
    await r.requests[count - 1].fail();
    root.emit(type, root.control);
    assert.equal(r.requests.length, count + 1);
  }
  await r.requests.at(-1).succeed();
  stop();
});

test('without IO, load each represented file once and ignore late settlement after disposal', async () => {
  const r = reader();
  delete r.view.IntersectionObserver;
  const a = r.scene('a', 900), b = r.scene('b', -900), c = r.scene('c', 0);
  const stop = r.watch([a, b, c], [group('shared', 'a', 'b'), group('c'), group('unused')]);
  assert.deepEqual(r.files(), ['shared', 'c']);
  stop();
  stop();
  await r.requests[0].succeed();
  await r.requests[1].fail();
  assert.deepEqual(r.installs, []);
  assert.deepEqual(r.errors, []);
  for (const target of [r.view, a, b, c]) assert.equal(target.listeners.size, 0);
});

test('real sync host gets live scroll pose and owns later focus; no pending click replay', async () => {
  const r = reader();
  const a = r.scene('a', 280, 150), b = r.scene('b', 800, 150);
  for (const root of [a, b]) {
    root.querySelector = selector => selector === ':scope > .class-stage'
      ? { getBoundingClientRect: () => ({ height: 50 }) } : null;
  }
  const media = Object.assign(new Events(), { matches: true });
  const paints = [], destroyed = [];
  const mount = root => ({
    paint: t => paints.push([root.dataset.motion, t]),
    destroy: () => destroyed.push(root.dataset.motion),
  });
  const stop = r.watch([a, b], [group('shared', 'a', 'b')], (roots, mounts) =>
    mountClassMotion(roots, mounts, () => () => {}, media));
  let clicks = 0;
  b.addEventListener('click', () => clicks++);
  b.control.click = () => b.emit('click', b.control);
  assert.equal(b.control.click().defaultPrevented, false);
  assert.equal(clicks, 1);
  assert.deepEqual(paints, []);
  a.top = -25;
  await r.requests[0].succeed(new Map([['a', mount], ['b', mount]]));
  assert.deepEqual(r.errors, []);
  assert.equal(clicks, 1);
  assert.deepEqual(paints, [['a', 0.25]]);
  b.emit('focusin', b.control);
  assert.deepEqual(paints, [['a', 0.25], ['b', 0]]);
  stop();
  stop();
  assert.deepEqual(destroyed, ['a', 'b']);
  assert.equal(media.listeners.size, 0);
  assert.equal(r.view.listeners.size, 0);
});
