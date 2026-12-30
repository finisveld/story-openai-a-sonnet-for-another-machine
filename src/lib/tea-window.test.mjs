import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountTeaWindow } from './tea-window.mjs';
import { mountClassMotion } from './class-motion.mjs';

const template = readFileSync(new URL('../components/TeaWindow.astro', import.meta.url), 'utf8');
const lights = ['light0', 'light1', 'light2'];
const parts = [...template.matchAll(/data-tw="(\w+)"/g)].map(m => m[1]).concat(lights);

// Only the three query results and native button events are needed by the painter.
function fixture() {
  const root = new EventTarget();
  const makeButton = () => Object.assign(new EventTarget(), {
    disabled: true,
    setAttribute(name, value) { this[name] = value; },
  });
  const buttons = Array.from({ length: 3 }, makeButton);
  const captions = [{}, {}, {}];
  const layers = parts.map(tw => ({ dataset: { tw }, style: {
    setProperty(key, value) { this[key] = value; },
  } }));
  const attrs = new Set();
  Object.assign(root, {
    dataset: { motion: 'teahouse' },
    querySelector: selector => selector === ':scope > .class-stage' ? {} : null,
    querySelectorAll: selector => ({
      '[data-tw]': layers, '[data-tw-choice]': buttons, '[data-tw-caption]': captions,
    })[selector],
    toggleAttribute: (key, force) => force ? attrs.add(key) : attrs.delete(key),
    removeAttribute: key => attrs.delete(key),
  });
  return {
    root, attrs, buttons,
    styles: Object.fromEntries(layers.map(node => [node.dataset.tw, node.style])),
    choice() {
      const active = buttons.map(b => b['aria-pressed'] === 'true');
      assert.deepEqual(active, captions.map(c => !c.hidden));
      assert.equal(active.filter(Boolean).length, 1);
      return active.indexOf(true);
    },
    click(i) {
      root.dispatchEvent(new Event('click')); // capture in class-motion
      buttons[i].dispatchEvent(new Event('click'));
    },
  };
}

function lens(styles) {
  const m = /^scale\(([^)]+)\) translate\(([^,]+)px, ([^)]+)px\)$/.exec(styles.lens.transform);
  return { z: +m[1], x: -m[2], y: -m[3] };
}

test('the template exposes the measuring surface, every layer and three generated signs', () => {
  assert.match(template, /<div class="class-trip" data-motion="teahouse" data-travel="32000"[^>]*>\s*<figure class="class-stage">/);
  assert.equal(parts.length, new Set(parts).size);
  assert.ok(template.includes('data-tw={`light${i}`}'));
  assert.equal(template.match(/labels\.map\(/g).length, 2);
  assert.match(template, /<button type="button" data-tw-choice aria-label=\{label\}/);
  assert.match(template, /data-tw-caption hidden=\{i !== 1\}/);
  const defs = new Set([...template.matchAll(/id\('([a-z]+)'\)/gi)].map(m => m[1]));
  for (const [, key] of template.matchAll(/link\('([a-z]+)'\)/gi)) assert.ok(defs.has(key), key);
});

test('steam rises in two passes, then the walker, then three separate lights; tea retains focus', () => {
  const f = fixture();
  const scene = mountTeaWindow(f.root);
  const reveal = t => {
    scene.paint(t);
    return ['curl', 'plume', 'walker', ...lights].map(key => +f.styles[key].opacity);
  };
  assert.deepEqual(reveal(0), [0,0,0,0,0,0]);
  assert.equal(f.choice(), 0);
  assert.ok(reveal(.3)[0] > 0 && +f.styles.plume.opacity === 0);
  assert.deepEqual(reveal(.53), [1,1,0,0,0,0]);
  assert.equal(f.choice(), 1);
  assert.notEqual(f.styles.curl.transform, f.styles.plume.transform);
  assert.deepEqual(reveal(.65), [1,1,1,0,0,0]);
  const start = f.styles.walker.transform;
  for (let i = 0; i < 3; i++) {
    const levels = reveal(.70 + .045*i).slice(3);
    levels.forEach((level, j) => j === i ? assert.ok(level > 0 && level < 1) : assert.equal(level, +(j < i)));
  }
  assert.notEqual(f.styles.walker.transform, start);
  assert.equal(f.choice(), 2);
  assert.deepEqual(reveal(1), [1,1,1,1,1,1]);
  assert.equal(f.choice(), 1);
  assert.deepEqual(lens(f.styles), { x: 480, y: 366, z: 3.62 });
  scene.destroy();
});

test('no camera jumps, drift, or history-dependent attributes during scrubbing', () => {
  const f = fixture();
  const scene = mountTeaWindow(f.root);
  const pose = t => {
    scene.paint(t);
    return JSON.stringify([f.styles, f.choice()]);
  };
  const frames = [];
  let prev;
  for (let i = 0; i <= 1000; i++) {
    frames.push(pose(i / 1000));
    assert.doesNotMatch(frames[i], /NaN|Infinity|undefined/);
    const p = lens(f.styles);
    assert.ok(p.z >= 1 && p.z <= 3.63);
    if (prev) {
      assert.ok(Math.abs(p.x - prev.x) < 7);
      assert.ok(Math.abs(p.y - prev.y) < 1.6);
      assert.ok(Math.abs(p.z - prev.z) < .05);
    }
    prev = p;
  }
  for (let i = 1000; i >= 0; i -= 7) assert.equal(pose(i / 1000), frames[i]);
  for (const i of [701, 338, 913, 5, 701, 0, 1000]) assert.equal(pose(i / 1000), frames[i]);
  assert.equal(pose(-1), frames[0]);
  assert.equal(pose(2), frames[1000]);
  scene.destroy();
});

test('the sign stops frame the subject even in the narrow cut; explicit paints always win', () => {
  const f = fixture();
  const scene = mountTeaWindow(f.root);
  scene.paint(1);
  const boxes = [[36, 66, 222, 483], [361, 296, 596, 430], [820, 155, 1198, 508]];
  for (const i of [2, 0, 1, 0]) {
    f.click(i);
    assert.equal(f.choice(), i);
    assert.ok(f.attrs.has('data-tw-manual'));
    const { x, y, z } = lens(f.styles);
    const crop = +/scale\(([^)]+)\)/.exec(f.styles.fit['--tw-crop'])[1];
    const [left, top, right, bottom] = boxes[i];
    assert.ok(Math.max(x - left, right - x) * z * crop < 600);
    assert.ok(Math.max(y - top, bottom - y) * z < 300);
  }
  scene.paint(1);
  assert.equal(f.choice(), 1);
  assert.ok(!f.attrs.has('data-tw-manual'));
  scene.destroy();
  f.click(2);
  assert.equal(f.choice(), 1);
  assert.ok(f.buttons.every(b => b.disabled));
});

test('public driver keeps stationary choices, yields to scroll and recording, and enables stills', () => {
  const f = fixture();
  const win = { scrollY: 100 };
  const flags = new Set();
  f.root.ownerDocument = { defaultView: win, documentElement: { classList: { contains: name => flags.has(name) } } };
  const media = Object.assign(new EventTarget(), { matches: true });
  const listeners = new Set();
  function follow(root, stage, callback) {
    listeners.add(callback);
    return () => listeners.delete(callback);
  }
  function emit(progress) {
    for (const callback of listeners) callback({ progress, travel: 32000 });
  }
  let mounts = 0;
  const scenes = new Map([['teahouse', root => {
    mounts++;
    return mountTeaWindow(root);
  }]]);
  const attach = () => mountClassMotion([f.root], scenes, follow, media);
  const detach = attach();
  assert.equal(listeners.size, 1);
  const [first] = listeners;
  emit(.52);
  f.click(2);
  emit(.52);
  assert.equal(f.choice(), 2);
  win.scrollY++;
  emit(.521);
  assert.equal(f.choice(), 1);
  assert.equal(mounts, 1);
  f.click(0);
  flags.add('recording');
  emit(.521);
  assert.equal(f.choice(), 1);
  assert.equal(mounts, 2); // Recording remounts the edited scene, not follow.
  assert.deepEqual([...listeners], [first]);
  flags.clear();

  media.matches = false;
  media.dispatchEvent(new Event('change'));
  assert.equal(listeners.size, 0);
  assert.equal(lens(f.styles).z, 3.62);
  assert.ok(f.buttons.every(b => !b.disabled));
  f.click(0);
  assert.equal(f.choice(), 0);
  emit(.8);
  assert.equal(f.choice(), 0);

  media.matches = true;
  media.dispatchEvent(new Event('change'));
  assert.equal(listeners.size, 1);
  assert.ok(!listeners.has(first));
  emit(.8);
  assert.equal(f.choice(), 2);
  detach();
  assert.equal(listeners.size, 0);
  assert.ok(f.buttons.every(b => b.disabled));

  // A fresh non-moving mount on the same DOM must work without a follow tick.
  media.matches = false;
  const detachStill = attach();
  assert.equal(listeners.size, 0);
  assert.equal(lens(f.styles).z, 3.62);
  assert.ok(f.buttons.every(b => !b.disabled));
  f.click(2);
  assert.equal(f.choice(), 2);
  detachStill();
  assert.ok(f.buttons.every(b => b.disabled));
});

// Direct lifecycle probe: unlike the host fixture above, this records each
// native listener and dispatches a click with the same currentTarget contract.
function directLifecycleFixture() {
  const attrs = new Set();
  const layers = parts.map(tw => ({ dataset: { tw }, style: {
    setProperty(key, value) { this[key] = value; },
  } }));
  const makeButton = () => {
    const callbacks = new Set();
    const button = {
      disabled: true,
      setAttribute(name, value) { this[name] = value; },
      addEventListener(type, callback) { if (type === 'click') callbacks.add(callback); },
      removeEventListener(type, callback) { if (type === 'click') callbacks.delete(callback); },
      listenerCount() { return callbacks.size; },
      click() {
        for (const callback of [...callbacks]) callback({ currentTarget: button });
      },
    };
    return button;
  };
  const buttons = Array.from({ length: 3 }, makeButton);
  const captions = [{}, {}, {}];
  const root = {
    querySelectorAll(selector) { return ({
      '[data-tw]': layers,
      '[data-tw-choice]': buttons,
      '[data-tw-caption]': captions,
    }[selector]); },
    toggleAttribute(key, force) { if (force) attrs.add(key); else attrs.delete(key); },
    removeAttribute(key) { attrs.delete(key); },
  };
  return {
    root, attrs, buttons, captions,
    styles: Object.fromEntries(layers.map(node => [node.dataset.tw, node.style])),
    listenerCounts: () => buttons.map(button => button.listenerCount()),
    click(i) { buttons[i].click(); },
    choice() {
      const active = buttons.map(button => button['aria-pressed'] === 'true');
      assert.deepEqual(active, captions.map(caption => !caption.hidden));
      assert.equal(active.filter(Boolean).length, 1);
      return active.indexOf(true);
    },
  };
}

function directState(f) {
  return {
    manual: f.attrs.has('data-tw-manual'),
    lens: f.styles.lens.transform,
    crop: f.styles.fit['--tw-crop'],
    pressed: f.buttons.map(button => button['aria-pressed']),
    hidden: f.captions.map(caption => caption.hidden),
  };
}

test('direct mount ownership removes local listeners during selection and permits a clean remount', () => {
  const f = directLifecycleFixture();
  const first = mountTeaWindow(f.root);
  assert.deepEqual(f.listenerCounts(), [1, 1, 1]);
  first.paint(.52);
  f.click(0);
  assert.equal(f.choice(), 0);
  assert.equal(f.attrs.has('data-tw-manual'), true);
  const selected = directState(f);

  first.destroy();
  assert.deepEqual(f.listenerCounts(), [0, 0, 0]);
  assert.ok(f.buttons.every(button => button.disabled));
  f.click(2);
  assert.deepEqual(directState(f), { ...selected, manual: false });

  const second = mountTeaWindow(f.root);
  assert.deepEqual(f.listenerCounts(), [1, 1, 1]);
  assert.ok(f.buttons.every(button => !button.disabled));
  second.paint(1);
  assert.equal(f.choice(), 1);
  assert.equal(f.attrs.has('data-tw-manual'), false);
  second.destroy();
  assert.deepEqual(f.listenerCounts(), [0, 0, 0]);
});

test('direct seeks restore both endpoints and a post-end seek manual click owns the next pose', () => {
  const f = directLifecycleFixture();
  const scene = mountTeaWindow(f.root);

  scene.paint(0);
  const start = directState(f);
  assert.equal(f.choice(), 0);
  scene.paint(1);
  const end = directState(f);
  assert.equal(f.choice(), 1);
  assert.equal(end.manual, false);
  scene.paint(0);
  assert.deepEqual(directState(f), start);
  scene.paint(1);
  assert.deepEqual(directState(f), end);

  // This is the recorded seek-to-end -> reader-click path, not a host callback.
  f.click(2);
  assert.equal(f.choice(), 2);
  assert.equal(f.attrs.has('data-tw-manual'), true);
  assert.notEqual(f.styles.lens.transform, end.lens);
  const manual = directState(f);

  scene.paint(1);
  assert.deepEqual(directState(f), end);
  f.click(0);
  assert.equal(f.choice(), 0);
  assert.equal(f.attrs.has('data-tw-manual'), true);
  assert.notDeepEqual(directState(f), manual);
  scene.destroy();
});
