import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountMarginFolio } from './margin-folio.mjs';
import { mountClassMotion } from './class-motion.mjs';

test('the stage, printed faces, leaves and local SVG references agree with the mount', () => {
  const source = readFileSync(new URL('../components/MarginFolio.astro', import.meta.url), 'utf8');
  assert.match(source, /<div class="class-trip" data-motion="glosses" data-travel="42500">\s*<figure class="class-stage">/);
  assert.match(source, /<\/figure>\s*<\/div>\s*$/);
  assert.doesNotMatch(source, /<script|<style|\bimport\b/);
  assert.match(source, /<button type="button"[^>]*data-mf-tab=\{i\}[^>]*aria-pressed=\{i === 3/);
  for (const name of ['word', 'margin']) {
    assert.ok(source.includes(`data-mf-${name}={i} hidden={i !== 3}`));
  }
  assert.match(source, /\[0, 1, 2\]\.map[^<]*<svg [^>]*data-mf-sheet/);
  for (const name of ['shadow', 'paper', 'light', 'rule', 'mouth']) {
    assert.ok(source.includes(`data-mf-${name}=`));
  }
  const ids = [...source.matchAll(/id=\{id\('([^']+)'\)\}/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, ref] of source.matchAll(/(?:link|fill)\('([^']+)'\)/g)) {
    assert.ok(ids.includes(ref), ref);
  }
});

function element() {
  return Object.assign(new EventTarget(), {
    attrs: {}, style: { setProperty(key, value) { this[key] = String(value); } },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    toggleAttribute(name, on) { if (on) this.attrs[name] = ''; else delete this.attrs[name]; },
  });
}

function fixture(reduced = false) {
  const root = element(), stage = element(), leaf = element();
  const tabs = Array.from({ length: 4 }, element);
  const words = tabs.map(element), margins = tabs.map(element);
  const sheets = Array.from({ length: 3 }, () => {
    const svg = element();
    svg.parts = { g: element() };
    for (const name of ['shadow', 'paper', 'light', 'rule', 'mouth']) svg.parts[`[data-mf-${name}]`] = element();
    svg.querySelector = selector => svg.parts[selector];
    return svg;
  });
  const frames = new Map();
  let serial = 0;
  const view = {
    scrollY: 10,
    matchMedia: () => ({ matches: reduced }),
    requestAnimationFrame(fn) { frames.set(++serial, fn); return serial; },
    cancelAnimationFrame(id) { frames.delete(id); },
  };
  root.ownerDocument = { defaultView: view, documentElement: { classList: { contains: () => false } } };
  root.dataset = { motion: 'glosses' };
  root.querySelector = s => ({ '.mf-bookmark': leaf, ':scope > .class-stage': stage })[s];
  root.querySelectorAll = s => ({
    '[data-mf-tab]': tabs, '[data-mf-word]': words,
    '[data-mf-margin]': margins, '[data-mf-sheet]': sheets,
  })[s];
  return {
    root, words, margins, tabs, sheets, frames, view,
    snapshot: () => JSON.stringify({ tabs, words, margins, sheets, leaf }),
    click(i) {
      root.dispatchEvent(new Event('click'));
      tabs[i].dispatchEvent(new Event('click'));
    },
    tick(now) {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach(fn => fn(now));
    },
    still(i) {
      assert.deepEqual(tabs.filter(t => t.attrs['aria-pressed'] === 'true'), [tabs[i]]);
      for (const nodes of [words, margins]) {
        assert.deepEqual(nodes.map(n => !n.hidden), tabs.map((_, k) => k === i));
        assert.equal(nodes[i].style.opacity, '1');
        assert.equal(nodes[i].style.transform, '');
      }
      assert.equal(margins[i].style['--mf-read'], '1');
      assert.equal(margins[i].style['--mf-bloom'], '1');
      assert.ok(sheets.every(s => !('data-lifted' in s.attrs)));
      assert.equal(frames.size, 0);
    },
  };
}

test('flat leaves match the printed contour and rules; the fish tails ride the turning edge', () => {
  const source = readFileSync(new URL('../components/MarginFolio.astro', import.meta.url), 'utf8');
  const patterns = new Map([...source.matchAll(/<path id=\{id\('([^']+)'\)\} d="([^"]+)"/g)]
    .map(([, name, d]) => [name, d]));
  const f = fixture();
  const scene = mountMarginFolio(f.root);
  for (const { parts } of f.sheets) {
    assert.equal(parts['[data-mf-paper]'].attrs.d.replaceAll('.00', ''), patterns.get('paper'));
    assert.equal(parts['[data-mf-rule]'].attrs.d.replaceAll('.00', ''), patterns.get('rules'));
  }
  const edge = i => f.sheets[i].parts['[data-mf-mouth]'].attrs.transform
    .match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g).map(Number);
  assert.equal(edge(0)[0], 949);
  scene.paint(.19);
  const [x, , scale, , shear, stretch] = edge(0);
  assert.ok(x > 500 && x < 949 && scale > 0 && scale < 1);
  assert.ok(shear > 0 && stretch > 1);
  scene.paint(.23);
  const back = edge(2);
  assert.ok(Math.abs(back[0] - x) < 1e-6);
  assert.ok(Math.abs(back[4] + shear) < 1e-6);
});

test('four ink reveals grow from a point and settle into distinct reading holds', () => {
  const f = fixture();
  const scene = mountMarginFolio(f.root);
  f.still(3);
  for (let i = 0; i < 4; i++) {
    const style = f.margins[i].style;
    scene.paint(i / 4);
    assert.equal(style['--mf-bloom'], '0');
    assert.equal(style['--mf-read'], '0');
    assert.equal(style['--mf-lift'], '0');
    scene.paint((i + .15) / 4);
    assert.ok(+style['--mf-bead'] > 1);
    assert.ok(+style['--mf-read'] > 0 && +style['--mf-read'] < 1);
    scene.paint((i + .35) / 4);
    f.still(i);
    const hold = f.snapshot();
    scene.paint((i + .67) / 4);
    assert.equal(f.snapshot(), hold);
  }
  scene.paint(1);
  f.still(3);
});

test('fold geometry fans across the spine; arbitrary and reverse seeks have identical output', () => {
  const f = fixture();
  const { paint } = mountMarginFolio(f.root);
  const poses = new Map();
  for (let n = 0; n <= 200; n++) {
    paint(n / 200);
    assert.equal(f.tabs.filter(t => t.attrs['aria-pressed'] === 'true').length, 1);
    for (const face of [...f.words, ...f.margins]) {
      assert.doesNotMatch(face.style.transform, /scaleX\(-|NaN|Infinity/);
    }
    const pose = f.snapshot();
    assert.doesNotMatch(pose, /NaN|Infinity/);
    if (n % 7 === 0 || n === 42) poses.set(n, pose);
  }
  for (const [n, pose] of [...poses].reverse()) {
    paint(n / 200);
    assert.equal(f.snapshot(), pose);
  }
  paint(.21);
  assert.equal(f.snapshot(), poses.get(42));
  assert.ok(f.sheets.every(s => 'data-lifted' in s.attrs));
  const paths = f.sheets.map(s => s.parts['[data-mf-paper]'].attrs.d);
  assert.equal(new Set(paths).size, 3);
  assert.match(f.sheets[0].parts.g.attrs.transform, /scale\(-1 1\)/);
  assert.equal(f.sheets[2].parts.g.attrs.transform, '');
  assert.equal(f.frames.size, 0);
});

test('manual turns lift before erasing the old note in both directions', () => {
  for (const [from, to] of [[3, 2], [0, 1]]) {
    const f = fixture();
    const scene = mountMarginFolio(f.root);
    scene.paint((from + .5) / 4);
    f.click(to);
    assert.equal(f.tabs[to].attrs['aria-pressed'], 'true');
    f.tick(0);
    f.tick(48);
    assert.ok(f.sheets.every(s => 'data-lifted' in s.attrs && +s.style.opacity > .5));
    assert.equal(f.margins[from].style['--mf-read'], '1');
    assert.equal(f.margins[from].style.opacity, '1');
    f.tick(180);
    assert.ok(f.sheets.some(s => 'data-lifted' in s.attrs));
    assert.equal(f.margins[to].style['--mf-read'], '0');
    f.tick(600);
    const read = +f.margins[to].style['--mf-read'];
    assert.ok(read > 0 && read < 1);
    f.tick(800);
    f.still(to);
  }
});

test('successive choices keep the exact fold and can turn it back to the original spread', () => {
  const f = fixture();
  mountMarginFolio(f.root);
  const fold = () => JSON.stringify([f.sheets, f.words, f.margins]);
  f.click(2);
  f.tick(0);
  f.tick(180);
  const first = fold();
  f.click(0);
  assert.equal(f.frames.size, 1);
  f.tick(200);
  assert.equal(fold(), first);
  f.tick(270);
  const second = fold();
  assert.notEqual(second, first);
  assert.equal(f.sheets[1].parts.g.attrs.transform, '');
  f.click(3);
  f.tick(300);
  assert.equal(fold(), second);
  assert.equal(f.frames.size, 1);
  f.tick(410);
  assert.match(f.sheets[1].parts.g.attrs.transform, /scale\(-1 1\)/);
  f.tick(900);
  f.still(3);
});

test('paint and destroy cancel a real fold, including after a partial ink reveal', () => {
  const f = fixture();
  const scene = mountMarginFolio(f.root);
  scene.paint(.5375);
  const partial = f.snapshot();
  f.click(0);
  f.tick(0);
  f.tick(120);
  assert.ok(f.sheets.every(s => 'data-lifted' in s.attrs));
  scene.paint(.5375);
  assert.equal(f.frames.size, 0);
  f.tick(1000);
  assert.equal(f.snapshot(), partial);
  f.click(3);
  f.tick(1100);
  f.tick(1280);
  assert.ok(f.sheets.every(s => 'data-lifted' in s.attrs));
  scene.destroy();
  f.tick(2000);
  f.click(0);
  f.still(3);
});

test('a batched old frame cannot reclaim a new choice or restart after destroy', () => {
  const f = fixture();
  const scene = mountMarginFolio(f.root);
  // tick has already copied both callbacks when the first one changes tabs.
  f.view.requestAnimationFrame(() => f.click(1));
  f.click(2);
  f.tick(0);
  assert.equal(f.tabs[1].attrs['aria-pressed'], 'true');
  assert.equal(f.frames.size, 1);
  f.tick(20);
  f.tick(160);
  const [late] = f.frames.values();
  scene.destroy();
  late(240);
  f.still(3);
});

function driveFixture(f) {
  let notify;
  const follow = (_, __, callback) => { notify = callback; return () => {}; };
  const detach = mountClassMotion([f.root], new Map([['glosses', mountMarginFolio]]), follow, { matches: true });
  return { detach, measure: (progress = .125) => notify({ progress, travel: 42500 }) };
}

test('scroll mid-fold invalidates the old callback on both paint and remount', () => {
  for (const progress of [1, .125]) {
    const f = fixture();
    const { measure, detach } = driveFixture(f);
    measure();
    f.click(2);
    f.tick(0);
    f.tick(120);
    const [late] = f.frames.values();
    const folded = f.snapshot();
    measure();
    assert.equal(f.snapshot(), folded);
    f.view.scrollY++;
    measure(progress);
    late(180);
    f.still(progress === 1 ? 3 : 0);
    detach();
  }
});

test('controlled holds preempt manual time even before another follow measurement', () => {
  for (const mode of ['directing', 'recording']) {
    const f = fixture();
    const { measure, detach } = driveFixture(f);
    measure(.21);
    const recorded = f.snapshot();
    f.click(3);
    f.tick(0);
    f.tick(100);
    assert.notEqual(f.snapshot(), recorded);
    f.root.ownerDocument.documentElement.classList.contains = flag => flag === mode;
    f.tick(180);
    assert.equal(f.snapshot(), recorded);
    assert.equal(f.frames.size, 0);
    f.click(1);
    assert.equal(f.snapshot(), recorded);
    assert.equal(f.frames.size, 0);
    measure(.375);
    f.still(1);
    detach();
  }
});

test('class driver retains a stationary choice but resets even a same-progress scroll', () => {
  const f = fixture(true);
  const { measure, detach } = driveFixture(f);
  measure();
  f.still(0);
  f.click(2);
  measure();
  f.still(2);
  f.view.scrollY++;
  measure();
  f.still(0);
  f.click(1);
  f.still(1);
  f.root.ownerDocument.documentElement.classList.contains = flag => flag === 'recording';
  measure();
  f.still(0);
  detach();
  f.click(1);
  f.still(3);
});
