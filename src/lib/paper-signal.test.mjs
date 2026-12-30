import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { mountPaperSignal, paperSignalFrame } from './paper-signal.mjs';

const transforms = node => node.transform.match(/-?\d+(?:\.\d+)?/g).map(Number);

test('nineteen one-second exposures, including both edges of the trip', () => {
  const pools = new Set();
  for (let i = 0; i < 19; i++) {
    for (const time of [i, i + 0.5, i + 0.999999]) {
      const frame = paperSignalFrame(time / 19);
      assert.equal(frame.index, i);
      assert.equal(frame.chapter, i < 6 ? 0 : i < 13 ? 1 : 2);
    }
    pools.add(paperSignalFrame((i + 0.5) / 19).attrs.pool.transform);
  }
  assert.equal(pools.size, 19);
  assert.equal(paperSignalFrame(1).index, 18);
  assert.deepEqual(paperSignalFrame(-1), paperSignalFrame(0));
  assert.deepEqual(paperSignalFrame(1.2), paperSignalFrame(1));
});

test('the beam stays registered with the sun and book, without jumps at cuts', () => {
  let offset = 18;
  let previous;
  for (let tick = 0; tick <= 19 * 60; tick++) {
    const { sun, ray, pool, thread } = paperSignalFrame(tick / (19 * 60)).attrs;
    const [width, , shear, height, sx, sy] = transforms(ray);
    const [x, y, , rx, ry] = transforms(pool);
    assert.deepEqual([sx, sy], transforms(sun));
    assert.ok(Math.hypot(sx - 500, sy - 414) + 55 < 320);
    assert.ok(width > 0 && height > 0 && rx > 0 && ry > 0);
    // Four-decimal matrix serialization can move either endpoint by .03 units.
    assert.ok(Math.abs(sx + 600 * shear - x) < 0.031);
    assert.ok(Math.abs(sy + 600 * height - y) < 0.031);
    assert.ok(x >= 265 && x <= 705 && y >= 790 && y <= 909);
    assert.ok(pool.opacity >= 0.6 && ray.opacity <= 1);
    if (previous) assert.ok(Math.hypot(x - previous.x, y - previous.y) < 3);
    previous = { x, y };
    assert.ok(thread['stroke-dashoffset'] <= offset);
    offset = thread['stroke-dashoffset'];
  }
  assert.equal(offset, 0);
});

// Native EventTarget supplies currentTarget, cancellation and real listener
// removal. Only the DOM surface used by this particular plate is substituted.
class Element extends EventTarget {
  attrs = {};
  writes = 0;
  setAttribute(key, value) {
    this.writes++;
    this.attrs[key] = String(value);
  }
  removeAttribute(key) { delete this.attrs[key]; }
  focus(options) { this.focusOptions = options; }
  key(key, modifiers = {}) {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key, ...modifiers });
    this.dispatchEvent(event);
    return event.defaultPrevented;
  }
}

function plate() {
  const root = new Element();
  const buttons = Array.from({ length: 19 }, () => new Element());
  const entries = Array.from({ length: 3 }, () => new Element());
  const number = new Element();
  const parts = Object.fromEntries(['sun', 'amber', 'thread', 'pool', 'ray', 'flecks', 'dust'].map(name => [name, new Element()]));
  root.querySelectorAll = selector => ({ '[data-ps-stud]': buttons, '[data-ps-entry]': entries })[selector];
  root.querySelector = selector => selector === '[data-ps-second]' ? number : parts[selector.match(/^\[data-ps-part="(\w+)"\]$/)[1]];
  const snapshot = () => ({
    number: number.textContent,
    selected: buttons.map(b => b.attrs['aria-pressed']),
    stops: buttons.map(b => b.tabIndex),
    entries: entries.map(e => e.attrs['aria-hidden']),
    parts: Object.fromEntries(Object.entries(parts).map(([name, node]) => [name, { ...node.attrs }])),
  });
  return { root, buttons, snapshot };
}

test('direct seeking reproduces every DOM layer in reverse and across jumps', () => {
  const { root, snapshot } = plate();
  const scene = mountPaperSignal(root);
  const times = [0, 0.04, 1 / 19, 0.35, 0.5, 0.52, 13 / 19, 0.99, 1];
  const frames = times.map(t => {
    scene.paint(t);
    const view = snapshot();
    const i = Math.min(18, Math.floor(t * 19));
    assert.equal(view.number, String(i + 1).padStart(2, '0'));
    assert.equal(view.selected.filter(v => v === 'true').length, 1);
    assert.equal(view.selected[i], 'true');
    assert.equal(view.stops[i], 0);
    assert.equal(view.stops.filter(v => v === 0).length, 1);
    assert.equal(view.entries.filter(v => v === 'false').length, 1);
    assert.equal(view.entries[i < 6 ? 0 : i < 13 ? 1 : 2], 'false');
    return view;
  });
  for (const i of [8, 7, 6, 5, 4, 3, 2, 1, 0, 8, 0, 5, 2]) {
    scene.paint(times[i]);
    assert.deepEqual(snapshot(), frames[i]);
  }
  scene.destroy();
});

test('a pin holds its own still through redundant host paints, not through scroll', () => {
  const { root, buttons, snapshot } = plate();
  const scene = mountPaperSignal(root);
  for (const p of [0, 0.371, 1]) {
    scene.paint(p);
    buttons.forEach((button, i) => {
      assert.equal(button.disabled, false);
      button.dispatchEvent(new Event('click'));
      const chosen = snapshot();
      assert.equal(chosen.selected[i], 'true');
      assert.equal(chosen.parts.thread['stroke-dashoffset'], String(18 - i));
      scene.paint(p);
      assert.deepEqual(snapshot(), chosen);
    });
    const next = p === 1 ? 0.999 : p + 0.001;
    scene.paint(next);
    assert.equal(snapshot().parts.sun.transform, paperSignalFrame(next).attrs.sun.transform);
  }
  scene.destroy();
});

test('keyboard traversal stays local; teardown restores the disabled first plate and supports remount', () => {
  const { root, buttons, snapshot } = plate();
  const scene = mountPaperSignal(root);
  const initial = snapshot();
  assert.equal(buttons[0].key('ArrowLeft'), true);
  assert.deepEqual(buttons[18].focusOptions, { preventScroll: true });
  assert.equal(snapshot().number, '19');
  assert.equal(buttons[18].key('Home'), true);
  assert.equal(buttons[0].key('ArrowRight'), true);
  assert.equal(buttons[1].key('End', { ctrlKey: true }), false);
  assert.equal(buttons[1].key('Tab'), false);
  assert.equal(snapshot().number, '02');
  scene.destroy();
  scene.destroy();
  scene.paint(1);
  assert.deepEqual(snapshot(), initial);
  assert.equal('data-ps-ready' in root.attrs, false);
  for (const button of buttons) {
    assert.equal(button.disabled, true);
    assert.equal(getEventListeners(button, 'pointerdown').length, 0);
    assert.equal(getEventListeners(button, 'keydown').length, 0);
    assert.equal(getEventListeners(button, 'click').length, 0);
  }
  const again = mountPaperSignal(root);
  again.paint(1);
  scene.paint(0.1);
  assert.equal(snapshot().number, '19');
  again.destroy();
});

// EventTarget has no parent chain. Send starts to the actual stud and the
// remainder to the document capture listener (also models a release outside).
function send(target, type, dx = 0, dy = 0, extra = {}) {
  const event = Object.assign(new Event(type, { cancelable: true }), {
    pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0,
    clientX: 120 + dx, clientY: 80 + dy, ...extra,
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

function touchPlate() {
  const { root, buttons, snapshot } = plate();
  const doc = root.ownerDocument = new EventTarget();
  const view = doc.defaultView = new EventTarget();
  const classes = new Set();
  doc.documentElement = { classList: { contains: name => classes.has(name) } };
  let notify;
  view.MutationObserver = class {
    constructor(callback) { this.callback = callback; }
    observe() { notify = this.callback; }
    disconnect() { notify = undefined; }
  };
  function mode(name, active) {
    if (active) classes.add(name);
    else classes.delete(name);
    notify?.();
  }
  const stats = { reads: 0, captures: 0 };
  buttons.forEach((node, i) => {
    // Same arc, about 30px per chord; the first few barely move in x.
    const angle = (153 + i * 13) * Math.PI / 180;
    node.getBoundingClientRect = () => {
      stats.reads++;
      return { left: 180 + 133 * Math.cos(angle), top: 150 + 133 * Math.sin(angle) };
    };
    node.setPointerCapture = id => { stats.captures++; node.captured = id; };
    node.hasPointerCapture = id => node.captured === id;
    node.releasePointerCapture = () => { node.captured = undefined; };
  });
  function idle() {
    assert.ok(buttons.every(node => node.captured === undefined));
    assert.equal(notify, undefined);
    assert.equal(getEventListeners(view, 'blur').length, 0);
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) {
      assert.equal(getEventListeners(doc, type).length, 0, type);
    }
  }
  const sun = root.querySelector('[data-ps-part="sun"]');
  return { root, doc, buttons, snapshot, mode, idle, stats, sun, scene: mountPaperSignal(root) };
}

test('only a horizontal touch on a stud arms the scrub; taps, scroll and diagonal starts stay native', () => {
  const { doc, buttons, snapshot, scene, idle, stats } = touchPlate();
  const pin = buttons[5];
  send(doc, 'pointerdown');
  send(pin, 'pointerdown', 0, 0, { pointerType: 'mouse' });
  send(pin, 'pointerdown', 0, 0, { isPrimary: false });
  idle();
  assert.equal(send(pin, 'pointerdown'), false);
  assert.equal(send(doc, 'pointermove', 6, 3), false);
  assert.equal(send(doc, 'pointerup', 6, 3), false);
  idle();
  assert.equal(snapshot().number, '06');
  assert.equal(send(pin, 'click'), false);
  assert.equal(snapshot().number, '06');
  for (const [dx, dy] of [[3, -18], [15, 13]]) {
    send(buttons[15], 'pointerdown');
    assert.equal(send(doc, 'pointermove', dx, dy), false);
    idle();
    send(doc, 'pointermove', -90, 0);
    send(doc, 'pointerup');
    assert.equal(send(buttons[15], 'click'), true);
    assert.equal(snapshot().number, '06');
  }
  assert.deepEqual(stats, { reads: 0, captures: 0 });
  scene.destroy();
});

test('signed chords scrub in both directions, clamp at the ends and hold after outside release', () => {
  const { doc, buttons, snapshot, scene, idle, stats, sun } = touchPlate();
  scene.paint(0.5);
  send(buttons[2], 'pointerdown');
  send(doc, 'pointermove', 60, 0, { pointerId: 11 });
  assert.equal(snapshot().number, '10');
  send(doc, 'pointermove', 30, 4);
  assert.equal(snapshot().number, '04');
  assert.equal(buttons[2].captured, 7);
  const writes = sun.writes;
  for (let i = 0; i < 100; i++) send(doc, 'pointermove', 30 + i % 10);
  assert.equal(sun.writes, writes);
  send(doc, 'pointerup', 0, 0, { pointerId: 11 });
  for (const [dx, second] of [[120, '07'], [900, '19'], [-900, '01'], [-30, '02']]) {
    send(doc, 'pointermove', dx);
    assert.equal(snapshot().number, second);
  }
  assert.deepEqual(stats, { reads: 2, captures: 1 });
  send(doc, 'pointerup', -30, 250);
  idle();
  const held = snapshot();
  assert.equal(send(buttons[2], 'click'), true);
  send(doc, 'pointermove', 90);
  scene.paint(0.5);
  assert.deepEqual(snapshot(), held);
  scene.paint(0.501);
  assert.equal(snapshot().number, '10');
  scene.destroy();
});

test('pinch before lock needs no measurement; an uncaptured release cannot poison the next mouse click', () => {
  const { doc, buttons, snapshot, scene, idle, stats } = touchPlate();
  const pin = buttons[8];
  send(pin, 'pointerdown');
  send(doc, 'pointerdown', 0, 0, { pointerId: 8, isPrimary: false });
  send(doc, 'pointermove', 40);
  idle();
  assert.equal(stats.reads, 0);
  assert.equal(snapshot().number, '01');
  pin.setPointerCapture = () => { throw new Error('capture unavailable'); };
  send(pin, 'pointerdown');
  send(doc, 'pointermove', 30);
  send(doc, 'pointerup', 30, -200);
  idle();
  assert.equal(snapshot().number, '10');
  const mouse = { pointerType: 'mouse', pointerId: 1 };
  send(pin, 'pointerdown', 0, 0, mouse);
  assert.equal(send(pin, 'click', 0, 0, mouse), false);
  assert.equal(snapshot().number, '09');
  scene.destroy();
});

test('pinch, cancellation, lost capture and blur disarm without swallowing a fresh tap or keyboard click', () => {
  const { doc, buttons, snapshot, scene, idle } = touchPlate();
  for (const reason of ['pinch', 'pointercancel', 'lostpointercapture', 'blur']) {
    send(buttons[18], 'pointerdown');
    send(doc, 'pointermove', -30);
    assert.equal(snapshot().number, '18');
    if (reason === 'pinch') {
      assert.equal(send(doc, 'pointerdown', 0, 0, { pointerId: 9, isPrimary: false }), false);
    } else if (reason === 'blur') {
      doc.defaultView.dispatchEvent(new Event('blur'));
    } else {
      if (reason === 'lostpointercapture') buttons[18].captured = undefined;
      send(doc, reason);
    }
    idle();
    send(doc, 'pointermove', -90);
    send(doc, 'pointerup');
    assert.equal(snapshot().number, '18');
    buttons[10].dispatchEvent(new Event('click'));
    assert.equal(snapshot().number, '11');
    if (reason === 'pinch') {
      // Older touch UAs may send a MouseEvent rather than a PointerEvent.
      assert.equal(send(buttons[18], 'click', 0, 0, { pointerType: '', detail: 1 }), true);
      assert.equal(snapshot().number, '11');
    }
    send(buttons[4], 'pointerdown');
    send(doc, 'pointerup');
    assert.equal(send(buttons[4], 'click'), false);
    assert.equal(snapshot().number, '05');
  }
  scene.destroy();
});

test('director takes a stationary gesture at unchanged progress; scroll and destroy also release it', () => {
  const { doc, buttons, snapshot, scene, mode, idle } = touchPlate();
  const initial = snapshot();
  scene.paint(0.45);
  const host = snapshot();
  function drag() {
    send(buttons[1], 'pointerdown');
    send(doc, 'pointermove', 60);
    assert.equal(snapshot().number, '04');
  }
  drag();
  scene.paint(0.45);
  assert.equal(buttons[1].captured, 7);
  mode('directing', true);
  idle();
  assert.deepEqual(snapshot(), host);
  mode('directing', false);
  assert.equal(send(buttons[1], 'click'), true);
  drag();
  send(doc, 'pointerup');
  mode('recording', true);
  scene.paint(0.45);
  assert.deepEqual(snapshot(), host);
  send(buttons[0], 'pointerdown');
  idle();
  assert.equal(send(buttons[0], 'click'), true);
  mode('recording', false);
  drag();
  scene.paint(0.75);
  idle();
  send(doc, 'pointermove', -90);
  assert.equal(snapshot().number, '15');
  drag();
  scene.destroy();
  idle();
  send(doc, 'pointermove', 90);
  send(buttons[1], 'click');
  assert.deepEqual(snapshot(), initial);
});

test('tap after a scrub commits on release even without a synthetic click', () => {
  const {doc,buttons,snapshot,scene,idle}=touchPlate();
  send(buttons[0],'pointerdown');
  send(doc,'pointermove',87);
  send(doc,'pointerup',87);
  assert.notEqual(snapshot().number,'01');
  send(buttons[0],'pointerdown');
  send(doc,'pointerup');
  assert.equal(snapshot().number,'01');
  send(buttons[3],'pointerdown');
  send(doc,'pointerup',0,38);
  assert.equal(snapshot().number,'01');
  idle();
  scene.destroy();
});
