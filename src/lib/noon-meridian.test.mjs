import test from 'node:test';
import assert from 'node:assert/strict';
import {
  meridianFrame, meridianParallels, meridianStops, mountNoonMeridian,
} from './noon-meridian.mjs';

test('all manual stops are held compositions, including both ends of travel', () => {
  const [a, b, c] = meridianStops.map(meridianFrame);
  assert.deepEqual([a, b, c].map(f => [f.phase, f.utc, f.pst, f.seconds, f.reveal]), [
    [0, '12:00', '04:00', '00', 0],
    [1, '19:30', '11:30', '00', 0],
    [2, '19:30', '11:30', '02', 1],
  ]);
  for (const p of [-1, 0, 0.01, 0.11]) assert.deepEqual(meridianFrame(p), a);
  for (const p of [0.47, 0.5, 0.54, 0.6]) assert.deepEqual(meridianFrame(p), b);
  for (const p of [0.95, 1 - Number.EPSILON, 1, 2]) assert.deepEqual(meridianFrame(p), c);
  assert.equal(a.rotation, 0);
  assert.equal(b.rotation, 112.5);
  assert.ok(Math.abs(c.rotation - (112.5 + 2 / 240)) < 0.0001);
  assert.ok(b.paper + 250 + 14 < 0, 'even the shadow clears the slit');
  assert.deepEqual([c.paper, c.seal, c.slot], [0, 1, 0]);
});

function count(hm, seconds) {
  assert.match(hm, /^\d\d:[0-5]\d$/);
  const [h, m] = hm.split(':').map(Number);
  return 3600 * h + 60 * m + Number(seconds);
}

test('both scales track the same instant across minute/hour boundaries and both second beats', () => {
  let previous = meridianFrame(0);
  for (let i = 0; i <= 1200; i++) {
    const f = meridianFrame(i / 1200);
    const utc = count(f.utc, f.seconds);
    assert.equal(utc - count(f.pst, f.seconds), 8 * 3600);
    assert.ok(utc >= count(previous.utc, previous.seconds));
    assert.ok(f.rotation >= previous.rotation && f.paper >= previous.paper);
    // Minute readouts round to the nearest minute; the brass scale is continuous.
    assert.ok(Math.abs(f.rotation * 240 - (utc - 12 * 3600)) <= 30.02);
    if (f.paper > -265) assert.equal(f.pst, '11:30');
    if (f.seal > 0) assert.equal(f.seconds, '02');
    previous = f;
  }
  assert.deepEqual([0.72, 0.8099, 0.81, 0.8999, 0.9, 1].map(t => meridianFrame(t).seconds),
    ['00', '00', '01', '01', '02', '02']);
});

test('the rotating meridians span the horizon and pass through the fixed star', () => {
  assert.doesNotMatch(meridianParallels(), /NaN|Infinity/);
  for (const p of [0, 0.213, 0.33, 0.48, 0.6, 1]) {
    const arcs = meridianFrame(p).grid.split('M').slice(1);
    assert.equal(arcs.length, 12);
    for (const arc of arcs) {
      const [x, y, major, minor, angle, large, sweep, endX, endY] = arc.split(/[A ]/).map(Number);
      assert.ok(Math.abs(Math.hypot(x, y) - 241) < 0.0001);
      assert.equal(x + endX, 0);
      assert.equal(y + endY, 0);
      assert.equal(large, 0);
      assert.ok(sweep === 0 || sweep === 1);
      const a = angle * Math.PI / 180;
      if (minor === 0) assert.equal(x, 0);
      else {
        const pole = (188 * Math.sin(a) / major) ** 2 + (188 * Math.cos(a) / minor) ** 2;
        assert.ok(Math.abs(pole - 1) < 0.001);
        assert.equal(sweep, x < 0 ? 1 : 0);
      }
    }
  }
});

// Only the surface the component uses. In particular there is no global DOM,
// layout, RAF or timer for a paint to fall back on.
class Part {
  attrs = {};
  textContent = '';
  disabled = true;
  clicks = new Set();
  style = {
    getPropertyValue: key => this.attrs[key] ?? '',
    setProperty: (key, value) => { this.attrs[key] = value; },
  };
  getAttribute(key) { return this.attrs[key] ?? null; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  addEventListener(type, fn) { assert.equal(type, 'click'); this.clicks.add(fn); }
  removeEventListener(type, fn) { assert.equal(type, 'click'); this.clicks.delete(fn); }
  click() { this.clicks.forEach(fn => fn()); }
}

function plate() {
  const names = ['dial', 'arc', 'grid', 'night', 'moons', 'sun', 'paper', 'slot', 'seal', 'utc', 'pst', 'times'];
  const nodes = Object.fromEntries(names.map(name => [name, new Part()]));
  const parts = length => Array.from({ length }, () => new Part());
  const buttons = parts(3);
  // Astro marks noon as selected even before the first host paint.
  buttons.forEach((button, i) => button.setAttribute('aria-pressed', i === 0));
  const seconds = parts(2);
  const entries = parts(3);
  const classes = new Set(['moving']);
  const root = {
    ownerDocument: { documentElement: { classList: { contains: name => classes.has(name) } } },
    querySelector: selector => nodes[selector.match(/^\[data-nm="(\w+)"\]$/)[1]],
    querySelectorAll: selector => ({
      '[data-nm="seconds"]': seconds,
      '[data-nm="entry"]': entries,
      'button[data-nm="stop"]': buttons,
    })[selector],
  };
  const snapshot = () => [...Object.values(nodes), ...seconds, ...entries, ...buttons]
    .map(part => [part.textContent, { ...part.attrs }]);
  return { root, nodes, buttons, entries, seconds, classes, snapshot };
}

test('arbitrary seeks reproduce the whole plate in both directions, not just the time', () => {
  const a = plate();
  const scene = mountNoonMeridian(a.root);
  const reference = [0, 0.245, 0.58, 0.71, 0.83, 0.919, 1].map(t => {
    scene.paint(t);
    return [t, a.snapshot()];
  });
  assert.deepEqual(a.seconds.map(part => part.textContent), [':02', ':02']);
  assert.equal(a.nodes.dial.attrs.transform, 'rotate(-112.5083)');
  assert.equal(a.nodes.arc.attrs.transform, 'rotate(112.5083)');
  for (const i of [5, 4, 3, 2, 1, 0, 6, 2, 2, 4, 0]) {
    const [p, snapshot] = reference[i];
    scene.paint(p);
    assert.deepEqual(a.snapshot(), snapshot);
  }
  scene.destroy();
});

test('readout compares complete stop frames, returning from arrival to noon first', () => {
  const a = plate();
  const scene = mountNoonMeridian(a.root);
  const [noon, revised, arrival] = meridianStops.map(t => {
    scene.paint(t);
    return a.snapshot();
  });

  // The camera stays at the end while the reader toggles back and forth.
  a.nodes.times.click();
  assert.deepEqual(a.snapshot(), noon);
  a.nodes.times.click();
  scene.paint(1 - Number.EPSILON);
  assert.deepEqual(a.snapshot(), revised);
  a.nodes.times.click();
  assert.deepEqual(a.snapshot(), noon);

  scene.paint(0.2);
  a.buttons[2].click();
  assert.deepEqual(a.snapshot(), arrival);
  a.nodes.times.click();
  scene.paint(0.2);
  assert.deepEqual(a.snapshot(), noon);
  a.buttons[1].click();
  a.nodes.times.click();
  assert.deepEqual(a.snapshot(), noon);

  // Even while the dial is turning, compare from the selected caption.
  scene.paint(0.2901);
  a.nodes.times.click();
  assert.deepEqual(a.snapshot(), noon);
  scene.paint(0.2899);
  a.nodes.times.click();
  assert.deepEqual(a.snapshot(), revised);
  scene.destroy();
});

test('travel and playback reclaim the readout, including during the two seconds', () => {
  const a = plate();
  const scene = mountNoonMeridian(a.root);
  scene.paint(0.83);
  const firstBeat = a.snapshot();
  a.nodes.times.click();
  assert.equal(a.nodes.utc.textContent, '12:00');
  scene.paint(0.829);
  assert.deepEqual(a.seconds.map(n => n.textContent), [':01', ':01']);
  scene.paint(0.83);
  assert.deepEqual(a.snapshot(), firstBeat);

  for (const mode of ['directing', 'recording']) {
    a.nodes.times.click();
    assert.equal(a.nodes.pst.textContent, '04:00');
    a.classes.add(mode);
    scene.paint(0.83);
    assert.deepEqual(a.snapshot(), firstBeat);
    a.nodes.times.click();
    assert.deepEqual(a.snapshot(), firstBeat);
    a.classes.delete(mode);
  }
  scene.destroy();
});

test('manual selection survives a remeasure, but not travel or director playback', () => {
  const a = plate();
  const scene = mountNoonMeridian(a.root);
  scene.paint(0.58);
  a.buttons[2].click();
  scene.paint(0.58);
  scene.paint(0.58 - Number.EPSILON);
  assert.equal(a.nodes.paper.attrs.transform, 'translate(0 0)');
  assert.deepEqual(a.entries.map(n => n.attrs['aria-hidden']), ['true', 'true', 'false']);
  assert.deepEqual(a.buttons.map(n => n.attrs['aria-pressed']), ['false', 'false', 'true']);
  a.buttons[0].click();
  assert.equal(a.nodes.pst.textContent, '04:00');
  scene.paint(0.579);
  assert.equal(a.nodes.pst.textContent, '11:30');
  a.buttons[2].click();
  a.classes.add('directing');
  scene.paint(0.579);
  assert.equal(a.buttons[1].attrs['aria-pressed'], 'true');
  a.classes.delete('directing');
  a.classes.add('recording');
  a.buttons[0].click();
  assert.equal(a.nodes.pst.textContent, '11:30');
  scene.destroy();
});

test('static selection, isolated mounts, cleanup and remount', () => {
  const a = plate();
  const b = plate();
  a.classes.clear();
  const old = mountNoonMeridian(a.root);
  const other = mountNoonMeridian(b.root);
  other.paint(1);
  const end = b.snapshot();
  const controls = [a.nodes.times, ...a.buttons];
  assert.ok(controls.every(n => !n.disabled && n.clicks.size === 1));
  a.nodes.times.click(); // before paint, using the static markup
  old.paint(0);
  assert.equal(a.nodes.utc.textContent, '19:30');
  a.buttons[2].click();
  assert.deepEqual(a.snapshot(), end);
  old.destroy();
  old.destroy();
  assert.ok(controls.every(n => n.disabled && n.clicks.size === 0));
  const current = mountNoonMeridian(a.root);
  assert.ok(controls.every(n => !n.disabled && n.clicks.size === 1));
  a.nodes.times.click(); // remount still shows the last selected frame
  current.paint(0);
  old.paint(1);
  assert.equal(a.nodes.utc.textContent, '12:00');
  assert.deepEqual(b.snapshot(), end);
  current.destroy();
  other.destroy();
});
