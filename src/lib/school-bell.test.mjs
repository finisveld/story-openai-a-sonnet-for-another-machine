import test from 'node:test';
import assert from 'node:assert/strict';
import { bellFrame } from './school-bell.mjs';

test('clamps to silent frames and approaches rest with zero angular speed', () => {
  const rest = (radius) => ({
    bell: 0,
    clapper: 0,
    rings: Array.from({ length: 3 }, () => ({ radius, opacity: 0 })),
  });
  for (const t of [-Infinity, -0.1, 0, NaN]) assert.deepEqual(bellFrame(t), rest(22));
  for (const t of [1, 1.1, Infinity]) assert.deepEqual(bellFrame(t), rest(145));

  const h = 1e-6;
  for (const key of ['bell', 'clapper']) {
    assert.ok(Math.abs(bellFrame(h)[key] / h) < 0.01);
    assert.ok(Math.abs(bellFrame(1 - h)[key] / h) < 0.01);
  }
});

test('both swings alternate and decay, with the clapper trailing by 1/16', () => {
  const n = 1024;
  const frames = Array.from({ length: n + 1 }, (_, i) => bellFrame(i / n));
  function extrema(key) {
    const points = [];
    for (let i = 1; i < n; i++) {
      const value = frames[i][key];
      const incoming = value - frames[i - 1][key];
      const outgoing = frames[i + 1][key] - value;
      if (incoming * outgoing < 0) points.push([i / n, value]);
    }
    return points;
  }
  assert.deepEqual(extrema('bell'), [[1 / 8, 24], [3 / 8, -16], [5 / 8, 8]]);
  assert.deepEqual(extrema('clapper'), [[3 / 16, 30], [7 / 16, -20], [11 / 16, 10]]);
  for (const [i, { bell, clapper }] of frames.entries()) {
    assert.ok(bell >= -16 && bell <= 24);
    assert.ok(clapper >= -20 && clapper <= 30);
    assert.equal(clapper, 1.25 * frames[Math.max(0, i - n / 16)].bell);
  }
});

test('each strike starts one expanding, fading ripple', () => {
  const duration = 5 / 16;
  for (const [index, strike] of [3 / 16, 7 / 16, 11 / 16].entries()) {
    const ring = (t) => bellFrame(t).rings[index];
    assert.deepEqual(ring(strike - 1e-6), { radius: 22, opacity: 0 });
    let previous = ring(strike);
    assert.deepEqual(previous, { radius: 22, opacity: 1 });
    assert.deepEqual(ring(strike + duration / 2), { radius: 83.5, opacity: 0.25 });
    for (let step = 1; step <= 64; step++) {
      const next = ring(strike + duration * step / 64);
      assert.ok(next.radius > previous.radius);
      assert.ok(next.opacity < previous.opacity);
      previous = next;
    }
    assert.deepEqual(previous, { radius: 145, opacity: 0 });
  }
});

test('seeking backwards reproduces the same frames without sharing mutable output', () => {
  const times = [0, 3 / 16, 0.33, 0.45, 0.72, 1];
  const forward = times.map(bellFrame);
  assert.deepEqual(forward[1], {
    bell: 17.75,
    clapper: 30,
    rings: [
      { radius: 22, opacity: 1 },
      { radius: 22, opacity: 0 },
      { radius: 22, opacity: 0 },
    ],
  });
  const backward = [...times].reverse().map(bellFrame);
  backward.reverse();
  assert.deepEqual(backward, forward);
  backward[1].rings[0].opacity = 0;
  assert.equal(forward[1].rings[0].opacity, 1);
});

import { mountBell } from './school-bell.mjs';

// Only the SVG attributes, queries and local input APIs used by the adapter.
function element(attributes = {}) {
  const attrs = new Map(Object.entries(attributes));
  return {
    getAttribute: (name) => attrs.get(name) ?? null,
    setAttribute: (name, value) => attrs.set(name, String(value)),
    removeAttribute: (name) => attrs.delete(name),
    snapshot: () => Object.fromEntries(attrs),
  };
}

function school() {
  const svg = element({
    viewBox: '0 0 1600 900', preserveAspectRatio: 'xMidYMid slice',
    role: 'img', tabindex: '-1', 'aria-hidden': 'true',
  });
  const sky = element();
  const hills = element({ transform: '' });
  const house = element({ transform: 'translate(800 344)' });
  const bank = element();
  const bell = element();
  const tongue = element({ transform: 'scale(1)' });
  const circles = [element({ r: '20' }), element({ opacity: '0.3' }), element()];
  const nodes = {
    '.school-sky': sky, '.school-hills': hills, '.school-house': house,
    '.school-bank': bank, '#bell': bell, '#tongue': tongue,
  };
  const root = { querySelector: (s) => s === '.school-stage > svg' ? svg : null };
  svg.querySelector = (s) => nodes[s] ?? null;
  svg.querySelectorAll = (s) => s === '.peal circle' ? circles : [];
  const listeners = new Map();
  svg.addEventListener = (type, fn) => {
    assert.ok(!listeners.has(type), `duplicate ${type}`);
    listeners.set(type, fn);
  };
  svg.removeEventListener = (type, fn) => {
    assert.equal(listeners.get(type), fn);
    listeners.delete(type);
  };
  function send(type, data = {}) {
    const event = {
      isPrimary: true, pointerId: 1, clientX: 100, button: 0,
      defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...data,
    };
    listeners.get(type)?.(event);
    return event;
  }
  svg.getBoundingClientRect = () => ({ width: 320 });
  svg.capture = null;
  svg.setPointerCapture = (id) => { svg.capture = id; };
  svg.hasPointerCapture = (id) => svg.capture === id;
  svg.releasePointerCapture = (id) => {
    assert.equal(svg.capture, id);
    svg.capture = null;
  };
  const snapshot = () => [svg, ...Object.values(nodes), ...circles].map((node) => node.snapshot());
  return { root, svg, sky, hills, house, bank, bell, tongue, circles, send, listeners, snapshot };
}

function checkFrame(scene, t) {
  const frame = bellFrame(t);
  assert.equal(scene.bell.getAttribute('transform'), `rotate(${frame.bell})`);
  assert.equal(scene.tongue.getAttribute('transform'), `scale(1) rotate(${frame.clapper})`);
  scene.circles.forEach((circle, i) => {
    assert.equal(circle.getAttribute('r'), String(frame.rings[i].radius));
    assert.equal(circle.getAttribute('opacity'), String(frame.rings[i].opacity));
  });
  assert.equal(scene.svg.getAttribute('aria-valuenow'), String(Math.round(t * 100)));
}

test('paint maps the pure frame to local joints and rings without accumulating transforms', () => {
  const scene = school();
  scene.svg.getBoundingClientRect = () => assert.fail('host paint must not force layout');
  const { paint, destroy } = mountBell(scene.root);
  checkFrame(scene, 0);
  const start = scene.snapshot();
  for (const t of [3 / 16, 7 / 16, 11 / 16, 0.37, 1]) {
    paint(t);
    checkFrame(scene, t);
  }
  const end = scene.snapshot();
  paint(0.5);
  const middle = scene.snapshot();
  paint(Infinity);
  assert.deepEqual(scene.snapshot(), end);
  paint(-2);
  assert.deepEqual(scene.snapshot(), start);
  paint(0.5);
  assert.deepEqual(scene.snapshot(), middle);
  paint(NaN);
  assert.deepEqual(scene.snapshot(), start);
  destroy();
});

function camera(node) {
  const transform = node.getAttribute('transform');
  const [scale, b, c, sy, x, y] = /^matrix\(([^)]+)\)/.exec(transform)[1].split(' ').map(Number);
  assert.deepEqual([b, c, sy], [0, 0, scale]);
  assert.ok(x <= 0 && y <= 0 && 1600 * scale + x >= 1600 && 900 * scale + y >= 900);
  assert.ok(Math.abs(600 * scale + y - 600) < 1e-9);
  return { scale, x, y, center: 800 * scale + x };
}

test('plates cover the viewBox, share a ground line and keep the tower inside both slices', () => {
  const scene = school();
  const controller = mountBell(scene.root);
  let previous;
  for (let step = 0; step <= 64; step++) {
    controller.paint(step / 64);
    assert.equal(scene.svg.getAttribute('viewBox'), '0 0 1600 900');
    assert.equal(scene.svg.getAttribute('preserveAspectRatio'), 'xMidYMid slice');
    assert.equal(scene.house.getAttribute('transform'),
      `${scene.bank.getAttribute('transform')} translate(800 344)`);
    const planes = [scene.sky, scene.hills, scene.bank].map(camera);
    const [sky, hills, ground] = planes;
    assert.ok(sky.scale < hills.scale && hills.scale < ground.scale);
    if (previous) {
      assert.ok(planes.every((plane, i) => plane.scale > previous[i].scale));
      const [far, mid, near] = planes.map((plane, i) => plane.center - previous[i].center);
      assert.ok(0 < far && far < mid && mid < near);
    }
    previous = planes;
    for (const [width, height] of [[320, 568], [1280, 720]]) {
      const slice = Math.max(width / 1600, height / 900);
      const radius = 145 * ground.scale;
      const dx = ground.center - 800;
      const dy = 344 * ground.scale + ground.y - 450;
      assert.ok((Math.abs(dx) + radius) * slice < width / 2);
      assert.ok((Math.abs(dy) + radius) * slice < height / 2);
    }
  }
  controller.destroy();
});

test('one captured pointer scrubs from the current frame and hands back to the host', () => {
  const scene = school();
  const { svg, send } = scene;
  const { paint, destroy } = mountBell(scene.root);
  paint(1 / 8);
  send('pointerdown', { button: 2 });
  send('pointerdown', { isPrimary: false });
  assert.equal(svg.capture, null);
  send('pointerdown');
  assert.equal(svg.capture, 1);
  send('pointermove', { clientX: 120 });
  send('pointerup', { pointerId: 2 });
  send('pointermove', { pointerId: 2, clientX: 300 });
  paint(0.8);
  checkFrame(scene, 3 / 16);
  send('pointermove', { clientX: -20 });
  checkFrame(scene, 0);
  send('pointermove', { clientX: 450 });
  checkFrame(scene, 1);
  send('pointermove', { clientX: 100 });
  send('pointerup');
  assert.equal(svg.capture, null);
  checkFrame(scene, 1 / 8);
  paint(0.8);
  checkFrame(scene, 0.8);
  for (const type of ['pointercancel', 'lostpointercapture', 'blur']) {
    send('pointerdown');
    send('pointermove', { clientX: 140 });
    send(type);
    assert.equal(svg.capture, null);
    paint(0.4);
    checkFrame(scene, 0.4);
  }
  svg.getBoundingClientRect = () => ({ width: 0 });
  send('pointerdown');
  paint(0.6);
  checkFrame(scene, 0.6);
  svg.getBoundingClientRect = () => ({ width: 320 });
  svg.setPointerCapture = () => { throw new Error('pointer already inactive'); };
  send('pointerdown');
  paint(0.9);
  checkFrame(scene, 0.9);
  destroy();
});

test('slider keys seek locally without swallowing page shortcuts or getting stuck on blur', () => {
  const scene = school();
  const { send, svg } = scene;
  const controller = mountBell(scene.root);
  assert.equal(svg.getAttribute('role'), 'slider');
  assert.equal(svg.getAttribute('aria-hidden'), null);
  assert.ok(svg.getAttribute('aria-label'));
  for (const data of [{ key: 'Tab' }, { key: 'ArrowRight', ctrlKey: true }]) {
    assert.equal(send('keydown', data).defaultPrevented, false);
  }
  controller.paint(0.5);
  assert.equal(send('keydown', { key: 'ArrowLeft' }).defaultPrevented, true);
  controller.paint(1);
  checkFrame(scene, 15 / 32);
  send('keyup', { key: 'ArrowLeft' });
  controller.paint(1);
  checkFrame(scene, 1);
  send('keydown', { key: 'Home' });
  checkFrame(scene, 0);
  send('keyup', { key: 'Home' });
  send('keydown', { key: 'End' });
  checkFrame(scene, 1);
  send('blur');
  controller.paint(0.25);
  checkFrame(scene, 0.25);
  controller.destroy();
});

test('roots with duplicate SVG ids are isolated; remount and disposal restore authored state', () => {
  const a = school();
  const b = school();
  b.svg.setAttribute('aria-label', 'School tower');
  const original = a.snapshot();
  const first = mountBell(a.root);
  const other = mountBell(b.root);
  other.paint(0.25);
  first.paint(0.7);
  a.send('pointerdown');
  const fresh = mountBell(a.root);
  assert.equal(a.svg.capture, null);
  fresh.paint(0.5);
  first.paint(0);
  first.destroy();
  checkFrame(a, 0.5);
  a.send('pointerdown');
  fresh.destroy();
  fresh.destroy();
  fresh.paint(0.9);
  a.send('keydown', { key: 'Home' });
  assert.deepEqual(a.snapshot(), original);
  assert.equal(a.listeners.size, 0);
  assert.equal(a.svg.capture, null);
  assert.deepEqual(Object.getOwnPropertySymbols(a.root), []);
  checkFrame(b, 0.25);
  assert.equal(b.svg.getAttribute('aria-label'), 'School tower');
  other.destroy();
});

test('an incomplete illustration is left untouched', () => {
  const scene = school();
  scene.circles.pop();
  const original = scene.snapshot();
  for (const root of [null, scene.root]) {
    const controller = mountBell(root);
    controller.paint(0.5);
    controller.destroy();
  }
  assert.deepEqual(scene.snapshot(), original);
  assert.equal(scene.listeners.size, 0);
});

test('keyboard and pointer ownership is exclusive, and capture loss releases the host paint gate', () => {
  const scene = school();
  const controller = mountBell(scene.root);
  const { send, svg } = scene;

  controller.paint(0.5);
  assert.equal(send('keydown', { key: 'ArrowRight' }).defaultPrevented, true);
  // A second pointer cannot steal a playhead owned by the key.
  send('pointerdown', { pointerId: 2, clientX: 220 });
  assert.equal(svg.capture, null);
  controller.paint(0.9);
  checkFrame(scene, 17 / 32);

  send('keyup', { key: 'ArrowRight' });
  controller.paint(0.9);
  checkFrame(scene, 0.9);

  // Conversely, a pointer owner rejects keyboard input and another pointer.
  send('pointerdown', { pointerId: 1, clientX: 100 });
  assert.equal(svg.capture, 1);
  assert.equal(send('keydown', { key: 'ArrowLeft' }).defaultPrevented, false);
  send('pointerdown', { pointerId: 2, clientX: 220 });
  assert.equal(svg.capture, 1);
  controller.paint(0.2);
  checkFrame(scene, 0.9);
  send('pointermove', { pointerId: 2, clientX: 300 });
  checkFrame(scene, 0.9);

  send('pointermove', { pointerId: 1, clientX: 132 });
  checkFrame(scene, 1);
  send('lostpointercapture', { pointerId: 2 });
  assert.equal(svg.capture, 1);
  send('lostpointercapture', { pointerId: 1 });
  assert.equal(svg.capture, null);
  controller.paint(0.2);
  checkFrame(scene, 0.2);
  controller.destroy();
});

test('blur clears pointer and keyboard ownership across unrelated input events', () => {
  const scene = school();
  const controller = mountBell(scene.root);
  const { send, svg } = scene;

  controller.paint(0.25);
  send('pointerdown', { pointerId: 1, clientX: 100 });
  send('pointerdown', { pointerId: 2, clientX: 200 });
  assert.equal(svg.capture, 1);
  // Keyboard input is ignored while the first pointer owns the scrubber.
  assert.equal(send('keydown', { key: 'ArrowRight' }).defaultPrevented, false);
  send('blur');
  assert.equal(svg.capture, null);
  controller.paint(0.75);
  checkFrame(scene, 0.75);

  assert.equal(send('keydown', { key: 'ArrowLeft' }).defaultPrevented, true);
  send('pointerdown', { pointerId: 2, clientX: 200 });
  assert.equal(svg.capture, null);
  // An unrelated lost-capture notification cannot release a different owner.
  send('lostpointercapture', { pointerId: 2 });
  controller.paint(0.8);
  checkFrame(scene, 23 / 32);
  send('blur');
  controller.paint(0.8);
  checkFrame(scene, 0.8);
  controller.destroy();
});

test('each held key survives the other key release in either order', () => {
  for (const releaseOrder of [
    ['ArrowLeft', 'ArrowRight'],
    ['ArrowRight', 'ArrowLeft'],
  ]) {
    const scene = school();
    const controller = mountBell(scene.root);
    const { send } = scene;
    controller.paint(0.5);
    send('keydown', { key: 'ArrowRight' });
    send('keydown', { key: 'ArrowLeft' });
    checkFrame(scene, 0.5);

    send('keyup', { key: releaseOrder[0] });
    controller.paint(0.97);
    // The other key still owns the playhead, so the host frame is ignored.
    checkFrame(scene, 0.5);
    send('keyup', { key: releaseOrder[1] });
    controller.paint(0.97);
    checkFrame(scene, 0.97);
    controller.destroy();
  }
});

test('repeated keydown does not require repeated keyup, while preserving one-step output', () => {
  const scene = school();
  const controller = mountBell(scene.root);
  const { send } = scene;
  controller.paint(0.5);
  send('keydown', { key: 'ArrowRight' });
  checkFrame(scene, 17 / 32);
  send('keydown', { key: 'ArrowRight', repeat: true });
  // The repeat keeps the same owner and retains the existing per-keydown step.
  checkFrame(scene, 18 / 32);
  send('keyup', { key: 'ArrowRight' });
  controller.paint(0.97);
  checkFrame(scene, 0.97);
  controller.destroy();
});

test('blur releases all keys, and destroy permits an immediate clean remount', () => {
  const scene = school();
  const controller = mountBell(scene.root);
  const { send } = scene;
  controller.paint(0.5);
  send('keydown', { key: 'ArrowRight' });
  send('keydown', { key: 'ArrowLeft' });
  send('blur');
  controller.paint(0.97);
  checkFrame(scene, 0.97);
  // Keyups arriving after blur do not recreate an owner.
  send('keyup', { key: 'ArrowRight' });
  send('keyup', { key: 'ArrowLeft' });
  controller.paint(0.25);
  checkFrame(scene, 0.25);

  send('keydown', { key: 'ArrowRight' });
  send('keydown', { key: 'ArrowLeft' });
  controller.destroy();
  const fresh = mountBell(scene.root);
  fresh.paint(0.97);
  checkFrame(scene, 0.97);
  fresh.destroy();
});
