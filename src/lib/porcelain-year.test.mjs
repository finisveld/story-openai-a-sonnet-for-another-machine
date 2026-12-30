import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountClassMotion } from './class-motion.mjs';
import { mountPorcelainYear } from './porcelain-year.mjs';

const template = readFileSync(new URL('../components/PorcelainYear.astro', import.meta.url), 'utf8');
const objectOrder = [...template.matchAll(/data-py-object="(\d)"/g)].map(m => m[1]);

// No DOM package: exercise the public mount and event listeners, not a copy
// of the interpolation code. Keep SVG paint attributes separate from style.
class Element extends EventTarget {
  constructor(dataset = {}) {
    super();
    this.dataset = dataset;
    this.attributes = {};
    this.style = {
      setProperty(name, value) { this[name] = value; },
      removeProperty(name) { delete this[name]; },
    };
  }
  setAttribute(k, v) { this.attributes[k] = v; }
  getAttribute(k) { return this.attributes[k] ?? null; }
  removeAttribute(k) { delete this.attributes[k]; }
  focus(options) { this.focused = options; }
  click() { this.dispatchEvent(new Event('click')); }
}

function fixture() {
  const root = new Element({ motion: 'porcelain' });
  const stage = new Element();
  const many = (n, name) => Array.from({ length: n }, (_, i) => new Element(name ? { [name]: String(i) } : {}));
  const keys = many(4, 'pyKey');
  const notes = many(4, 'pyNote');
  const objects = objectOrder.map(pyObject => new Element({ pyObject }));
  const nodes = { '[data-py-key]': keys, '[data-py-note]': notes, '[data-py-object]': objects };
  for (const name of ['wave', 'leaf', 'spoon', 'cast', 'scoop', 'sparks', 'fold', 'shoot', 'window', 'glint']) {
    const instances = template.match(new RegExp(`\\bpy-${name}\\b`, 'g')).length;
    nodes[`.py-${name}`] = many(instances * (name === 'leaf' ? 7 : 1));
  }
  root.querySelector = s => s === ':scope > .class-stage' ? stage : null;
  stage.querySelectorAll = s => nodes[s];
  function active() {
    const index = keys.findIndex(key => key.getAttribute('aria-pressed') === 'true');
    assert.notEqual(index, -1);
    for (let i = 0; i < 4; i++) {
      assert.equal(keys[i].getAttribute('aria-pressed'), String(i === index));
      assert.equal(notes[i].getAttribute('aria-hidden'), String(i !== index));
    }
    return index;
  }
  const frame = () => JSON.stringify(Object.values(nodes).flat().map(n => [n.style, n.attributes]));
  return { root, stage, keys, objects, nodes, active, frame };
}

const numbers = s => s.match(/-?\d+(?:\.\d+)?/g).map(Number);

test('four distinct hit targets, local SVG references and a single stage', () => {
  assert.match(template, /<div class="class-trip" data-motion="porcelain" data-travel="29000">\s*<figure class="class-stage"/);
  assert.match(template, /<\/figure>\s*<\/div>\s*$/);
  assert.deepEqual(objectOrder.slice().sort(), ['0', '1', '2', '3']);
  assert.match(template, /<button [^>]*type="button" data-py-key=\{i\}/);
  assert.match(template, /data-py-note=\{i\}/);
  const ids = [...template.matchAll(/\bid\('([\w-]+)'\)/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, name] of template.matchAll(/(?:paint|ref)\('([\w-]+)'\)/g)) assert.ok(ids.includes(name), name);
});

test('both projections move continuously and end clear of the captions; ripples and growth follow the same clock', () => {
  const f = fixture();
  const scene = mountPorcelainYear(f.root);
  const order = [];
  const previous = {};
  let shoot = 0;
  for (let i = 0; i <= 400; i++) {
    scene.paint(i / 400);
    const which = f.active();
    if (order.at(-1) !== which) order.push(which);
    const light = f.keys.map(k => Number(k.style['--py-light']));
    assert.ok(Math.abs(light.reduce((a, b) => a + b) - 1) < .001);
    assert.equal(light[which], Math.max(...light));
    for (const view of ['wide', 'tall']) {
      const pose = f.nodes['.py-spoon'][0].style[`--py-${view}`];
      const [x, y, degrees, scale] = numbers(pose);
      const tip = y + Math.cos(degrees * Math.PI / 180) * 285 * scale;
      assert.ok(tip < (view === 'wide' ? 555 : 1460), pose);
      if (previous[view]) {
        const [px, py, pa] = previous[view];
        assert.ok(Math.hypot(x - px, y - py) < 21, pose);
        assert.ok(Math.abs(degrees - pa) < 2, pose);
      }
      previous[view] = [x, y, degrees];
    }
    const scale = numbers(f.nodes['.py-shoot'][0].style.transform)[1];
    assert.ok(scale >= shoot && scale <= 1);
    if (i <= 270) assert.ok(scale < .3);
    shoot = scale;
  }
  assert.deepEqual(order, [0, 1, 2, 3]);
  assert.equal(shoot, 1);
  scene.paint(.35);
  const wave = f.nodes['.py-wave'][0];
  const before = wave.style.transform;
  scene.paint(.39);
  assert.notEqual(wave.style.transform, before);
  assert.ok(Number(f.nodes['.py-scoop'][1].style.opacity) > .99);
  scene.destroy();
});

test('the last quarter sweeps the cup, reverses exactly and leaves no window shadow on the still', () => {
  const layer = template.slice(template.indexOf('class="py-centre"'), template.indexOf('data-py-object="3"'));
  assert.match(layer, /pointer-events="none"[\s\S]*mask=\{paint\('aperture'\)\}[\s\S]*class="py-window" opacity="0"/);
  assert.match(layer, /class="py-glint"/);
  const f = fixture();
  const print = f.frame();
  const scene = mountPorcelainYear(f.root);
  const panes = f.nodes['.py-window'][0].style;
  const glint = f.nodes['.py-glint'][0].style;
  const read = () => [Number(panes.opacity), Number(glint.opacity), numbers(panes.transform)[0], numbers(glint.transform)[0]];
  const still = read();
  assert.deepEqual(still.slice(0, 2), [0, 1]);
  for (const t of [0, .375, .64, .75]) {
    scene.paint(t);
    assert.deepEqual(read().slice(0, 2), [0, 0]);
  }
  const frames = [];
  for (let i = 0; i <= 25; i++) {
    scene.paint((75 + i) / 100);
    const frame = read();
    const [beam, spot, x, angle] = frame;
    if (i > 0) {
      const previous = frames[i - 1];
      assert.ok(x > previous[2] && x - previous[2] < 21);
      assert.ok(spot >= previous[1] && angle <= previous[3]);
    }
    if (i > 0 && i < 25) assert.ok(beam > 0 && beam <= 1);
    frames.push(frame);
  }
  assert.ok(frames[10][2] < 0 && frames[15][2] > 0);
  assert.deepEqual(frames[20].slice(0, 2), [.5, .5]);
  assert.deepEqual(read(), still);
  for (let i = 24; i >= 0; i--) {
    scene.paint((75 + i) / 100);
    assert.deepEqual(read(), frames[i]);
  }
  f.keys[3].click();
  assert.deepEqual(read(), still);
  scene.paint(.94);
  scene.destroy();
  assert.equal(f.frame(), print);
});

test('seeks reproduce every dynamic property; object and name choose the same frame; teardown restores print', () => {
  const f = fixture();
  const print = f.frame();
  const scene = mountPorcelainYear(f.root);
  assert.equal(f.active(), 3);
  const times = [0, .217, .27, .376, .51, .648, .781, .946, 1];
  const frames = times.map(t => { scene.paint(t); return f.frame(); });
  for (const i of [5, 0, 8, 3, 2, 7, 6, 5, 4, 1]) {
    const key = i % 4;
    f.keys[key].click();
    assert.equal(f.active(), key);
    const selected = f.frame();
    scene.paint(0);
    f.objects.find(n => n.dataset.pyObject === String(key)).click();
    assert.deepEqual(f.keys[key].focused, { preventScroll: true });
    assert.equal(f.frame(), selected);
    scene.paint(times[i]);
    assert.equal(f.frame(), frames[i]);
  }
  scene.destroy();
  f.keys[0].focused = null;
  f.objects[0].click();
  assert.equal(f.keys[0].focused, null);
  assert.ok(f.keys.every(k => k.disabled));
  assert.equal(f.frame(), print);
});

test('class-motion holds manual focus until real scroll and reclaims it on recording, even at the same progress', () => {
  const f = fixture();
  const view = { scrollY: 0 };
  const flags = new Set();
  f.root.ownerDocument = { defaultView: view, documentElement: { classList: { contains: flag => flags.has(flag) } } };
  let followFrame;
  const follow = (root, stage, callback) => {
    assert.equal(stage, f.stage);
    followFrame = () => callback({ progress: .39, travel: 29000 });
    return () => {};
  };
  const detach = mountClassMotion([f.root], new Map([['porcelain', mountPorcelainYear]]), follow, { matches: true });
  followFrame();
  const recorded = f.frame();
  f.root.click(); // root capture, then the target button
  f.keys[3].click();
  followFrame();
  assert.equal(f.active(), 3);
  view.scrollY++;
  followFrame();
  assert.equal(f.frame(), recorded);
  f.root.click();
  f.keys[0].click();
  flags.add('recording');
  followFrame();
  assert.equal(f.frame(), recorded);
  detach();
});

test('direct live plates isolate last-quarter seeks, duplicate resting clicks, teardown listeners, and remount state', () => {
  const first = fixture();
  const second = fixture();
  const firstScene = mountPorcelainYear(first.root);
  const secondScene = mountPorcelainYear(second.root);
  const pane = plate => plate.nodes['.py-window'][0].style;
  const glint = plate => plate.nodes['.py-glint'][0].style;

  // Sample just before, within, and at the end of the sweep on one instance;
  // the other is intentionally left at its independently painted rest frame.
  firstScene.paint(.749);
  assert.equal(Number(pane(first).opacity), 0);
  assert.equal(Number(glint(first).opacity), 0);
  const secondAtRest = second.frame();
  firstScene.paint(.76);
  assert.ok(Number(pane(first).opacity) > 0);
  assert.equal(Number(glint(first).opacity), 0);
  assert.equal(second.frame(), secondAtRest);
  const firstAt76 = first.frame();
  secondScene.paint(.94);
  assert.ok(Number(pane(second).opacity) > 0);
  assert.ok(Number(glint(second).opacity) > 0);
  const secondAt94 = second.frame();
  assert.equal(first.frame(), firstAt76);
  firstScene.paint(1);
  assert.equal(Number(pane(first).opacity), 0);
  assert.equal(Number(glint(first).opacity), 1);
  firstScene.paint(.76);
  assert.equal(first.frame(), firstAt76);
  assert.equal(second.frame(), secondAt94);

  // A repeated activation at a resting stop is idempotent, not an accumulated
  // second listener or an extra transform write with a different pose.
  secondScene.paint(1);
  const secondRest = second.frame();
  second.keys[3].click();
  const secondAfterFirstClick = second.frame();
  second.keys[3].click();
  assert.equal(second.frame(), secondAfterFirstClick);
  assert.equal(secondAfterFirstClick, secondRest);

  // Destroy the first plate, then probe its old targets while the second plate
  // changes focus. The dead plate must remain reset and the live one must move.
  firstScene.destroy();
  const firstAfterDestroy = first.frame();
  firstScene.paint(.94);
  assert.equal(first.frame(), firstAfterDestroy);
  first.keys[1].click();
  first.objects.find(node => node.dataset.pyObject === '3').click();
  assert.equal(first.frame(), firstAfterDestroy);
  const secondBeforeFocus = second.frame();
  second.objects.find(node => node.dataset.pyObject === '0').click();
  assert.equal(second.active(), 0);
  assert.notEqual(second.frame(), secondBeforeFocus);
  assert.equal(first.frame(), firstAfterDestroy);

  // A later mount on the same root must match a clean direct fixture, with no
  // old transform, opacity, aria state, or dead callback left behind.
  const clean = fixture();
  const cleanScene = mountPorcelainYear(clean.root);
  const remounted = mountPorcelainYear(first.root);
  assert.equal(first.frame(), clean.frame());
  const remountedAtRest = first.frame();
  first.keys[0].click();
  const remountedAtSalt = first.frame();
  assert.notEqual(remountedAtSalt, remountedAtRest);
  first.keys[0].click();
  assert.equal(first.frame(), remountedAtSalt);
  assert.equal(second.active(), 0);

  remounted.destroy();
  cleanScene.destroy();
  secondScene.destroy();
  assert.equal(first.frame(), firstAfterDestroy);
});
