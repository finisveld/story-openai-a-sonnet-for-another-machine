import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bridgeThreads, mountRopeBridge } from './rope-bridge.mjs';

function close(actual, expected, tolerance = 0.001) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

// Read the SVG quadratics independently of the traveller calculation.
function points(d) {
  return d.match(/-?\d+(?:\.\d+)?/g).map(Number);
}

test('the growing strands really end at their travellers, including across the bight', () => {
  for (const [index, start, end, x, y, sag] of [
    [0, 0.032, 0.22, 185, 192, 286], [1, 0.456, 0.635, 855, 364, 452],
  ]) {
    let last = -1;
    for (let i = 0; i <= 100; i++) {
      const t = i === 100 ? end : start + (end - start) * i / 100;
      const cord = bridgeThreads(t)[index];
      const p = points(cord.d);
      assert.deepEqual(p.slice(0, 2), [x, y]);
      assert.ok(cord.paid > last);
      last = cord.paid;
      const eye = cord.at(cord.paid);
      close(p.at(-2), eye.x);
      close(p.at(-1), eye.y);
      // While paying out, both halves lie on one continuous parabola.
      for (let j = 0; j + 5 < p.length; j += 4) {
        const mx = (p[j] + 2 * p[j + 2] + p[j + 4]) / 4;
        const my = (p[j + 1] + 2 * p[j + 3] + p[j + 5]) / 4;
        close(my, sag + (y - sag) * ((mx - 500) / (x - 500)) ** 2);
      }
    }
    assert.equal(last, 1);
    assert.deepEqual(points(bridgeThreads(end)[index].d).slice(-2), [1000 - x, y]);
  }
});

test('the four ends stay put; only the two middles meet at the tree', () => {
  for (const t of [0.66, 0.725, 0.76, 0.8, 0.85, 0.875, 1]) {
    const [top, bottom] = bridgeThreads(t);
    assert.deepEqual(points(top.d).slice(-2), [815, 192]);
    assert.deepEqual(points(bottom.d).slice(-2), [145, 364]);
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      const a = top.at(u);
      const b = bottom.at((855 - a.x) / 710);
      close(b.x, a.x);
      if (i !== 10 || t < 0.875) assert.ok(a.y < b.y);
      else {
        close(a.y, 342);
        close(b.y, 342);
      }
    }
  }
});

class Style {
  setProperty(name, value) { this[name] = String(value); }
}

// Deliberately no layout, clocks, document global or SVG geometry methods.
class Element {
  attrs = {};
  style = new Style();
  listeners = new Set();
  disabled = false;
  getAttribute(key) { return this.attrs[key] ?? null; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  removeAttribute(key) {
    delete this.attrs[key];
    if (key === 'style') this.style = new Style();
  }
  toggleAttribute(key, force) {
    if (force) this.setAttribute(key, '');
    else this.removeAttribute(key);
  }
  addEventListener(type, listener) {
    assert.equal(type, 'click');
    this.listeners.add(listener);
  }
  removeEventListener(type, listener) {
    assert.equal(type, 'click');
    this.listeners.delete(listener);
  }
  click() {
    if (!this.disabled) for (const listener of this.listeners) listener({ currentTarget: this });
  }
}

function fixture(moving = true) {
  const root = new Element();
  const groups = {};
  const counts = {
    step: 3, copy: 3, end: 4, line: 2, flight: 3, chair: 4, seat: 4,
    spark: 1, beam: 1, fog: 1, birds: 1, ledge: 1, lawn: 1, oak: 1, knot: 1, cloth: 1,
  };
  for (const [key, count] of Object.entries(counts)) {
    groups[key] = Array.from({ length: count }, () => new Element());
  }
  const buttons = [...groups.step, ...groups.end, ...groups.seat];
  for (const button of buttons) button.disabled = true;
  groups.beam[0].setAttribute('d', 'M0 0');
  groups.spark[0].setAttribute('opacity', 0);
  root.ownerDocument = { documentElement: { classList: { contains: key => moving && key === 'moving' } } };
  root.querySelectorAll = selector => groups[selector.match(/^\[data-rb-(\w+)\]$/)[1]];
  const snapshot = () => [root, ...Object.values(groups).flat()].map(el => ({
    attrs: { ...el.attrs }, style: { ...el.style }, disabled: el.disabled,
  }));
  return { ...groups, root, buttons, snapshot, ...mountRopeBridge(root) };
}

const opacity = el => Number(el.getAttribute('opacity'));
const pressed = el => el.getAttribute('aria-pressed') === 'true';
const xy = el => [parseFloat(el.style.left) * 10, parseFloat(el.style.top) * 6];

test('orange pays out from the west, blue returns on the same line, then the lower reel arrives', () => {
  const { paint, flight, line, end, step, chair } = fixture();
  const [orange, blue, reel] = flight;
  assert.deepEqual(xy(orange), [185, 192]);
  assert.deepEqual(end.map(el => el.disabled), [false, false, true, true]);
  paint(0.126);
  assert.deepEqual(flight.map(opacity), [1, 0, 0]);
  close(xy(orange)[0], 500);
  close(xy(orange)[1], 286);
  paint(0.24);
  const full = line[0].attrs.d;
  close(xy(blue)[0], 815);
  paint(0.3175);
  assert.deepEqual(flight.map(opacity), [0, 1, 0]);
  close(xy(blue)[0], 500);
  close(xy(blue)[1], 286);
  paint(0.395);
  close(xy(blue)[0], 185);
  assert.equal(line[0].attrs.d, full);
  paint(0.52);
  assert.equal(step.findIndex(pressed), 1);
  assert.equal(end.some(el => el.disabled), false);
  assert.deepEqual(flight.map(opacity), [0, 0, 1]);
  const pos = xy(reel);
  assert.ok(pos[0] > 500 && pos[0] < 855);
  const tip = points(line[1].attrs.d).slice(-2);
  close(tip[0], pos[0]);
  close(tip[1], pos[1]);
  paint(0.94);
  assert.ok(opacity(chair[0]) > opacity(chair[3]));
  paint(1);
  assert.deepEqual(chair.map(opacity), [1, 1, 1, 1]);
  assert.deepEqual(flight.map(opacity), [0, 0, 0]);
});

test('arbitrary seeks and reversals reproduce every SVG/HTML state, including both holds', () => {
  const scene = fixture();
  const times = [0, 0.16, 0.23, 0.42, 0.615, 0.67, 0.78, 0.89, 0.95, 1];
  const frames = times.map(t => { scene.paint(t); return scene.snapshot(); });
  for (const i of [9, 0, 8, 1, 7, 5, 6, 4, 3, 2, 1, 0, 9]) {
    scene.paint(times[i]);
    assert.deepEqual(scene.snapshot(), frames[i]);
  }
  scene.paint(1.2);
  assert.deepEqual(scene.snapshot(), frames[9]);
  scene.paint(-1);
  scene.paint(NaN);
  assert.deepEqual(scene.snapshot(), frames[0]);
});

test('manual choices survive refreshes at the host time, not a change in either direction', () => {
  const scene = fixture();
  for (const next of [0.19, 0.21]) {
    scene.paint(0.2);
    scene.step[2].click();
    assert.equal(scene.step.findIndex(pressed), 2);
    assert.equal(opacity(scene.knot[0]), 1);
    scene.end[3].click();
    const held = scene.snapshot();
    scene.paint(0.2);
    scene.paint(0.2 + Number.EPSILON);
    assert.deepEqual(scene.snapshot(), held);
    scene.paint(next);
    const reference = fixture();
    reference.paint(next);
    assert.deepEqual(scene.snapshot(), reference.snapshot());
  }
});

test('either end of either pair can expose the right trace, without paying out more cord', () => {
  const scene = fixture();
  scene.paint(0.54);
  const before = scene.snapshot();
  const d = scene.line[1].attrs.d;
  for (const [sender, receiver] of [[0, 1], [1, 0], [2, 3], [3, 2]]) {
    scene.end[sender].click();
    assert.equal(scene.end.findIndex(pressed), sender);
    assert.equal(scene.end.findIndex(el => el.getAttribute('data-rb-receive') !== null), receiver);
    assert.equal(scene.beam[0].attrs.d, bridgeThreads(0.54)[Math.floor(sender / 2)].full);
    assert.equal(xy(scene.spark[0])[0] < 500, receiver % 2 === 0);
    assert.equal(scene.line[1].attrs.d, d);
  }
  scene.end[3].click();
  assert.deepEqual(scene.snapshot(), before);
});

test('all four chairs and the scene index select the same two picnic views', () => {
  const scene = fixture();
  scene.paint(1);
  const empty = scene.snapshot();
  scene.step[1].click();
  assert.deepEqual(scene.step.map(pressed), [false, true, false]);
  assert.deepEqual(scene.copy.map(el => el.attrs['aria-hidden']), ['true', 'false', 'true']);
  assert.ok(scene.seat.every(el => pressed(el) && !el.disabled));
  assert.deepEqual(scene.chair.map(opacity), [1, 1, 1, 1]);
  const seated = scene.snapshot();
  scene.step[2].click();
  assert.deepEqual(scene.snapshot(), empty);
  for (const seat of scene.seat) {
    seat.click();
    scene.paint(1);
    assert.deepEqual(scene.snapshot(), seated);
    seat.click();
    assert.deepEqual(scene.snapshot(), empty);
  }
  scene.step[1].click();
  scene.seat[2].click();
  assert.deepEqual(scene.snapshot(), empty);
  scene.step[0].click();
  assert.ok(scene.seat.every(el => el.disabled && !pressed(el)));
  assert.deepEqual(scene.flight.map(opacity), [0, 1, 0]);
});

test('seat hit targets follow their own arrivals and retreat, not just the chapter number', () => {
  const scene = fixture();
  for (const [t, active] of [
    [0.13, 0], [0.54, 0], [0.66, 0], [0.8, 0], [0.84, 0], [0.88, 1],
    [0.92, 3], [0.97, 4], [0.9, 2], [0.83, 0], [0.54, 0],
  ]) {
    scene.paint(t);
    assert.equal(scene.seat.filter(el => !el.disabled).length, active, `time ${t}`);
    assert.ok(scene.seat.every((el, i) => el.disabled === (i >= active) && !pressed(el)));
    assert.ok(scene.seat.every(el => el.getAttribute('aria-hidden') === String(el.disabled)));
    if (t === 0.66) {
      assert.equal(scene.step.findIndex(pressed), 1);
      assert.equal(opacity(scene.lawn[0]), 0);
      assert.deepEqual(scene.line.map(el => el.attrs.d), bridgeThreads(t).map(cord => cord.d));
    }
    const before = scene.snapshot();
    for (const seat of scene.seat.slice(active)) seat.click();
    assert.deepEqual(scene.snapshot(), before);
  }
});

test('sending uses the selected plate; switching chairs clears light, scrolling restores the flight', () => {
  const scene = fixture();
  scene.paint(0.54);
  scene.step[2].click();
  scene.end[0].click();
  assert.equal(scene.step.findIndex(pressed), 2);
  assert.ok(pressed(scene.end[0]));
  scene.seat[3].click();
  assert.equal(scene.step.findIndex(pressed), 1);
  assert.ok(!scene.end.some(pressed));
  assert.equal(opacity(scene.spark[0]), 0);
  assert.equal(scene.beam[0].attrs.d, 'M0 0');
  for (const i of [0, 1, 2, 3]) {
    scene.end[i].click();
    scene.paint(0.54);
    assert.equal(scene.end.findIndex(pressed), i);
    assert.equal(scene.beam[0].attrs.d, scene.line[Math.floor(i / 2)].attrs.d);
    assert.equal(opacity(scene.spark[0]), 1);
    assert.ok(scene.seat.every(pressed));
    assert.equal(scene.step.findIndex(pressed), 1);
  }
  // Automatic phase II has the same selected index as the manual gathering,
  // but must once again have a travelling lower reel and no hit targets.
  scene.paint(0.53);
  const automatic = fixture();
  automatic.paint(0.53);
  assert.deepEqual(scene.snapshot(), automatic.snapshot());
  assert.equal(opacity(scene.flight[2]), 1);
});

test('static starts at the picnic; disposal restores the print and removes all listeners', () => {
  const scene = fixture(false);
  assert.equal(scene.step.findIndex(pressed), 2);
  assert.equal(opacity(scene.oak[0]), 1);
  scene.seat[0].click();
  assert.ok(scene.seat.every(pressed));
  scene.end[0].click();
  scene.destroy();
  assert.equal(scene.root.getAttribute('data-rb-ready'), null);
  assert.ok(scene.buttons.every(el => el.disabled && !el.listeners.size));
  assert.ok(scene.seat.every(el => el.getAttribute('aria-pressed') === null));
  assert.ok(scene.seat.every(el => el.getAttribute('aria-hidden') === 'true'));
  assert.equal(scene.beam[0].attrs.d, 'M0 0');
  assert.ok(scene.end.every(el => el.getAttribute('data-rb-receive') === null));
  assert.ok(scene.copy.every(el => el.getAttribute('aria-hidden') === null));
  assert.deepEqual(scene.line.map(el => el.attrs.d), bridgeThreads(1).map(cord => cord.d));
  const print = scene.snapshot();
  scene.destroy();
  scene.paint(0.2);
  assert.deepEqual(scene.snapshot(), print);
  const mounted = mountRopeBridge(scene.root);
  assert.ok(scene.seat.every(el => !el.disabled && el.listeners.size === 1));
  scene.seat[1].click();
  assert.equal(scene.step.findIndex(pressed), 1);
  scene.seat[1].click();
  assert.equal(scene.step.findIndex(pressed), 2);
  mounted.destroy();
  assert.deepEqual(scene.snapshot(), print);
});
