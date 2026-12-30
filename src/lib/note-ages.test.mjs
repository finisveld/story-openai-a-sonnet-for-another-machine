import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountNoteAges, notePrefix, noteYears, opticalInk, paperAt } from './note-ages.mjs';

const template = readFileSync(new URL('../components/NoteAges.astro', import.meta.url), 'utf8');

test('stable server-only markup with distinct, fragment-safe instance prefixes', () => {
  assert.doesNotMatch(template, /<script\b|<style\b|import[^\n]*\.css|randomUUID|Math\.random|mountNoteAges/);
  assert.match(template, /const prefix = notePrefix\(instance\)/);
  const instances = [undefined, 'chapter-1', '甲 乙', '甲#乙', '_23_', '#', 0];
  const prefixes = instances.map(notePrefix);
  assert.equal(prefixes[0], 'note-ages-');
  assert.equal(new Set(prefixes).size, instances.length);
  assert.deepEqual([...instances].reverse().map(notePrefix).reverse(), prefixes);
  for (const prefix of prefixes) assert.match(prefix, /^note-ages-[\w-]*$/);
});

test('SVG woodcuts reference only earlier definitions, never the paper groups', () => {
  const defs = template.split('<defs>')[1].split('</defs>')[0];
  const names = [...defs.matchAll(/id=\{id\('([^']+)'\)\}/g)];
  const earlier = new Set();
  function checkLinks(chunk) {
    for (const [, target] of chunk.matchAll(/(?:ref|ink)\('([^']+)'\)/g)) {
      assert.ok(earlier.has(target), `forward, missing or cyclic: ${target}`);
    }
  }
  for (const [i, { 1: name, index }] of names.entries()) {
    assert.ok(!earlier.has(name), `duplicate ${name}`);
    checkLinks(defs.slice(index, names[i + 1]?.index));
    earlier.add(name);
  }
  const stack = template.split('</defs>')[1].split('</svg>')[0];
  assert.doesNotMatch(stack, /\bid=/);
  assert.match(stack, /papers\.slice\(\)\.reverse\(\)\.map/);
  checkLinks(stack);
  for (const n of noteYears) assert.ok(earlier.has(`num${n}`));
  for (const [, href] of template.matchAll(/<use\s+[^>]*?href=([^\s>]+)/g)) {
    assert.ok(/^\{ref\('[\w-]+'\)\}$/.test(href) || href === '{ref(`num${n}`)}', href);
  }
});

function plate(reduce = false) {
  let writes = 0;
  function node(initial = {}) {
    const attrs = Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, String(v)]));
    const clicks = new Set();
    return {
      attrs, clicks,
      getAttribute: key => attrs[key] ?? null,
      setAttribute(key, value) { writes++; attrs[key] = String(value); },
      removeAttribute(key) { writes++; delete attrs[key]; },
      addEventListener(type, fn) { assert.equal(type, 'click'); clicks.add(fn); },
      removeEventListener(type, fn) { assert.equal(type, 'click'); clicks.delete(fn); },
      click() { clicks.forEach(fn => fn()); },
    };
  }
  const root = node();
  const classes = new Set();
  root.ownerDocument = {
    documentElement: { classList: { contains: name => classes.has(name) } },
    defaultView: { matchMedia: () => ({ matches: reduce }) },
  };
  const papers = [0, 1, 2, 3].map(i => node(paperAt(i, 3)));
  const dials = papers.map((_, i) => node({ style: opticalInk(i, 3) }));
  const choices = papers.map(() => node());
  const copies = papers.map(() => node());
  const elements = new Map();
  for (const [name, list] of Object.entries({ paper: papers, dial: dials, choice: choices, copy: copies })) {
    list.forEach((element, i) => elements.set(`[data-na-${name}="${i}"]`, element));
  }
  root.querySelector = selector => elements.get(selector) ?? null;
  function selected(index) {
    choices.forEach((button, i) => {
      assert.equal(button.getAttribute('aria-pressed'), String(i === index));
      assert.equal(copies[i].getAttribute('aria-hidden'), String(i !== index));
    });
  }
  const snapshot = () => JSON.stringify([root, ...elements.values()].map(el => el.attrs));
  return { root, classes, papers, dials, choices, selected, snapshot, writes: () => writes };
}

// Read the actual SVG operations in reverse application order. Check the corners
// against the aperture coordinates, not a second copy of the easing formula.
function point(transform, x, y) {
  const ops = [...transform.matchAll(/(rotate|translate|scale)\(([^)]+)\)/g)];
  assert.ok(ops.length);
  for (const [, name, args] of ops.reverse()) {
    const [a, b = name === 'scale' ? a : 0, c = 0] = args.trim().split(/[\s,]+/).map(Number);
    if (name === 'scale') [x, y] = [a * x, b * y];
    if (name === 'translate') [x, y] = [x + a, y + b];
    if (name === 'rotate') {
      const sin = Math.sin(a * Math.PI / 180);
      const cos = Math.cos(a * Math.PI / 180);
      [x, y] = [b + (x - b) * cos - (y - c) * sin, c + (x - b) * sin + (y - c) * cos];
    }
  }
  return [x, y];
}

test('SVG scale uses a separate vertical factor when supplied', () => {
  assert.deepEqual(point('translate(10 20) scale(.5 .75)', 8, 8), [14, 26]);
  assert.deepEqual(point('scale(.5)', 8, 8), [4, 4]);
});

test('the entire folded stack fits the left aperture, even while lifted', () => {
  for (let age = 0; age <= 3; age += 1 / 16) {
    const layers = [0, 1, 2, 3].map(i => paperAt(i, age));
    for (const [i, { transform, opacity }] of layers.entries()) {
      assert.ok(opacity >= 0 && opacity <= 1);
      if (i <= age) assert.equal(opacity, 1);
      if (i >= age + 1) assert.equal(opacity, 0);
      if (!opacity) continue;
      for (const [x, y] of [[0, 0], [1000, 0], [0, 500], [1000, 500]]) {
        const [u, v] = point(transform, x, y);
        assert.ok(u >= 0 && u <= 1000 && v >= -12 && v <= 512, `${age}: ${u},${v}`);
        if (i + 1 <= age) {
          const [left, top] = point(layers[i + 1].transform, 90 + x * .4, 150 + y * .4);
          assert.ok(Math.hypot(u - left, v - top) < .002);
        }
      }
    }
  }
  assert.deepEqual(point(paperAt(2, 3).transform, 1000, 500), [490, 350]);
  assert.deepEqual(point(paperAt(0, 3).transform, 0, 0), [140.4, 234]);
});

test('both cuts of 27 span 192 units and clear the inner ring, unit and preceding sheet', () => {
  const group = template.split(`id={id('num27')} transform="`)[1].split('</g>')[0];
  const transform = group.split('"')[0];
  const cuts = [...group.matchAll(/<path d="([^"]+)"/g)];
  assert.equal(cuts.length, 2);
  for (const [, path] of cuts) {
    // These cuts use absolute commands. A Bézier lies inside the convex
    // hull of its controls, but only endpoints certify the ink height.
    const ends = [];
    let x, y;
    for (const [, cmd, args] of path.matchAll(/([MLHVQC])([^A-Z]+)/g)) {
      const coords = args.trim().split(/\s+/).map(Number);
      if (cmd === 'H') coords.push(y);
      if (cmd === 'V') coords.unshift(x);
      for (let j = 0; j < coords.length; j += 2) {
        [x, y] = [coords[j], coords[j + 1]];
        assert.ok(y >= 0 && y <= 192);
        const [u, v] = point(transform, x, y);
        // The ring begins at 140 - 3/2. Include the offset keyline shadow.
        assert.ok(Math.hypot(u, v) + 2 < 138.5);
        assert.ok(Math.hypot(u + 4, v + 6) + 4.5 < 138.5);
        assert.ok(v + 6 + 4.5 < 92 && 720 + u - 2 > 620);
      }
      ends.push(y);
    }
    assert.equal(Math.min(...ends), 0);
    assert.equal(Math.max(...ends), 192);
  }
});

test('final narrow plate: both end figures fit the right half of their own paper', () => {
  // Conservative glyph extents in the drawing's own units, including the
  // heavier 1 stroke. This checks the artwork geometry, not browser layout.
  const css = readFileSync(new URL('../note-ages.css', import.meta.url), 'utf8');
  const [, gain, shift] = css.match(/scale\(calc\(1 \+ ([.\d]+) \* var\(--na-optical\)\)\) translateY\(calc\((\d+)px/);
  // At the handoff even the far edge of the moving sheet must stay
  // left of x=620, the clearance checked against both cuts above.
  for (let age = 2.5; age <= 3; age += 1 / 32) {
    const outgoing = paperAt(2, age);
    assert.equal(paperAt(3, age).opacity, 1);
    assert.ok(point(outgoing.transform, 984, 500)[0] < 620);
  }
  // The 1 and 3 get matching micro strokes. For 9 and 27 also require
  // the contrasting fill alone to pass, excluding the 4-unit field stroke.
  const bounds = [
    { i: 0, x: [-7, 126], y: [-10, 206], minHeight: 7 },
    { i: 1, x: [-14, 152], y: [-4.5, 201.5], minHeight: 17 },
    { i: 2, x: [-3, 127], y: [0, 198], inset: 2, minHeight: 23 },
    { i: 3, x: [-10, 240], y: [0, 192], inset: 2, minHeight: 54 },
  ];
  for (const { i, x, y, inset = 0, minHeight } of bounds) {
    const cut = template.split(`id={id('num${noteYears[i]}')} transform="`)[1].split('"')[0];
    const weight = Number(opticalInk(i, 3).split(':')[1]);
    const dial = `translate(720 250) scale(${1 + gain * weight}) translate(0 ${shift * weight}) ${cut}`;
    const sheet = paperAt(i, 3).transform;
    const heights = [];
    for (const u of x) for (const v of y) {
      const [a, b] = point(dial, u, v);
      assert.ok(a > 500 && a < 946 && b > 25 && b < 475);
      const [left, top] = point(sheet, a, b);
      assert.ok(left > 0 && left < 1000 && top > 0 && top < 500);
      heights.push(top);
    }
    const inkFraction = 1 - 2 * inset / (y[1] - y[0]);
    for (const width of [320, 390]) {
      const px = (Math.max(...heights) - Math.min(...heights)) * width * .94 / 1000;
      assert.ok(px * inkFraction >= minHeight, `${noteYears[i]} at ${width}px: ${px * inkFraction}`);
    }
  }
});

test('four stable stops, reversible in either direction including jumps and endpoints', () => {
  const el = plate();
  const { paint, destroy } = mountNoteAges(el.root);
  const stops = [0, 1 / 3, 2 / 3, 1];
  for (const [i, t] of stops.entries()) {
    paint(t);
    el.selected(i);
    assert.deepEqual(point(el.papers[i].attrs.transform, 0, 0), [0, 0]);
    assert.deepEqual(point(el.papers[i].attrs.transform, 1000, 500), [1000, 500]);
    assert.equal(el.papers[i].attrs.opacity, '1');
  }
  const forward = Array.from({ length: 101 }, (_, step) => {
    paint(step / 100);
    return el.snapshot();
  });
  for (let step = 100; step >= 0; --step) {
    paint(step / 100);
    assert.equal(el.snapshot(), forward[step]);
  }
  assert.equal(new Set(forward.slice(0, 7)).size, 1);
  assert.equal(new Set(forward.slice(88)).size, 1);
  assert.ok(new Set(forward).size > 50);
  paint(2);
  const writes = el.writes();
  paint(1);
  paint(.95);
  assert.equal(el.writes(), writes);
  assert.equal(el.snapshot(), forward[100]);
  paint(-1);
  assert.equal(el.snapshot(), forward[0]);
  destroy();
});

test('click lands on a complete sheet, survives host refresh, then yields to real progress', () => {
  const el = plate();
  const { paint, destroy } = mountNoteAges(el.root);
  paint(.13);
  const halfway = el.snapshot();
  assert.ok(Number(el.papers[1].attrs.opacity) > 0 && Number(el.papers[1].attrs.opacity) < 1);
  for (const i of [3, 0, 1, 2]) {
    el.choices[i].click();
    el.selected(i);
    assert.equal(el.papers[i].attrs.opacity, '1');
    assert.deepEqual(point(el.papers[i].attrs.transform, 0, 0), [0, 0]);
    const writes = el.writes();
    paint(.13);
    paint(.13 + Number.EPSILON);
    assert.equal(el.writes(), writes);
  }
  paint(.129);
  el.selected(0);
  paint(.13);
  assert.equal(el.snapshot(), halfway);
  paint(1);
  el.choices[0].click();
  paint(1);
  el.selected(0);
  paint(.999);
  el.selected(3);
  destroy();
});

test('reduced motion shows only complete sheets, and mounts are independent', () => {
  const a = plate(true);
  const b = plate();
  const one = mountNoteAges(a.root);
  const two = mountNoteAges(b.root);
  one.paint(.19);
  a.selected(1);
  const settled = a.snapshot();
  b.choices[3].click();
  one.paint(1 / 3);
  assert.equal(a.snapshot(), settled);
  one.destroy();
  b.selected(3);
  two.destroy();
});

test('one mount switches into directing at the same t and seeks like a fresh frame', () => {
  const el = plate(true);
  el.classes.add('moving');
  const scene = mountNoteAges(el.root);
  scene.paint(.13);
  el.choices[3].click();
  scene.paint(.13);
  el.selected(3);

  // Normal continuous playback supplies independent reference frames, even
  // though this recording document happens to request reduced motion.
  el.classes.add('directing');
  const frames = [.13, 1, .78, .47, 0, .16 - 1e-11, .16 + 1e-11, .16 - 1e-11, .87, .13];
  for (const t of frames) {
    const fresh = plate();
    const reference = mountNoteAges(fresh.root);
    reference.paint(t);
    scene.paint(t);
    assert.equal(el.snapshot(), fresh.snapshot(), `seek ${t}`);
    const writes = el.writes();
    el.choices[2].click();
    scene.paint(t);
    assert.equal(el.writes(), writes);
    reference.destroy();
  }
  el.classes.delete('directing');
  scene.paint(.13);
  assert.equal(el.papers[1].attrs.opacity, '0');
  el.choices[2].click();
  scene.paint(.13);
  el.selected(2);
  scene.paint(.12);
  el.selected(0);
  scene.destroy();
});

test('only the next year enters, and the innermost two get optical sizing in order', () => {
  assert.deepEqual(noteYears, [1, 3, 9, 27]);
  const el = plate();
  const scene = mountNoteAges(el.root);
  const stops = [0, 1 / 3, 2 / 3, 1];
  for (const i of [0, 1, 2, 3, 2, 1, 0]) {
    scene.paint(stops[i]);
    const visible = noteYears.filter((_, k) => el.papers[k].attrs.opacity === '1');
    assert.deepEqual(visible.reverse(), [[1], [3, 1], [9, 3, 1], [27, 9, 3, 1]][i]);
    assert.deepEqual(el.dials.map(d => d.attrs.style),
      noteYears.map((_, k) => `--na-optical:${i - k >= 2 ? 1 : 0}`));
    if (i === 3) continue;
    scene.paint([.13, .44, .75][i]);
    el.papers.forEach(({ attrs }, k) => {
      const alpha = Number(attrs.opacity);
      if (k <= i) assert.equal(alpha, 1);
      else if (k === i + 1) assert.ok(alpha > 0 && alpha < 1);
      else assert.equal(alpha, 0);
    });
  }
  scene.destroy();
});

test('release detaches listeners, restores static markup and makes stale callbacks inert', () => {
  const el = plate();
  const print = el.snapshot();
  const { paint, destroy } = mountNoteAges(el.root);
  paint(.76);
  destroy();
  assert.equal(el.snapshot(), print);
  const writes = el.writes();
  for (const button of el.choices) {
    assert.equal(button.clicks.size, 0);
    button.click();
  }
  paint(.1);
  destroy();
  assert.equal(el.writes(), writes);
  const next = mountNoteAges(el.root);
  el.choices[2].click();
  el.selected(2);
  next.destroy();
  assert.equal(el.snapshot(), print);
});
