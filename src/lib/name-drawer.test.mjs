import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountClassMotion } from './class-motion.mjs';
import { mountNameDrawer } from './name-drawer.mjs';

// Minimal tree with the same group exclusivity and capture order as the radios.
function node(children = {}) {
  const properties = new Map();
  const attributes = new Map();
  return Object.assign(new EventTarget(), {
    querySelector: selector => children[selector][0],
    querySelectorAll: selector => children[selector],
    setAttribute: (key, value) => attributes.set(key, value),
    removeAttribute: key => attributes.delete(key),
    getAttribute: key => attributes.get(key),
    style: {
      setProperty: (key, value) => properties.set(key, value),
      removeProperty: key => properties.delete(key),
      read: key => properties.get(`--nd-${key}`),
    },
  });
}

function fixture() {
  let checked = 2;
  const choices = [0, 1, 2].map(i => {
    const radio = Object.assign(node(), { value: String(i), parentElement: node() });
    return Object.defineProperty(radio, 'checked', {
      get: () => checked === i,
      set(on) { if (on) checked = i; },
    });
  });
  const rows = [0, 1].map(() => [node(), node(), node()]);
  const beds = rows.map(row => node({ '[data-nd-panel]': row }));
  const cabinet = node({ '[data-nd-bed]': beds, '[data-nd-choice]': choices });
  const root = node({ '[data-nd-cabinet]': [cabinet], ':scope > .class-stage': [node()] });
  root.dataset = { motion: 'calling' };
  const view = { scrollY: 100 };
  const flags = new Set();
  root.ownerDocument = { defaultView: view, documentElement: { classList: { contains: f => flags.has(f) } } };

  function select(i, type = 'click') {
    choices[i].checked = true;
    root.dispatchEvent(new Event(type));
    choices[i].dispatchEvent(new Event(type));
  }
  function frame() {
    return {
      checked,
      light: Number(cabinet.style.read('light')),
      pulls: choices.map(radio => Number(radio.parentElement.style.read('pull'))),
      rise: beds.map(bed => Number(bed.style.read('rise'))),
      send: beds.map(bed => Number(bed.style.read('send'))),
      hidden: rows.map(row => row.map(panel => panel.getAttribute('aria-hidden'))),
    };
  }
  return { root, view, flags, select, frame };
}

test('each bed stamps its own first field once, outside the three host text panels', () => {
  // Check the actual Astro bindings, not a second copy of the mapping in the fixture.
  const source = readFileSync(new URL('../components/NameDrawer.astro', import.meta.url), 'utf8');
  const row = source.slice(source.indexOf('{rows.map('), source.indexOf('class="nd-bank"'));
  const [lip, ...panels] = row.split('data-nd-panel');
  assert.match(lip, /^\{rows\.map\(\(\[code,\s*single,\s*pair\]\)\s*=>\s*\(\s*<div[^>]*data-nd-bed\b/);
  assert.equal(row.match(/\bdata-nd-seal\b/g)?.length, 1);
  assert.match(lip, /<span[^>]*data-nd-seal\b[^>]*>\s*\{code\}\s*<\/span>/);
  const fields = panels.map(panel => [...panel.matchAll(/>\s*\{(\w+)\}\s*</g)].map(m => m[1]));
  assert.deepEqual(fields, [['code'], ['single'], ['pair']]);
});

test('both plates and the exposed text agree at each dwell, including the still', () => {
  const { root, frame } = fixture();
  const scene = mountNameDrawer(root);
  for (const [t, layer] of [[0, 0], [.2, 0], [.5, 1], [.8, 2], [1, 2], [.5, 1], [0, 0]]) {
    scene.paint(t);
    const f = frame();
    assert.equal(f.checked, layer);
    assert.deepEqual(f.pulls, [0, 1, 2].map(i => Number(i === layer)));
    assert.deepEqual(f.rise, Array(2).fill(Number(layer >= 1)));
    assert.deepEqual(f.send, Array(2).fill(Number(layer === 2)));
    for (const row of f.hidden) assert.deepEqual(row, [0, 1, 2].map(i => String(i !== layer)));
  }
  scene.destroy();
});

test('cams move continuously in order; forward, reverse and arbitrary seeks agree', () => {
  const { root, select, frame } = fixture();
  const scene = mountNameDrawer(root);
  const seek = i => { scene.paint(i / 200); return frame(); };
  const frames = Array.from({ length: 201 }, (_, i) => seek(i));
  for (const [i, f] of frames.entries()) {
    assert.ok(f.pulls.every(v => v >= 0 && v <= 1));
    assert.ok(Math.abs(f.pulls.reduce((a, b) => a + b) - 1) < 1e-12);
    for (const cam of ['rise', 'send']) {
      assert.ok(f[cam][0] >= f[cam][1]);
      if (!i) continue;
      for (const row of [0, 1]) {
        const step = f[cam][row] - frames[i - 1][cam][row];
        assert.ok(step >= 0 && step < .055);
      }
    }
    // The seal uses only rise: no visible duplicate on the code detent,
    // and no dip through the second-to-third handoff (including its lead-in).
    if (f.checked === 0) assert.ok(f.rise.every(v => v <= .8));
    if (i / 200 >= .42 || f.send[0] > 0) assert.deepEqual(f.rise, [1, 1]);
  }
  assert.ok(Math.abs(frames[64].rise[0] - .5) < 1e-12);
  assert.ok(Math.abs(frames[136].send[1] - .5) < 1e-12);
  for (let i = 200; i >= 0; i--) assert.deepEqual(seek(i), frames[i]);
  for (const i of [69, 138, 6, 200, 110, 57, 67, 133]) {
    select(1);
    assert.deepEqual(seek(i), frames[i]);
  }
  scene.destroy();
});

test('radio input and repeated click seat the drawer; destroy hands back the native still', () => {
  const { root, frame, select } = fixture();
  const scene = mountNameDrawer(root);
  scene.paint(.3);
  select(0);
  assert.deepEqual(frame().rise, [0, 0]);
  select(1, 'input');
  assert.deepEqual(frame().pulls, [0, 1, 0]);
  scene.paint(.3);
  assert.equal(frame().checked, 0);
  assert.ok(frame().rise[0] > 0);
  scene.destroy();
  select(2);
  select(1, 'input');
  scene.paint(0);
  assert.equal(frame().checked, 1);
  assert.ok(Number.isNaN(frame().light));
  assert.ok(frame().pulls.every(Number.isNaN));
  assert.ok(frame().hidden.flat().every(value => value === undefined));
});

test('real driver: layout holds a choice; scroll, recording and static media take it back', () => {
  const { root, view, flags, frame, select } = fixture();
  const media = Object.assign(new EventTarget(), { matches: true });
  let tick;
  const follow = (trip, stage, render) => {
    tick = progress => render({ progress, travel: 24000 });
    return () => { tick = undefined; };
  };
  const detach = mountClassMotion([root], new Map([['calling', mountNameDrawer]]), follow, media);
  tick(.32);
  const original = frame();
  select(2);
  tick(.321);
  assert.equal(frame().checked, 2);
  view.scrollY++;
  tick(.32);
  assert.deepEqual(frame(), original);
  select(0, 'input');
  view.scrollY++;
  tick(.5);
  assert.equal(frame().checked, 1);
  select(2);
  flags.add('recording');
  tick(.32);
  assert.deepEqual(frame(), original);
  flags.clear();
  media.matches = false;
  media.dispatchEvent(new Event('change'));
  assert.equal(tick, undefined);
  assert.equal(frame().checked, 2);
  select(0);
  assert.equal(frame().checked, 0);
  detach();
});

test('concurrent class-motion roots keep each person\'s stamp, panels, and radio choice isolated', () => {
  const left = fixture();
  const right = fixture();
  // Both scenes deliberately live under the same host in the real page. Their
  // roots still own separate capture listeners and CSS-variable stores.
  const sharedHost = new EventTarget();
  left.root.parentElement = sharedHost;
  right.root.parentElement = sharedHost;
  const media = Object.assign(new EventTarget(), { matches: true });
  const ticks = new Map();
  const follow = (root, stage, render) => {
    const tick = progress => render({ progress, travel: 24000 });
    ticks.set(root, tick);
    return () => ticks.delete(root);
  };
  const detach = mountClassMotion(
    [left.root, right.root],
    new Map([['calling', mountNameDrawer]]),
    follow,
    media,
  );

  ticks.get(left.root)(0);
  ticks.get(right.root)(1);
  const rightBefore = right.frame();
  left.select(1); // root capture records only left's reader choice
  assert.equal(left.frame().checked, 1);
  assert.deepEqual(right.frame(), rightBefore);
  right.select(0);
  assert.equal(right.frame().checked, 0);
  assert.equal(left.frame().checked, 1);
  assert.deepEqual(left.frame().hidden.map(row => row[0]), ['true', 'true']);

  detach();
});

test('choice teardown removes stale handlers before remount and direct second-reveal seeks', () => {
  const first = fixture();
  const oldScene = mountNameDrawer(first.root);
  oldScene.paint(0.12);
  const cabinet = first.root.querySelector('[data-nd-cabinet]');
  const readerChoice = cabinet.querySelectorAll('[data-nd-choice]')[1];
  readerChoice.checked = true;
  readerChoice.dispatchEvent(new Event('input'));
  assert.equal(first.frame().checked, 1);

  // Teardown happens immediately after the reader event, before another tick.
  oldScene.destroy();
  const afterDestroy = first.frame();
  readerChoice.dispatchEvent(new Event('input'));
  assert.equal(first.frame().light, afterDestroy.light);
  assert.ok(Number.isNaN(first.frame().light));
  assert.ok(first.frame().pulls.every(Number.isNaN));

  const remounted = mountNameDrawer(first.root);
  remounted.paint(0.72); // seek directly to the third layer, crossing layer two
  assert.equal(first.frame().checked, 2);
  assert.deepEqual(first.frame().hidden, [
    ['true', 'true', 'false'],
    ['true', 'true', 'false'],
  ]);
  remounted.paint(0.5); // arbitrary reverse seek must restore the second layer
  assert.equal(first.frame().checked, 1);
  assert.deepEqual(first.frame().hidden, [
    ['true', 'false', 'true'],
    ['true', 'false', 'true'],
  ]);
  remounted.destroy();
});

test('each row keeps its code label paired with its own accessible panel state', () => {
  const codes = ['NORTH', 'SOUTH'];
  const view = fixture();
  const cabinet = view.root.querySelector('[data-nd-cabinet]');
  const originalQueryAll = cabinet.querySelectorAll.bind(cabinet);
  const seals = codes.map(code => Object.assign(node(), { textContent: code }));
  cabinet.querySelectorAll = selector => selector === '[data-nd-seal]'
    ? seals
    : originalQueryAll(selector);
  const beds = cabinet.querySelectorAll('[data-nd-bed]');
  beds.forEach((bed, row) => {
    bed.querySelectorAll('[data-nd-panel]').forEach((panel, layer) => {
      panel.textContent = [codes[row], `single-${row}`, `pair-${row}`][layer];
    });
  });

  const scene = mountNameDrawer(view.root);
  scene.paint(0.72);
  beds.forEach((bed, row) => {
    const panels = bed.querySelectorAll('[data-nd-panel]');
    assert.deepEqual(panels.map(panel => panel.getAttribute('aria-hidden')), ['true', 'true', 'false']);
    assert.equal(panels[0].textContent, codes[row]);
    assert.equal(seals[row].textContent, codes[row]);
    assert.equal(seals[row].getAttribute('aria-hidden'), undefined);
  });

  scene.paint(0.5);
  beds.forEach((bed, row) => {
    const panels = bed.querySelectorAll('[data-nd-panel]');
    assert.deepEqual(panels.map(panel => panel.getAttribute('aria-hidden')), ['true', 'false', 'true']);
    assert.equal(seals[row].textContent, codes[row]);
    assert.equal(seals[row].getAttribute('aria-hidden'), undefined);
  });
  scene.destroy();
});
