import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountGlassPetal } from './glass-petal.mjs';

const template = readFileSync(new URL('../components/GlassPetal.astro', import.meta.url), 'utf8');

test('one watercolour, two impressions, and all local SVG references resolve', () => {
  assert.equal(template.match(/\{image\}/g)?.length, 1);
  // The static source lives in noscript. Enhanced readers bind the same
  // painting to a single deferred image only when the lens nears the screen.
  const staticSource = template.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1];
  assert.match(staticSource, /<image id="gp-watercolour" href=\{image\}/);
  const enhanced = template.replace(/<noscript>[\s\S]*?<\/noscript>/, '');
  const plates = enhanced.match(/<image\b[^>]+>/g);
  assert.equal(plates?.length, 1);
  assert.match(plates[0], /\bdata-cafe-copy\b/);
  assert.doesNotMatch(plates[0], /\b(?:id|href)=/);
  assert.equal(template.match(/href="#gp-watercolour"/g)?.length, 2);
  assert.doesNotMatch(template, /<(?:script|style|text)\b/);
  const ids = [...template.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, ref] of template.matchAll(/(?:href="|url\()#([\w-]+)/g)) {
    assert.ok(ref.startsWith('gp-') && ids.includes(ref), ref);
  }
});

const numbers = text => text.trim().split(/\s+/).map(Number);

function exposure(values, k2, k3) {
  const matrix = numbers(values);
  assert.equal(matrix.length, 20);
  assert.ok(matrix.every(Number.isFinite));
  const silver = Number(k2);
  const wash = Number(k3);
  assert.ok(silver >= 0 && silver <= 1 && Math.abs(silver + wash - 1) < 1e-6);
  return { matrix, silver, wash };
}

class NodeStub extends EventTarget {
  dataset = {};
  style = {};
  attributes = new Map();
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name); }
  click(clientX, clientY) {
    this.dispatchEvent(Object.assign(new Event('click'), { clientX, clientY }));
  }
}

function fixture() {
  // Deliberately separate image coordinates, mechanical stops and optical stops.
  const points = [
    [0, 0], [1100, 0], [1100, 1100], [0, 1100], [550, 0], [1100, 550], [550, 1100], [0, 550],
    [275, 275], [825, 275], [825, 825], [275, 825], [550, 275], [550, 825], [550, 550],
  ];
  const buttons = points.map(([x, y], i) => {
    const button = new NodeStub();
    button.title = `${String(i + 1).padStart(2, '0')} / 15`;
    button.dataset = {
      x: String(x), y: String(y), cx: String(248 + x * .54), cy: String(248 + y * .54),
      u: String(21 + x * .96), v: String(21 + y * .96),
      glyph: String.fromCodePoint(0x4e00 + i), tint: i % 3 ? 'teal' : 'rose',
    };
    return button;
  });
  const nodes = {};
  const scene = mountGlassPetal({
    querySelector(selector) {
      const key = selector.slice(4);
      assert.ok(template.includes(`class="gp-${key}"`), selector);
      return nodes[key] = new NodeStub();
    },
    querySelectorAll(selector) {
      assert.equal(selector, 'button.gp-letter');
      assert.match(template, /<button\b[^>]*class="gp-letter"/);
      return buttons;
    },
  });
  nodes.pick.getBoundingClientRect = () => ({ left: 49, top: -90, width: 330, height: 330 });
  function frame(t) {
    if (t !== undefined) scene.paint(t);
    const active = buttons.filter(b => b.getAttribute('aria-pressed') === 'true');
    assert.equal(active.length, 1);
    const { dataset, title } = active[0];
    assert.equal(nodes.entry.dataset.tint, dataset.tint);
    assert.equal(nodes.glyph.textContent, dataset.glyph);
    assert.equal(nodes.count.textContent, title);
    const opacity = Number(nodes.entry.style.opacity);
    const shoe = nodes.loupe.getAttribute('transform');
    const u = -Number(nodes.crop.getAttribute('x'));
    const v = -Number(nodes.crop.getAttribute('y'));
    assert.ok(opacity >= 0 && opacity <= 1);
    assert.ok(u >= 0 && u <= 1100 && v >= 0 && v <= 1100);
    if (opacity > 0) {
      assert.equal(shoe, `translate(${dataset.cx} ${dataset.cy})`);
      assert.equal(u, Number(dataset.u));
      assert.equal(v, Number(dataset.v));
    }
    const optics = exposure(nodes.window.getAttribute('values'),
      nodes.mix.getAttribute('k2'), nodes.mix.getAttribute('k3'));
    return { i: buttons.indexOf(active[0]), opacity, shoe, u, v, optics };
  }
  return { scene, frame, buttons, plate: nodes.plate };
}

test('no-script window equals the first paint and only develops the magnified crop', () => {
  assert.equal(template.match(/filter="url\(#gp-develop\)"/g)?.length, 1);
  assert.match(template, /<g filter="url\(#gp-develop\)">\s*<g transform="scale\(4\)">\s*<use class="gp-crop" href="#gp-watercolour"/);
  const filter = template.match(/<filter id="gp-develop"[^>]*>[\s\S]*?<\/filter>/)[0];
  assert.match(filter, /color-interpolation-filters="sRGB"/);
  const [, row] = filter.match(/class="gp-window" in="SourceGraphic"[^>]*values="([^"]+)"/);
  const [, k2, k3] = filter.match(/class="gp-mix" in="silver" in2="wash" operator="arithmetic" k2="([^"]+)" k3="([^"]+)"/);
  assert.deepEqual(exposure(row, k2, k3), fixture().frame(0).optics);
});

test('measured dark windows, sRGB stroke separation, tint and unaltered later wash', () => {
  const { frame } = fixture();
  const tint = numbers(template.match(/in="light"[^>]*result="silver"\s+values="([^"]+)"/)[1]);
  const tables = [...template.matchAll(/<feFunc[RGB] type="table" tableValues="([^"]+)"/g)];
  assert.equal(tables.length, 3);
  const curve = [0, .18, .355, .52, .67, .795, .89, .96, 1];
  for (const [, table] of tables) assert.deepEqual(numbers(table), curve);

  // Evaluate the actual two SVG matrices and arithmetic mix on opaque samples.
  function apply(matrix, rgba) {
    return rgba.map((_, i) => {
      const row = matrix.slice(5 * i, 5 * i + 5);
      const value = rgba.reduce((sum, v, j) => sum + v * row[j], row[4]);
      return Math.max(0, Math.min(1, value));
    });
  }
  const expected = [
    // Y window, silver weight, approximate final Y at each end
    [27, 38, .83, 20, 215], [27, 43, .74, 22, 199],
    [30, 80, .58, 27, 191], [30, 80, .49, 30, 179],
  ];
  expected.forEach(([low, high, weight, floor, ceiling], i) => {
    const { matrix, silver, wash } = frame(i / 14).optics;
    assert.equal(silver, weight);
    const span = high - low;
    [.299, .587, .114].forEach((k, j) => assert.ok(Math.abs(matrix[j] * span / 255 - k) < 1e-6));
    assert.ok(Math.abs(matrix[4] * span + low) < .0001);
    function gray(level) {
      const v = level / 255;
      const pos = v * (curve.length - 1);
      const j = Math.floor(pos);
      const base = curve[j] + (curve[j + 1] - curve[j]) * (pos - j);
      const toned = apply(tint, apply(matrix, [v, v, v, 1]));
      assert.equal(toned[3], 1);
      const [r, g, b] = toned.map(channel => 255 * (silver * channel + wash * base));
      return { y: .299 * r + .587 * g + .114 * b, r, g, b };
    }
    assert.ok(Math.abs(gray(low).y - floor) < 1);
    assert.ok(Math.abs(gray(high).y - ceiling) < 1);
    if (i === 0) {
      assert.ok(gray(30).y - gray(27).y > 50);
      const { r, g, b } = gray(33);
      assert.ok(g > b && b > r && g - r < 20);
    }
  });
  for (let i = 4; i < 15; ++i) {
    const { silver, wash } = frame(i / 14).optics;
    assert.equal(silver, 0);
    assert.equal(wash, 1);
  }
});

test('all 15 holds including both endpoints; no visible annotation in transit', () => {
  const { frame } = fixture();
  const holds = Array(15).fill(0);
  let prev = frame(0);
  assert.equal(prev.i, 0);
  for (let step = 1; step <= 4000; ++step) {
    const next = frame(step / 4000);
    if (next.opacity === 1) ++holds[next.i];
    if (next.i !== prev.i) {
      assert.equal(next.i, prev.i + 1);
      assert.equal(next.opacity, 0);
      assert.equal(prev.optics.silver, 0);
      assert.equal(next.optics.silver, 0);
    }
    assert.ok(Math.abs(next.optics.silver - prev.optics.silver) < .04);
    assert.ok(Math.hypot(next.u - prev.u, next.v - prev.v) < 30);
    prev = next;
  }
  assert.equal(prev.i, 14);
  assert.ok(holds.every(n => n >= 135));
  for (let i = 0; i < 15; ++i) {
    const stop = frame(i / 14);
    assert.equal(stop.i, i);
    assert.equal(stop.opacity, 1);
  }
});

test('reverse, seek and recapture after a press reproduce the same moving frames', () => {
  const { frame, buttons } = fixture();
  const times = [0, .04, .05, .319, .5, .519, .738, .95, 1];
  const frames = times.map(t => frame(t));
  assert.equal(frames[2].opacity, 0);
  assert.equal(frames[4].i, 7);
  assert.ok(frames.some(f => f.opacity > 0 && f.opacity < 1));
  for (const i of [8, 7, 6, 5, 4, 3, 2, 1, 0, 6, 2, 7, 4]) {
    assert.deepEqual(frame(times[i]), frames[i]);
    buttons[9].click();
    assert.equal(frame().i, 9);
    assert.deepEqual(frame(times[i]), frames[i]);
  }
});

test('scrubbing across each dark window restores the matrix, including mid-fades', () => {
  const { frame } = fixture();
  for (let i = 0; i < 4; ++i) {
    const left = frame(i / 14).optics;
    const right = frame((i + 1) / 14).optics;
    // Sample either side of the index boundary, then retrace without a reset.
    for (const phase of [.3, .4, .49, .51, .6, .7, .6, .51, .49, .4, .3]) {
      const { optics } = frame((i + phase + .26) / 14.52);
      const target = phase < .5 ? left : right;
      assert.deepEqual(optics.matrix, target.matrix);
      const fraction = phase === .4 || phase === .6 ? .5 : Math.abs(phase - .5) < .02 ? 0 : 1;
      assert.ok(Math.abs(optics.silver - target.silver * fraction) < 1e-6);
    }
  }
});

test('static paint(1), direct rewind and both manual routes recover the first exposure', () => {
  const first = fixture().frame(0);
  const { frame, buttons, plate } = fixture();
  const last = frame(1);
  assert.equal(last.i, 14);
  assert.equal(last.optics.wash, 1);
  for (const rewind of [() => frame(0), () => buttons[0].click(), () => plate.click(50, -89)]) {
    rewind();
    assert.deepEqual(frame(), first);
    assert.deepEqual(frame(1), last);
  }
  for (let i = 0; i < 4; ++i) {
    buttons[i].click();
    assert.deepEqual(frame(), fixture().frame(i / 14));
  }
});

test('scaled picture picks nearest source point, not shoe; both inputs detach', () => {
  const { frame, scene, plate, buttons } = fixture();
  const end = frame(1);
  plate.click(49 + 10, -90 + 324);
  assert.equal(frame().i, 3);
  plate.click(49 + 170, -90 + 75);
  assert.equal(frame().i, 12);
  buttons[2].click();
  assert.equal(frame().i, 2);
  assert.deepEqual(frame(1), end);
  scene.destroy();
  buttons[1].click();
  plate.click(49, -90);
  assert.deepEqual(frame(), end);
});
