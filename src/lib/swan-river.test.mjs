import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountSwanRiver } from './swan-river.mjs';

// Exercise the actual layer bindings, including repeated metal/water passes.
// This is a source contract plus a DOM double, not an Astro compiler.
const template = readFileSync(new URL('../components/SwanRiver.astro', import.meta.url), 'utf8');
const bindings = [...template.matchAll(/<[^<>]*\bdata-sr="([a-z-]+)"[^<>]*>/g)];
const numbers = text => text.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi).map(Number);

function fixture() {
  let writes = 0;
  const layers = bindings.map(([, key]) => ({
    attrs: { 'data-sr': key },
    getAttribute(name) { return this.attrs[name]; },
    setAttribute(name, value) { this.attrs[name] = String(value); writes++; },
  }));
  const captions = Array.from({ length: 3 }, () => ({ hidden: true }));
  const seals = captions.map(() => ({
    disabled: true,
    clicks: new Set(),
    addEventListener(type, fn) { assert.equal(type, 'click'); this.clicks.add(fn); },
    removeEventListener(type, fn) { assert.equal(type, 'click'); this.clicks.delete(fn); },
    setAttribute(name, value) { assert.equal(name, 'aria-pressed'); this.pressed = value; writes++; },
    click() { for (const fn of this.clicks) fn({ currentTarget: this }); },
  }));
  const root = {
    querySelectorAll(selector) {
      return { '[data-sr]': layers, '[data-sr-caption]': captions, '[data-sr-seal]': seals }[selector];
    },
  };
  const view = mountSwanRiver(root);
  function state() {
    return {
      passes: layers.map(layer => ({ ...layer.attrs })),
      hidden: captions.map(caption => caption.hidden),
      pressed: seals.map(seal => seal.pressed),
    };
  }
  function chapter(index) {
    assert.deepEqual(state().hidden, [0, 1, 2].map(i => i !== index));
    assert.deepEqual(state().pressed, [0, 1, 2].map(i => String(i === index)));
  }
  const layer = key => layers.find(n => n.attrs['data-sr'] === key).attrs;
  return { ...view, root, seals, state, chapter, layer, writes: () => writes };
}

test('the no-script opening and mounted first impression are registered', () => {
  const f = fixture();
  f.chapter(0);
  const opening = bindings.find(([, key]) => key === 'bird')[0].match(/transform="([^"]+)"/)[1];
  assert.deepEqual(numbers(f.layer('bird').transform), numbers(opening));
  for (const [i, pass] of f.state().passes.entries()) {
    if ('opacity' in pass) {
      const initial = bindings[i][0].match(/opacity="([^"]+)"/)?.[1] ?? '1';
      assert.equal(pass.opacity, initial, pass['data-sr']);
    }
  }
  assert.ok(f.seals.every(s => !s.disabled && s.clicks.size === 1));
  const count = f.writes();
  for (const t of [-2, 0, 0.001, 0.02, NaN, Infinity]) f.paint(t);
  assert.equal(f.writes(), count);
  f.paint(1);
  const finalCount = f.writes();
  for (const t of [2, 0.999, 0.97, 1]) f.paint(t);
  assert.equal(f.writes(), finalCount);
  f.destroy();
});

test('direct, reverse and out-of-order seeks reproduce every pass and caption', () => {
  const f = fixture();
  const stops = [0, 0.12, 0.33, 0.394, 0.5, 0.57, 0.67, 0.72, 0.87, 1];
  const frames = stops.map(t => {
    f.paint(t);
    return f.state();
  });
  for (const i of [8, 7, 6, 5, 4, 3, 2, 1, 0, 9, 4, 8, 2, 6, 0]) {
    f.paint(stops[i]);
    assert.deepEqual(f.state(), frames[i]);
  }
  f.paint(0.5);
  f.chapter(1);
  for (const key of ['silver', 'lace', 'wild']) {
    const alpha = Number(f.layer(key).opacity);
    assert.ok(0 < alpha && alpha < 1, key);
  }
  f.paint(1);
  f.chapter(2);
  for (const pass of f.state().passes) {
    if ('opacity' in pass) assert.equal(pass.opacity, pass['data-sr'] === 'wild' ? '0' : '1');
  }
  f.destroy();
});

test('the carriage approaches continuously and keeps the outline within the three print windows', () => {
  // Analytic viewBox projection from .sr-print, not a text-layout measurement.
  const windows = [
    { w: 320, h: 568, cx: 0.5, cy: 0.55, zoom: 1.78 },
    { w: 390, h: 844, cx: 0.5, cy: 0.55, zoom: 1.78 },
    { w: 1280, h: 720, cx: 0.62, cy: 0.51, zoom: 1 },
  ];
  const f = fixture();
  let lastX = 0;
  let lastScale = 0;
  for (let i = 0; i <= 100; ++i) {
    f.paint(i / 100);
    const [x, y, scale, dx, dy] = numbers(f.layer('bird').transform);
    assert.ok(x >= lastX && scale >= lastScale);
    if (i) assert.ok(x - lastX < 3 && scale - lastScale < 0.005);
    lastX = x;
    lastScale = scale;
    for (const { w, h, cx, cy, zoom } of windows) {
      const unit = w * zoom / 1600;
      const left = w * cx + (x + dx * scale - 800) * unit;
      const top = h * cy + (y + dy * scale - 500) * unit;
      assert.ok(left > (zoom === 1 ? w * 0.35 : 12));
      assert.ok(left + 681 * scale * unit < w - 12);
      assert.ok(top > (zoom === 1 ? 20 : h * 0.35));
      assert.ok(top + 418 * scale * unit < h * 0.8);
    }
  }
  assert.equal(lastX, 804);
  assert.ok(lastScale > 1.14);
  f.destroy();
});

test('a seal seeks the original frame, survives host refresh, and yields on actual travel either way', () => {
  const f = fixture();
  const reference = fixture();
  for (const [anchor, seal, next] of [[0, 2, 0.01], [0.73, 0, 0.74], [1, 1, 0.99], [0.22, 2, 0.21]]) {
    f.paint(anchor);
    f.seals[(seal + 1) % 3].click();
    f.seals[seal].click();
    f.chapter(seal);
    reference.paint([0, 0.5, 1][seal]);
    const pinned = f.state();
    assert.deepEqual(pinned, reference.state());
    const count = f.writes();
    f.paint(anchor);
    f.paint(anchor + Number.EPSILON);
    assert.equal(f.writes(), count);
    f.paint(next);
    reference.paint(next);
    assert.deepEqual(f.state(), reference.state());
  }
  f.destroy();
  reference.destroy();
});

test('detaching twice releases all clicks and stale calls cannot repaint a new mount', () => {
  const f = fixture();
  const [oldClick] = f.seals[0].clicks;
  f.paint(0.84);
  f.destroy();
  f.destroy();
  assert.ok(f.seals.every(s => s.disabled && s.clicks.size === 0));
  const replacement = mountSwanRiver(f.root);
  replacement.paint(0.48);
  f.chapter(1);
  const count = f.writes();
  f.paint(1);
  oldClick({ currentTarget: f.seals[0] });
  assert.equal(f.writes(), count);
  f.seals[2].click();
  f.chapter(2);
  replacement.destroy();
});
