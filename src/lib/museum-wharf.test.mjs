import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountMuseumWharf, wharfLamps, wharfNamespace, wharfPapers, wharfWindows } from './museum-wharf.mjs';

// Only the API needed for an attribute paint. Import and mount without a
// browser, layout engine, timers or scroll events.
class Element {
  attributes = {};
  clicks = new Set();
  disabled = true;
  writes = 0;
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    this.writes++;
  }
  addEventListener(type, handler) {
    assert.equal(type, 'click');
    this.clicks.add(handler);
  }
  removeEventListener(type, handler) {
    assert.equal(type, 'click');
    assert.ok(this.clicks.delete(handler));
  }
  click() {
    if (!this.disabled) this.clicks.forEach(handler => handler());
  }
}

function plate(...classes) {
  const html = new Set(classes);
  const make = n => Array.from({ length: n }, () => new Element());
  const groups = {
    moment: make(3), note: make(3), window: make(wharfWindows.length),
    lamp: make(wharfLamps.length), pennant: make(wharfPapers.length), glow: make(2),
  };
  const bySelector = new Map(Object.entries(groups).map(([key, items]) => [`[data-wharf-${key}]`, items]));
  const nodes = Object.values(groups).flat();
  const root = {
    ownerDocument: { documentElement: { classList: { contains: name => html.has(name) } } },
    querySelectorAll(selector) {
      assert.ok(bySelector.has(selector), selector);
      return bySelector.get(selector);
    },
  };
  return {
    html, ...groups,
    snapshot: () => JSON.stringify(nodes.map(node => node.attributes)),
    writes: () => nodes.reduce((sum, node) => sum + node.writes, 0),
    mount: () => mountMuseumWharf(root),
    checkMoment(index) {
      groups.moment.forEach(({ attributes }, i) => assert.equal(attributes['aria-pressed'], String(i === index)));
      groups.note.forEach(({ attributes }, i) => assert.equal(attributes['aria-hidden'], String(i !== index)));
    },
  };
}

const lit = nodes => nodes.filter(node => Number(node.attributes.opacity) > 0);

test('night, successive arches, 111 individual lights, then only the central eight', () => {
  const p = plate();
  const { paint } = p.mount();
  p.checkMoment(0);
  assert.equal(lit(p.window).length, 0);
  assert.equal(lit(p.lamp).length, 0);
  paint(0.18);
  const opening = lit(p.window).length;
  assert.ok(opening > 0 && opening < p.window.length);
  assert.equal(lit(p.lamp).length, 0);
  paint(0.39);
  p.checkMoment(1);
  assert.ok(lit(p.lamp).length > 0 && lit(p.lamp).length < 111);
  assert.ok(p.window.every(node => Number(node.attributes.opacity) === 1));
  paint(0.55);
  const lower = p.lamp.map(node => parseFloat(node.attributes.y));
  paint(0.6);
  assert.equal(new Set(wharfLamps.map(lamp => lamp.x)).size, 111);
  assert.equal(lit(p.lamp).length, 111);
  p.lamp.forEach(({ attributes }, i) => {
    const y = parseFloat(attributes.y);
    assert.ok(y > 0 && y < lower[i]);
    assert.equal(Number(attributes.opacity), 1);
  });
  paint(0.82);
  p.checkMoment(2);
  assert.ok(lit(p.lamp).length > 0 && lit(p.lamp).length < 111);
  paint(1);
  assert.equal(lit(p.lamp).length, 0);
  assert.equal(lit(p.glow).length, 0);
  const bright = wharfWindows.filter((_, i) => Number(p.window[i].attributes.opacity) === 1);
  assert.equal(lit(p.window).length, 8);
  assert.equal(bright.length, 8);
  assert.ok(bright.every(win => win.keep && Math.abs(win.x) <= 117));
});

test('identical attributes on reverse, jumps and re-entry; duplicate paints do not write', () => {
  const p = plate();
  const { paint } = p.mount();
  const start = p.snapshot();
  paint(0.02);
  assert.equal(p.snapshot(), start);
  paint(1);
  const end = p.snapshot();
  paint(0.96);
  assert.equal(p.snapshot(), end);
  const frames = new Map();
  for (const t of [0, 0.11, 0.36, 0.47, 0.64, 0.765, 0.87, 0.97, 1]) {
    paint(t);
    frames.set(t, p.snapshot());
    const writes = p.writes();
    paint(t);
    assert.equal(p.writes(), writes);
  }
  for (const t of [...frames.keys()].reverse().concat([1, 0.47, 0.97, 0, 0.64])) {
    paint(t);
    assert.equal(p.snapshot(), frames.get(t));
  }
  paint(3);
  assert.equal(p.snapshot(), frames.get(1));
  paint(-1);
  assert.equal(p.snapshot(), frames.get(0));
});

test('a manual pose survives host refresh, not actual forward or backward travel', () => {
  const p = plate();
  const { paint } = p.mount();
  p.moment[1].click();
  paint(0);
  p.checkMoment(1);
  assert.equal(lit(p.lamp).length, 111);
  paint(0.2);
  p.checkMoment(0);
  p.moment[2].click();
  const manual = p.snapshot();
  paint(0.2);
  paint(0.2 + Number.EPSILON);
  paint(NaN);
  assert.equal(p.snapshot(), manual);
  p.checkMoment(2);
  paint(0.201);
  p.checkMoment(0);
  paint(1);
  p.moment[0].click();
  paint(1.01);
  p.checkMoment(0);
  paint(0.999);
  p.checkMoment(2);
  paint(1);
  assert.equal(p.snapshot(), manual);
});

test('the Astro source leaves CSS delivery and client mounting to the host', () => {
  const source = readFileSync(new URL('../components/MuseumWharf.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /<script\b|<link\b[^>]*stylesheet|\bmountMuseumWharf\s*\(/i);
  assert.doesNotMatch(source, /\b(?:import|from)\s*['"][^'"]*\.css\b/);
  assert.doesNotMatch(source, /\bMath\.random\(|\brandomUUID\(/);
});

test('fragment prefixes are stable across render order and safe for SVG references', () => {
  const instances = [undefined, 'main', 2, 'a b', 'a_20_b', '水边 #2)'];
  const first = instances.map(instance => wharfNamespace(instance));
  const second = [...instances].reverse().map(instance => wharfNamespace(instance)).reverse();
  assert.deepEqual(second, first);
  assert.equal(wharfNamespace(), first[0]);
  assert.equal(new Set(first).size, instances.length);
  for (const prefix of first) assert.match(prefix, /^[A-Za-z][A-Za-z0-9_-]*$/);
});

test('moving permits previews; directing retakes the very same t without remounting', () => {
  const p = plate('moving');
  const { paint } = p.mount();
  paint(0.6);
  const peak = p.snapshot();
  p.moment[2].click();
  paint(0.6);
  p.checkMoment(2);
  assert.equal(lit(p.lamp).length, 0);
  p.html.add('directing');
  paint(0.6);
  assert.equal(p.snapshot(), peak);
  p.moment[0].click();
  assert.equal(p.snapshot(), peak);
  assert.equal(lit(p.lamp).length, 111);
  p.html.delete('directing');
  p.moment[0].click();
  paint(0.6);
  p.checkMoment(0);
  paint(0.59);
  p.checkMoment(1);
  paint(0.6);
  assert.equal(p.snapshot(), peak);
});

test('recording jumps and reverse scrubs recover every lamp and window from a cold seek', () => {
  const p = plate('directing');
  const { paint } = p.mount();
  const path = [0.6, 1, 0.82, 0.6, 0, 0.36 - Number.EPSILON, 0.36, 0.765, 0.765 - Number.EPSILON, 1, 0.6];
  for (const t of path) {
    const fresh = plate('directing');
    const shot = fresh.mount();
    shot.paint(t);
    paint(t);
    assert.equal(p.snapshot(), fresh.snapshot(), `seek to ${t}`);
    if (t === 0.6) {
      assert.equal(lit(p.lamp).length, 111);
      assert.equal(lit(p.window).length, 28);
    }
    if (t === 1) {
      assert.equal(lit(p.lamp).length, 0);
      assert.equal(lit(p.window).length, 8);
    }
    shot.destroy();
  }
});

test('320px artwork: two distinct rows and eight separate bright apertures', () => {
  assert.deepEqual(wharfPapers.map(p => p.day), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const kept = wharfWindows.filter(w => w.keep).sort((a, b) => a.x - b.x);
  assert.equal(kept.length, 8);
  // Compact layout fixtures, not browser measurements: short and tall art
  // after wrapping the caption. Check the widest cuts at both wind extremes.
  for (const h of [300, 380, 430]) {
    const width = Math.min(320 * 0.15, h * 0.115);
    const scale = Math.min(320 * 0.98, h * 0.9) / 680;
    for (const [row, count] of [[0, 5], [1, 4]]) {
      const papers = wharfPapers.filter(p => p.row === row);
      assert.equal(papers.length, count);
      let edge = 0;
      for (const { mx, mlean } of papers) {
        const angle = (Math.abs(mlean) + 2.2) * Math.PI / 180;
        const radius = width * (0.46 + 1.29 * Math.sin(angle));
        const center = 320 * mx / 100;
        assert.ok(center - radius > edge && center + radius < 320);
        edge = center + radius;
      }
    }
    let right = -Infinity;
    for (const { x, w } of kept) {
      assert.ok(w * scale >= 6);
      assert.ok((x - w / 2) * scale - right >= 3);
      right = (x + w / 2) * scale;
    }
  }
});

test('distinct plates, complete listener release and clean remount', () => {
  const a = plate();
  const b = plate();
  const first = a.mount();
  const second = b.mount();
  const night = b.snapshot();
  a.moment[1].click();
  assert.equal(b.snapshot(), night);
  const before = a.writes();
  first.destroy();
  first.destroy();
  assert.ok(a.moment.every(button => button.disabled && button.clicks.size === 0));
  first.paint(1);
  a.moment[0].click();
  assert.equal(a.writes(), before);
  const next = a.mount();
  assert.equal(a.snapshot(), night);
  first.paint(0.6);
  assert.equal(a.snapshot(), night);
  a.moment[2].click();
  a.checkMoment(2);
  assert.ok(a.moment.every(button => !button.disabled && button.clicks.size === 1));
  next.destroy();
  second.destroy();
});
