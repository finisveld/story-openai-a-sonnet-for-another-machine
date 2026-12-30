import test from 'node:test';
import assert from 'node:assert/strict';
import { mountValleyPrint, projectValleyPoint, valleyFrame } from './valley-print.mjs';

function near(a, b, tolerance = 1e-7) {
  assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`);
}

// Read the actual path and transform, not another call to the generator's evaluator.
function section(f) {
  const [tx, ty] = f.camera.slice(10, -1).split(' ').map(Number);
  const [first, ...curves] = f.cut.split(' V')[0].slice(1).split(' C');
  let [x, y] = first.split(' ').map(Number);
  const segments = curves.map(text => {
    const [u, a, v, b, w, c] = text.split(' ').map(Number);
    near(u - x, v - u);
    near(v - u, w - v);
    const result = { x, y, a, b, w, c };
    x = w;
    y = c;
    return result;
  });
  for (let i = 1; i < segments.length; i++) {
    const left = segments[i - 1];
    const right = segments[i];
    near((left.c - left.b) / (left.w - left.x), (right.a - right.y) / (right.w - right.x));
  }
  function yAt(screenX) {
    const q = screenX - tx;
    const s = segments.find(p => p.x <= q && p.w >= q);
    assert.ok(s, `no printed curve at x=${screenX}`);
    const t = (q - s.x) / (s.w - s.x);
    const h = 1 - t;
    return ty + h ** 3 * s.y + 3 * h * h * t * s.a + 3 * h * t * t * s.b + t ** 3 * s.c;
  }
  return { tx, ty, yAt };
}

test('both ends of every chord lie on the printed parabola and its bisector reaches the minimum', () => {
  for (const requested of [-1, 201, 253.75, 369, 462.6, 900, undefined]) {
    const f = valleyFrame(.32, requested);
    const { yAt } = section(f);
    assert.ok(f.r >= 200 && f.r <= 490);
    const left = 600 - f.r;
    const right = 600 + f.r;
    near(yAt(left), f.y);
    near(yAt(right), f.y);
    near((left + right) / 2, f.footX);
    near(f.footY, yAt(f.footX));
    near(f.footY, 550);
    assert.ok(f.footY > f.y);
    for (let x = 0; x <= 600; x += 12) {
      near(yAt(600 + x), 550 - 240 * (x / 540) ** 2);
      near(yAt(600 + x), yAt(600 - x));
    }
  }
});

test('the tracked foot stays on the engraving through the turn, then descends for over two widths', () => {
  let worldX = 600;
  let worldY = 420;
  for (let i = 0; i <= 200; i++) {
    const t = .55 + i * .45 / 200;
    const f = valleyFrame(t);
    const { tx, ty, yAt } = section(f);
    near(f.footY, yAt(f.footX));
    for (let x = 0; x <= 1200; x += 10) {
      const y = yAt(x);
      assert.ok(y > 0 && y < 720);
      if (t >= .695 && x) assert.ok(y > yAt(x - 10));
    }
    if (t < .695) continue;
    assert.ok(f.footX - tx >= worldX);
    assert.ok(f.footY - ty >= worldY);
    worldX = f.footX - tx;
    worldY = f.footY - ty;
  }
  assert.ok(worldX - 600 > 2400 && worldY - 420 > 500);
});

test('screen-space projection respects the aspect ratio and clamps to the reachable arc', () => {
  for (const [width, height] of [[320, 568], [390, 844], [1280, 720]]) {
    for (const [x, y] of [[410, 500], [330, 369], [24, 600], [510, 193]]) {
      const d2 = r => ((x - r) * width / 1200) ** 2 + ((y - 550 + 240 * (r / 540) ** 2) * height / 720) ** 2;
      const best = projectValleyPoint(x, y, width, height);
      assert.ok(best >= 200 && best <= 490);
      for (let r = 200; r <= 490; r++) assert.ok(d2(best) <= d2(r) + .02);
    }
  }
});

class Element {
  attrs = {};
  style = { setProperty(name, value) { this[name] = value; } };
  listeners = new Map();
  captures = new Set();
  setAttribute(key, value) { this.attrs[key] = String(value); }
  removeAttribute(key) { delete this.attrs[key]; }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) { assert.ok(this.listeners.get(type).delete(fn)); }
  fire(type, data = {}) {
    let prevented = false;
    const event = { currentTarget: this, preventDefault() { prevented = true; }, ...data };
    for (const fn of this.listeners.get(type) ?? []) fn(event);
    return prevented;
  }
  setPointerCapture(id) { this.captures.add(id); }
  hasPointerCapture(id) { return this.captures.has(id); }
  releasePointerCapture(id) { assert.ok(this.captures.delete(id)); }
}

function fixture(width = 390, height = 844) {
  const root = new Element();
  const nodes = {};
  for (const name of ['plate', 'select', 'page', 'handle', 'measure', 'ruler', 'foot', 'sun', 'cut', 'camera', 'near', 'far']) {
    const count = ({ select: 3, page: 3, handle: 2 })[name] ?? 1;
    nodes[name] = Array.from({ length: count }, () => new Element());
  }
  root.querySelectorAll = selector => nodes[selector.slice(9, -1)];
  root.querySelector = selector => root.querySelectorAll(selector)[0];
  nodes.plate[0].getBoundingClientRect = () => ({ width, height });
  const read = () => ({
    chapter: nodes.page.findIndex(page => !page.hidden),
    selected: nodes.select.map(tab => tab.attrs['aria-pressed']),
    level: nodes.handle.map(el => el.attrs['aria-valuenow']),
    measure: nodes.measure[0].hidden,
    opacity: nodes.measure[0].style.opacity,
    top: nodes.ruler[0].style.top,
    r: (50 - parseFloat(nodes.ruler[0].style['--vp-inset'])) * 12,
    drop: nodes.ruler[0].style['--vp-drop'],
    foot: [nodes.foot[0].style.left, nodes.foot[0].style.top],
    sun: nodes.sun[0].style.left,
    cut: nodes.cut[0].attrs.d,
    layers: ['camera', 'near', 'far'].map(name => nodes[name][0].attrs.transform),
  });
  return { root, ...nodes, elements: [root, ...Object.values(nodes).flat()], read };
}

test('scroll alone plays all three views and reverses without history, including clamped end stops', () => {
  const el = fixture();
  const scene = mountValleyPrint(el.root);
  el.plate[0].getBoundingClientRect = () => assert.fail('paint must not force layout');
  const stops = [0, .13, .28, .35, .43, .56, .63, .695, .79, .96, 1];
  const frames = stops.map(t => { scene.paint(t); return el.read(); });
  assert.deepEqual(frames.map(f => f.chapter), [0, 0, 1, 1, 1, 2, 2, 2, 2, 2, 2]);
  assert.notEqual(frames[0].r, frames[1].r);
  assert.equal(frames[2].drop, '0%');
  assert.ok(parseFloat(frames[3].drop) > 0 && parseFloat(frames[3].drop) < 100);
  assert.equal(frames[4].drop, '100%');
  assert.ok(frames[6].measure);
  assert.notDeepEqual(frames[8].layers, frames[9].layers);
  scene.paint(2);
  assert.deepEqual(el.read(), frames.at(-1));
  for (let i = stops.length - 1; i >= 0; i--) {
    scene.paint(stops[i]);
    assert.deepEqual(el.read(), frames[i]);
  }
  scene.paint(-1);
  assert.deepEqual(el.read(), frames[0]);
  scene.destroy();
});

test('a manual proof survives identical paints, not the next scroll; mounts are independent', () => {
  const a = fixture();
  const b = fixture();
  const first = mountValleyPrint(a.root);
  const second = mountValleyPrint(b.root);
  const initial = b.read();
  first.paint(.08);
  for (const index of [2, 1, 0, 2]) {
    a.select[index].fire('click');
    const selected = a.read();
    assert.equal(selected.chapter, index);
    assert.equal(selected.selected[index], 'true');
    first.paint(.08);
    assert.deepEqual(a.read(), selected);
  }
  assert.deepEqual(b.read(), initial);
  first.paint(.079);
  second.paint(.079);
  assert.deepEqual(a.read(), b.read());
  first.destroy();
  second.destroy();
});

test('only the two handles capture drags, including off-centre grabs, cancellation and keyboard control', () => {
  for (const [width, height] of [[320, 568], [390, 844], [1280, 720]]) {
    const el = fixture(width, height);
    const scene = mountValleyPrint(el.root);
    for (const node of el.elements) {
      assert.ok(!node.listeners.has('wheel') && !node.listeners.has('touchmove'));
      assert.equal(node.listeners.has('pointerdown'), el.handle.includes(node));
    }
    for (const [i, target] of [235, 451].entries()) {
      const handle = el.handle[i];
      const sign = i ? 1 : -1;
      const before = el.read();
      const origin = { pointerId: 8, button: 0, clientX: (600 + sign * before.r) * width / 1200 + 8,
        clientY: parseFloat(before.top) * height / 100 - 6 };
      handle.fire('pointerdown', origin);
      assert.ok(handle.hasPointerCapture(8));
      const move = { pointerId: 8, clientX: (600 + sign * target) * width / 1200 + 8,
        clientY: (550 - 240 * (target / 540) ** 2) * height / 720 - 6 };
      handle.fire('pointermove', { ...move, pointerId: 9 });
      assert.deepEqual(el.read(), before);
      handle.fire('pointermove', move);
      handle.fire(i ? 'pointercancel' : 'pointerup', move);
      assert.equal(handle.captures.size, 0);
      scene.paint(0);
      const after = el.read();
      near(after.r, target, .0001);
      near(parseFloat(after.top) * 7.2, 550 - 240 * (target / 540) ** 2, .0001);
      assert.equal(after.level[0], after.level[1]);
      handle.fire('pointermove', origin);
      assert.deepEqual(el.read(), after);
    }
    const [left, right] = el.handle;
    assert.ok(left.fire('keydown', { key: 'ArrowLeft' }));
    assert.ok(el.read().r > 451);
    assert.ok(right.fire('keydown', { key: 'ArrowLeft' }));
    near(el.read().r, 451, .0001);
    assert.ok(!left.fire('keydown', { key: 'Tab' }));
    left.fire('keydown', { key: 'End' });
    assert.deepEqual(el.read().level, ['100', '100']);
    scene.paint(.12);
    near(el.read().r, valleyFrame(.12).r);
    scene.destroy();
  }
});

test('lost capture or travel away from the section cannot leave a stale drag', () => {
  const el = fixture();
  const scene = mountValleyPrint(el.root);
  const [left, right] = el.handle;
  const down = { button: 0, pointerId: 3, clientX: 62, clientY: 470 };
  left.fire('pointerdown', down);
  left.releasePointerCapture(3);
  left.fire('lostpointercapture', down);
  left.fire('pointermove', { ...down, clientY: 10 });
  near(el.read().r, valleyFrame(0).r);
  right.fire('pointerdown', { ...down, pointerId: 4 });
  assert.ok(right.hasPointerCapture(4));
  scene.paint(.9);
  assert.equal(right.captures.size, 0);
  const downhill = el.read();
  right.fire('pointermove', { ...down, pointerId: 4, clientY: 10 });
  assert.deepEqual(el.read(), downhill);
  scene.destroy();
});

test('destroy releases an active pointer, removes listeners, restores the proof and allows remount', () => {
  const el = fixture();
  const scene = mountValleyPrint(el.root);
  const initial = el.read();
  scene.paint(.4);
  el.handle[1].fire('pointerdown', { pointerId: 21, button: 0, clientX: 260, clientY: 455 });
  assert.ok(el.handle[1].hasPointerCapture(21));
  scene.destroy();
  scene.destroy();
  scene.paint(1);
  assert.deepEqual(el.read(), initial);
  assert.ok(!('data-vp-live' in el.root.attrs));
  for (const elem of el.elements) {
    assert.equal(elem.captures.size, 0);
    for (const listeners of elem.listeners.values()) assert.equal(listeners.size, 0);
  }
  const again = mountValleyPrint(el.root);
  again.paint(1);
  assert.equal(el.read().chapter, 2);
  again.destroy();
});

test('a live drag rereads a changed plate after degenerate sizes, then lost capture and reverse travel leave a usable handle', () => {
  const el = fixture(390, 844);
  const scene = mountValleyPrint(el.root);
  let rect = { width: 390, height: 844 };
  let reads = 0;
  el.plate[0].getBoundingClientRect = () => {
    reads += 1;
    return rect;
  };
  const handle = el.handle[1];
  const initial = el.read();
  const oldWidth = rect.width;
  const oldHeight = rect.height;
  const initialY = parseFloat(initial.top) * 7.2;
  const grab = {
    pointerId: 31,
    button: 0,
    clientX: (600 + initial.r) * oldWidth / 1200 + 11,
    clientY: parseFloat(initial.top) * oldHeight / 100 + 7,
  };
  handle.fire('pointerdown', grab);
  assert.ok(handle.hasPointerCapture(31));

  rect = { width: 0, height: 0 };
  const beforeDegenerate = el.read();
  handle.fire('pointermove', { ...grab, clientX: 80, clientY: 90 });
  assert.deepEqual(el.read(), beforeDegenerate);

  const target = 300;
  const targetY = 550 - 240 * (target / 540) ** 2;
  rect = { width: 780, height: 560 };
  const validMove = {
    ...grab,
    clientX: grab.clientX + (target - initial.r) * rect.width / 1200,
    clientY: grab.clientY + (targetY - initialY) * rect.height / 720,
  };
  handle.fire('pointermove', validMove);
  assert.equal(reads, 2);
  near(el.read().r, target, .001);
  near(parseFloat(el.read().top) * rect.height / 100, targetY * rect.height / 720, .001);
  assert.ok(handle.hasPointerCapture(31));

  handle.releasePointerCapture(31);
  handle.fire('lostpointercapture', { pointerId: 31 });
  assert.equal(handle.captures.size, 0);
  scene.paint(.48);
  scene.paint(.12);
  const reverse = el.read();
  handle.fire('pointermove', { ...validMove, clientY: validMove.clientY + 200 });
  assert.deepEqual(el.read(), reverse);

  const delta = (490 - 200) / 25;
  assert.ok(handle.fire('keydown', { key: 'ArrowLeft' }));
  near(el.read().r, reverse.r - delta, .001);

  const current = el.read();
  handle.fire('pointerdown', {
    pointerId: 32,
    button: 0,
    clientX: (600 + current.r) * rect.width / 1200,
    clientY: parseFloat(current.top) * rect.height / 100,
  });
  assert.ok(handle.hasPointerCapture(32));
  handle.fire('pointerup', { pointerId: 32 });
  assert.equal(handle.captures.size, 0);
  scene.destroy();
});
