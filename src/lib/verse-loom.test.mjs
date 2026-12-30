import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loans, mountVerseLoom, origins, plates, provenance, slot, smallInk, verseNamespace } from './verse-loom.mjs';

// No browser globals, timers or layout methods. Dispatch even to a disabled
// control so a leaked listener after destroy() cannot hide behind disabled.
class Mark extends EventTarget {
  constructor(attrs = {}, parts = {}) {
    super();
    this.attrs = attrs;
    this.parts = parts;
    this.textContent = '';
  }
  querySelectorAll(key) { return this.parts[key] ?? []; }
  querySelector(key) { return this.querySelectorAll(key)[0]; }
  getAttribute(name) { return this.attrs[name] ?? null; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  removeAttribute(name) { delete this.attrs[name]; }
  toggleAttribute(name, on) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); }
  has(name) { return this.getAttribute(name) !== null; }
  click() { this.dispatchEvent(new Event('click')); }
}

function paper(en = false) {
  const html = new Set(['moving']);
  const steps = Array.from({ length: 3 }, () => new Mark());
  const books = Array.from({ length: 11 }, () => new Mark());
  const rows = Array.from({ length: 14 }, (_, i) => {
    const button = new Mark({ 'aria-label': provenance(i, en) }, { '[data-vl-ink]': [new Mark({ d: `M0 0L${100 + i} 1` })] });
    if (origins[i].original) button.setAttribute('data-vl-original', origins[i].original);
    button.disabled = true;
    return button;
  });
  const routes = ['wide', 'tall'].map(name => new Mark({ 'data-vl-route': name }, {
    '[data-vl-trace]': [new Mark()], '[data-vl-thread]': [new Mark()], '[data-vl-eye]': [new Mark()],
    '[data-vl-nib]': [new Mark()], '[data-vl-flight]': [new Mark()]
  }));
  const total = new Mark();
  total.textContent = '14';
  const credit = new Mark();
  const root = new Mark({}, {
    '[data-vl-step]': steps, '[data-vl-source]': books, '[data-vl-line]': rows,
    '[data-vl-route]': routes, '[data-vl-total]': [total], '[data-vl-credit]': [credit]
  });
  root.ownerDocument = { documentElement: { classList: { contains: name => html.has(name) } } };
  const style = {};
  root.style = { setProperty: (k, v) => { style[k] = v; }, removeProperty: k => { delete style[k]; } };
  function snapshot() {
    const elements = [root, ...steps, ...books, ...rows, ...routes.flatMap(r => [r, ...Object.values(r.parts).flat()])];
    return { attrs: elements.map(el => ({ ...el.attrs })), disabled: rows.map(b => b.disabled),
      style: { ...style }, count: total.textContent, credit: credit.textContent };
  }
  return { html, root, rows, books, steps, routes, total, credit, snapshot };
}

const lit = nodes => nodes.flatMap((node, i) => node.has('data-vl-lit') ? [i] : []);
const visible = rows => rows.flatMap((row, i) => row.has('data-vl-empty') ? [] : [i + 1]);
const expected = n => [1, 2, ...Array.from({ length: n }, (_, i) => i + 3), 14];
const turn = (i, portion) => 0.12 + (i + portion) * 0.07;

test('the host alone loads styles and mounts; every local SVG reference has a stable definition', () => {
  const source = readFileSync(new URL('../components/VerseLoom.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /<(?:script|style|link)\b|\.css\b|mountVerseLoom|randomUUID|Math\.random/i);
  assert.match(source, /const ns = verseNamespace\(instance\)/);
  const names = Array.from(source.matchAll(/id=\{`\$\{ns\}-([\w-]+)`\}/g), m => m[1]);
  assert.ok(names.length > 0);
  assert.equal(names.length, new Set(names).size);
  for (const [, target] of source.matchAll(/(?:ref|paint)\('([\w-]+)'\)/g)) {
    assert.ok(names.includes(target), `missing ${target}`);
  }
  const instances = [undefined, 0, 'spread-2', '甲', '乙', 'a b', 'a/b', 'a_20_b', 'url(#x)'];
  const ids = instance => names.map(name => `${verseNamespace(instance)}-${name}`);
  const first = instances.map(ids);
  assert.deepEqual([...instances].reverse().map(ids).reverse(), first);
  assert.equal(verseNamespace(), 'verse-loom');
  assert.equal(first.flat().length, new Set(first.flat()).size);
  for (const id of first.flat()) assert.match(id, /^[a-z][A-Za-z0-9_-]*$/);
});

test('three kept impressions, one loan per turn, fourteen at rest, then all the way back', () => {
  const { root, rows, books, steps, routes, total } = paper();
  const { paint } = mountVerseLoom(root);
  const phase = () => steps.findIndex(step => step.getAttribute('aria-hidden') === 'false');
  paint(0);
  assert.equal(phase(), 0);
  assert.deepEqual(visible(rows), [1, 2, 14]);
  assert.equal(total.textContent, '03');
  for (let i = 0; i < 11; i++) {
    paint(turn(i, 0.45));
    assert.equal(phase(), 1);
    assert.deepEqual(lit(books), [i]);
    assert.deepEqual(lit(rows), [i + 2]);
    assert.deepEqual(visible(rows), expected(i));
    for (const route of routes) {
      assert.ok(route.has('data-vl-on'));
      assert.equal(route.querySelector('[data-vl-flight]').getAttribute('d'), `M0 0L${102 + i} 1`);
    }
    paint(turn(i, 0.94));
    assert.deepEqual(visible(rows), expected(i + 1));
    assert.equal(books.filter(book => book.has('data-vl-lent')).length, i + 1);
    assert.equal(Number(total.textContent), i + 4);
    assert.ok(routes.every(route => !route.has('data-vl-on')));
  }
  paint(1);
  assert.equal(phase(), 2);
  assert.deepEqual(visible(rows), expected(11));
  assert.deepEqual(lit(books), []);
  for (let i = 10; i >= 0; i--) {
    paint(turn(i, 0.02));
    assert.deepEqual(visible(rows), expected(i));
  }
  paint(0);
  assert.deepEqual(lit(rows), []);
  assert.equal(phase(), 0);
});

test('jumps and reversals reproduce the complete SVG and button state of a direct visit', () => {
  const scene = paper();
  const { paint } = mountVerseLoom(scene.root);
  for (const t of [1, 0, 0.065, 0.12, 0.505, 0.83, 0.19, 0.942, 0.89, 0.89 - 1e-6, 0, 1]) {
    const fresh = paper();
    mountVerseLoom(fresh.root).paint(t);
    paint(t);
    assert.deepEqual(scene.snapshot(), fresh.snapshot(), `progress ${t}`);
  }
  const end = scene.snapshot();
  for (const t of [1, 1.003, 1 - Number.EPSILON, NaN]) paint(t);
  assert.deepEqual(scene.snapshot(), end);
  paint(0);
  const start = scene.snapshot();
  for (const t of [-1, 0, Number.EPSILON]) paint(t);
  assert.deepEqual(scene.snapshot(), start);
});

test('a lookup can preview a future line; identical progress preserves it, real travel resumes', () => {
  const scene = paper();
  const { root, rows, books, credit, snapshot } = scene;
  const { paint } = mountVerseLoom(root);
  paint(0.5);
  const auto = snapshot();
  rows[12].click();
  assert.equal(credit.textContent, '第13行 ← 第11册第10行');
  assert.equal(rows[12].getAttribute('aria-pressed'), 'true');
  assert.deepEqual(lit(books), [10]);
  assert.deepEqual(visible(rows), [1, 2, 3, 4, 5, 6, 7, 13, 14]);
  const manual = snapshot();
  paint(0.5);
  paint(0.5 - Number.EPSILON);
  assert.deepEqual(snapshot(), manual);
  rows[12].click();
  assert.deepEqual(snapshot(), auto);
  for (const index of [0, 1, 13]) {
    rows[index].click();
    assert.ok(root.has('data-vl-kept'));
    assert.deepEqual(lit(books), []);
    assert.deepEqual(lit(rows), [index]);
    assert.ok(scene.routes.every(route => !route.has('data-vl-on')));
  }
  paint(0.5001);
  assert.equal(credit.textContent, '');
  assert.deepEqual(lit(books), [5]);
  assert.ok(!root.has('data-vl-manual'));
  paint(1);
  rows[2].click();
  paint(1);
  assert.deepEqual(lit(books), [0]);
  paint(0.99);
  assert.deepEqual(lit(books), []);
});

test('2/3 and 13/14: the selected line, bilingual credit and donor switch together', () => {
  const cases = [
    [2, 'opening', 0, '第02行 · 原有开篇', 'Line 02 · Original opening'],
    [3, null, 1, '第03行 ← 第01册第05行', 'Line 03 ← Vol. 01, line 05'],
    [13, null, 11, '第13行 ← 第11册第10行', 'Line 13 ← Vol. 11, line 10'],
    [14, 'ending', 0, '第14行 · 原有末行', 'Line 14 · Original ending']
  ];
  for (const en of [false, true]) {
    const { root, rows, books, routes, credit, total } = paper(en);
    const { paint } = mountVerseLoom(root);
    for (const t of [0, turn(0, 0.4), turn(10, 0.4), 1]) {
      paint(t);
      const settled = visible(rows);
      for (const [n, original, volume, zh, english] of cases) {
        const row = rows[n - 1];
        row.click();
        paint(t); // moving, but not directing
        assert.equal(row.getAttribute('data-vl-original'), original);
        assert.equal(root.has('data-vl-kept'), !volume);
        assert.equal(credit.textContent, en ? english : zh);
        assert.deepEqual(lit(rows), [n - 1]);
        assert.deepEqual(rows.filter(b => b.getAttribute('aria-pressed') === 'true'), [row]);
        assert.deepEqual(lit(books), volume ? [volume - 1] : []);
        assert.deepEqual(visible(rows), Array.from(new Set([...settled, n])).sort((a, b) => a - b));
        assert.equal(Number(total.textContent), visible(rows).length);
        for (const route of routes) {
          assert.equal(route.has('data-vl-on'), !!volume);
          assert.equal(route.querySelector('[data-vl-thread]').has('d'), !!volume);
          assert.ok(!route.querySelector('[data-vl-flight]').has('d'));
        }
      }
    }
  }
});

test('one mount: switching to directing restores even an identical t; reverse seeks have no hysteresis', () => {
  const scene = paper();
  const { paint } = mountVerseLoom(scene.root);
  const t = turn(0, 0.45);
  paint(t);
  const flight = scene.snapshot();
  scene.rows[2].click();
  paint(t);
  assert.ok(scene.root.has('data-vl-manual'));
  scene.html.add('directing');
  paint(t);
  assert.deepEqual(scene.snapshot(), flight);

  const times = [0, 0.12 - 1e-12, 0.12, t, 0.5, turn(10, 0.4), 0.89 - 1e-12, 0.89, 1];
  const frames = times.map(time => {
    const fresh = paper();
    fresh.html.add('directing');
    mountVerseLoom(fresh.root).paint(time);
    return fresh.snapshot();
  });
  for (const direction of [1, -1]) {
    const order = [...times.keys()];
    if (direction < 0) order.reverse();
    for (const i of order) {
      paint(times[i]);
      assert.deepEqual(scene.snapshot(), frames[i]);
      scene.rows[[1, 2, 12, 13][i % 4]].click();
      paint(times[i]);
      assert.deepEqual(scene.snapshot(), frames[i]);
    }
  }
  scene.html.delete('directing');
  scene.rows[12].click();
  paint(0);
  assert.deepEqual(lit(scene.books), [10]);
  paint(t);
  assert.deepEqual(scene.snapshot(), flight);
});

const numbers = text => text.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
const near = (actual, target) => assert.ok(Math.abs(actual - target) < 1e-6, `${actual} != ${target}`);

test('both engravings: every manual thread starts on the rotated donor row and lands inside its button', () => {
  assert.equal(loans.length, 11);
  const { root, rows, routes } = paper();
  mountVerseLoom(root).paint(1);
  loans.forEach((line, i) => {
    assert.ok(Number.isInteger(line) && line >= 1 && line <= 14);
    rows[i + 2].click();
    for (const route of routes) {
      const plate = plates[route.getAttribute('data-vl-route')];
      assert.equal(plate.books.length, 11);
      const [cx, cy, degrees] = plate.books[i];
      const angle = degrees * Math.PI / 180;
      const [sx, sy, , , , , x, y] = numbers(route.querySelector('[data-vl-thread]').getAttribute('d'));
      const dx = (sx - cx) / plate.scale, dy = (sy - cy) / plate.scale;
      near(dx * Math.cos(angle) + dy * Math.sin(angle), smallInk.x);
      near(dy * Math.cos(angle) - dx * Math.sin(angle), smallInk.y + (line - 1) * smallInk.pitch);
      const [left, top, w, h] = plate.spread;
      const row = slot(i + 2);
      near((x - left) * 640 / w, row.x + row.inset);
      near((y - top) * 440 / h, row.y + row.height / 2);
      assert.ok(!route.querySelector('[data-vl-flight]').has('d'));
    }
  });
});

test('all 14 hit boxes clear the XII heading, ribbon and surrounding volume labels on both plates', () => {
  // Work in plate coordinates: fitting the plate between the two captions
  // applies a common positive scale, including on a 320px portrait screen.
  const overlap = (a, b) => a.x < b.right - 1e-6 && b.x < a.right - 1e-6 &&
    a.y < b.bottom - 1e-6 && b.y < a.bottom - 1e-6;
  for (const p of Object.values(plates)) {
    const [left, top, w, h] = p.spread;
    const covers = p.books.map(([cx, cy, degrees]) => {
      const a = Math.abs(degrees * Math.PI / 180);
      const x = p.scale * (50 * Math.cos(a) + 70 * Math.sin(a));
      const y = p.scale * (70 * Math.cos(a) + 50 * Math.sin(a));
      return { x: cx - x, y: cy - y, right: cx + x, bottom: cy + y };
    });
    const targets = [];
    for (let i = 0; i < 14; i++) {
      const { x, y, width, height } = slot(i);
      assert.ok(y > 65 && y + height < 357);
      assert.ok(i < 7 ? x + width < 320 : x > 320);
      const box = { x: left + x * w / 640, y: top + y * h / 440,
        right: left + (x + width) * w / 640, bottom: top + (y + height) * h / 440 };
      assert.ok(!covers.some(other => overlap(box, other)), `volume intersects line ${i + 1}`);
      assert.ok(!targets.some(other => overlap(box, other)), `two targets share line ${i + 1}`);
      targets.push(box);
    }
  }
});

test('rotated volumes and travelling marks stay inside the portrait and landscape plates', () => {
  const { root, routes } = paper();
  const { paint } = mountVerseLoom(root);
  for (const route of routes) {
    const p = plates[route.getAttribute('data-vl-route')];
    function inside(x, y) {
      assert.ok(x >= 0 && x <= p.width && y >= 0 && y <= p.height, `${x},${y} outside ${p.width}x${p.height}`);
    }
    p.books.forEach(([cx, cy, degrees], i) => {
      const rad = degrees * Math.PI / 180;
      for (const x of [-50, 50]) for (const y of [-70, 70]) {
        inside(cx + p.scale * (x * Math.cos(rad) - y * Math.sin(rad)), cy + p.scale * (x * Math.sin(rad) + y * Math.cos(rad)));
      }
      for (let sample = 1; sample < 20; sample++) {
        paint(turn(i, 0.06 + 0.75 * sample / 20));
        const [x, y, deg, scaleX, scaleY] = numbers(route.querySelector('[data-vl-flight]').getAttribute('transform'));
        const a = deg * Math.PI / 180;
        for (const dx of [0, 210 * scaleX]) for (const dy of [-10 * scaleY, 10 * scaleY]) {
          inside(x + dx * Math.cos(a) - dy * Math.sin(a), y + dx * Math.sin(a) + dy * Math.cos(a));
        }
      }
    });
  }
});

test('destroy restores print state, detaches click handlers and leaves other instances alone', () => {
  const a = paper(), b = paper();
  const printed = a.snapshot();
  const old = mountVerseLoom(a.root);
  const other = mountVerseLoom(b.root);
  other.paint(0.5);
  const separate = b.snapshot();
  old.paint(0.22);
  a.rows[5].click();
  old.destroy();
  old.destroy();
  old.paint(0);
  a.rows[4].click();
  assert.deepEqual(a.snapshot(), printed);
  assert.deepEqual(b.snapshot(), separate);
  const fresh = mountVerseLoom(a.root);
  fresh.paint(0.5);
  assert.deepEqual(a.snapshot(), separate);
  fresh.destroy();
  assert.deepEqual(a.snapshot(), printed);
});
