import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterHoursChart, afterHoursFrame, afterHoursPrefix, mountAfterHours } from './after-hours.mjs';

const template = readFileSync(new URL('../components/AfterHours.astro', import.meta.url), 'utf8');

test('only the host loads styles and mounts; SVG fragments have stable per-copy IDs', () => {
  assert.doesNotMatch(template, /<script\b|<style\b|\.css\b|randomUUID|Math\.random|mountAfterHours/);
  assert.match(template, /afterHoursPrefix\(instance\)/);
  const names = [...template.matchAll(/\bid=\{id\('([^']+)'\)\}/g)].map(match => match[1]);
  assert.ok(names.includes('track') && names.includes('trail'));
  for (const [, name] of template.matchAll(/\{(?:ink|ref)\('([^']+)'\)\}/g)) {
    assert.ok(names.includes(name), `unresolved SVG reference: ${name}`);
  }
  const ids = instance => names.map(name => afterHoursPrefix(instance) + name);
  const original = ids();
  const copies = [undefined, 2, 'a b', 'a_20_b', '表 #2)'].flatMap(ids);
  assert.equal(new Set(copies).size, copies.length);
  for (const id of copies) assert.match(id, /^[A-Za-z][A-Za-z0-9_-]*$/);
  assert.deepEqual(ids(), original);
});

function numbers(value) {
  return value.match(/-?\d+(?:\.\d+)?/g).map(Number);
}

function near(actual, expected, tolerance = 0.005) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} not near ${expected}`);
}

function atRadius([x, y]) {
  return Math.hypot(x, y);
}

test('the first sweep rests exactly on the stop, then the dial opens at that same mark', () => {
  const start = afterHoursFrame(0);
  const first = afterHoursFrame(0.17);
  const second = afterHoursFrame(0.71);
  const last = afterHoursFrame(1);
  assert.deepEqual([start, first, second, last].map(f => f.phase), [0, 0, 1, 2]);
  assert.equal(start.track, first.track);
  assert.equal(start.stop, first.stop);
  assert.ok(numbers(start.hand)[0] < numbers(first.hand)[0]);
  const [angle, radius] = numbers(first.stop);
  assert.equal(numbers(first.hand)[0], angle);
  near(atRadius(numbers(first.trail).slice(-2)), radius);
  const circle = numbers(first.track);
  assert.deepEqual(circle.slice(0, 2), circle.slice(-2));
  assert.deepEqual(afterHoursFrame(0.125), afterHoursFrame(0.225));
  assert.deepEqual(afterHoursFrame(0.68), afterHoursFrame(0.745));
  assert.equal(numbers(second.stop)[0], angle);
  assert.ok(numbers(second.hand)[0] > angle + 720);
  assert.ok(numbers(second.world)[2] > numbers(first.world)[2]);
  assert.equal(last.track, second.track);
  assert.equal(last.trail, second.trail);
  assert.ok(numbers(last.world)[2] < numbers(first.world)[2] * 0.6);
  assert.equal(first.dusk, '0');
  assert.equal(last.dusk, '1');
  assert.deepEqual(last, afterHoursFrame(0.955));
  assert.deepEqual(last, afterHoursFrame(1.5));
  assert.deepEqual(start, afterHoursFrame(-1));
});

test('throughout the unrolling, the tip lands on the trail and never overtakes the rail', () => {
  for (let i = 0; i <= 200; i++) {
    const f = afterHoursFrame(i / 200);
    const [tx, ty, scale] = numbers(f.world);
    // Excluding the deliberately bleeding chain, case, lower rim and bow
    // stay inside the uniformly fitted SVG, regardless of the plate size.
    assert.ok(Math.abs(tx) + 250 * scale < 342);
    assert.ok(ty + 254 * scale < 335);
    assert.ok(ty - (316 * Math.cos(34 * Math.PI / 180) + 46) * scale > -365);
    const [mark, base] = numbers(f.stop);
    const [angle] = numbers(f.hand);
    const tip = 181 * numbers(f.blade)[0];
    const [x, y] = numbers(f.trail).slice(-2);
    near(x, tip * Math.cos(angle * Math.PI / 180));
    near(y, tip * Math.sin(angle * Math.PI / 180));
    assert.match(f.track, /^M[-.\d ]+(?:C[-.\d ]+)+$/);
    const track = numbers(f.track);
    assert.equal((track.length - 2) % 6, 0);
    // One full turn before the mark, so the pitch can be recovered without
    // knowing the easing function. Check every join, not just the last tip.
    const pitch = base - atRadius(track);
    let lastAngle = mark - 360;
    for (let k = 0; k < track.length; k += 6) {
      const r = Math.hypot(track[k], track[k + 1]);
      let bearing = Math.atan2(track[k + 1], track[k]) * 180 / Math.PI;
      while (bearing > lastAngle + 180) bearing -= 360;
      while (bearing < lastAngle - 0.01) bearing += 360;
      assert.ok(bearing - lastAngle < 23);
      near(r, base + pitch * (bearing - mark) / 360);
      assert.ok(r - 14 > 27 && r + 14 < 215, 'rail clears hub and bezel');
      lastAngle = bearing;
    }
    assert.ok(angle <= lastAngle + 0.01);
    near(tip, base + pitch * (angle - mark) / 360);
  }
  const chart = numbers(afterHoursChart());
  const expanded = numbers(afterHoursFrame(0.71).track);
  assert.deepEqual(chart.slice(0, 2), expanded.slice(0, 2));
  assert.ok(atRadius(chart.slice(-2)) > 2 * atRadius(expanded.slice(-2)));
});

// Minimal rooted DOM, deliberately without document, layout, timers or RAF.
function element(attrs = {}) {
  const clicks = new Set();
  return {
    attrs, clicks, disabled: true, writes: 0,
    setAttribute(name, value) { attrs[name] = value; this.writes++; },
    addEventListener(type, fn) { assert.equal(type, 'click'); clicks.add(fn); },
    removeEventListener(type, fn) { assert.equal(type, 'click'); clicks.delete(fn); },
    click() { if (!this.disabled) clicks.forEach(fn => fn()); },
  };
}

function plate() {
  const still = afterHoursFrame(0);
  const nodes = {};
  const attrs = { world: 'transform', track: 'd', trail: 'd', stop: 'transform', hand: 'transform', blade: 'transform', dusk: 'opacity' };
  for (const [name, attr] of Object.entries(attrs)) {
    nodes[`[data-ah-${name}]`] = element({ [attr]: still[name] });
  }
  const tags = [0, 1, 2].map(i => element({ 'aria-pressed': String(!i) }));
  const leaves = [0, 1, 2].map(i => element({ 'aria-hidden': String(!!i) }));
  const modes = new Set();
  const root = {
    ownerDocument: { documentElement: { classList: { contains: name => modes.has(name) } } },
    querySelector: selector => nodes[selector],
    querySelectorAll: selector => ({ '[data-ah-tag]': tags, '[data-ah-leaf]': leaves })[selector],
  };
  function check(p) {
    const f = afterHoursFrame(p);
    for (const [name, attr] of Object.entries(attrs)) {
      assert.equal(nodes[`[data-ah-${name}]`].attrs[attr], f[name], name);
    }
    tags.forEach((tag, i) => {
      assert.equal(tag.attrs['aria-pressed'], String(i === f.phase));
      assert.equal(leaves[i].attrs['aria-hidden'], String(i !== f.phase));
    });
  }
  const writes = () => [...Object.values(nodes), ...tags, ...leaves].reduce((sum, el) => sum + el.writes, 0);
  return { root, tags, check, writes, modes };
}

test('absolute seeks, reverse scrubbing and endpoint holds do not depend on frame history', () => {
  const { root, check, writes } = plate();
  const scene = mountAfterHours(root);
  for (const p of [0, 1, 0.84, 0.63, 0.29, 0, 0.071, 0.42, 0.94, 1, 0, 1]) {
    scene.paint(p);
    check(p);
    const count = writes();
    scene.paint(p);
    assert.equal(writes(), count);
  }
  scene.destroy();
});

test('tag selection survives host refreshes at the same anchor, not the next scroll', () => {
  const { root, tags, check } = plate();
  const { paint, destroy } = mountAfterHours(root);
  tags[1].click();
  paint(0);
  check(0.71);
  paint(0.44);
  check(0.44);
  tags[2].click();
  paint(0.44 + Number.EPSILON);
  check(1);
  tags[0].click();
  paint(0.44);
  check(0.17);
  paint(0.439);
  check(0.439);
  paint(1);
  tags[0].click();
  paint(1);
  check(0.17);
  paint(0.99);
  check(0.99);
  destroy();
});

test('a live directing switch reclaims an identical anchor; moving alone does not', () => {
  const { root, tags, check, modes, writes } = plate();
  modes.add('moving');
  const { paint, destroy } = mountAfterHours(root);
  paint(0.44);
  tags[2].click();
  paint(0.44);
  check(1);
  modes.add('directing');
  paint(0.44);
  check(0.44);
  const count = writes();
  tags[0].click();
  paint(0.44);
  assert.equal(writes(), count);
  // Even a one-ulp-scale seek across a caption cut must restore the right side.
  for (const cut of [0.27, 0.825]) {
    for (const p of [cut, cut - Number.EPSILON, cut, 1, 0, cut]) {
      paint(p);
      check(p);
    }
  }
  modes.delete('directing');
  tags[0].click();
  paint(0.825);
  check(0.17);
  paint(0.824);
  check(0.824);
  destroy();
});

test('the original stop stays on both curves on a reverse seek and a smaller SVG fit', () => {
  const svg = template.match(/<svg class="ah-art"[^>]+>/)[0];
  assert.match(svg, /preserveAspectRatio="xMidYMid meet"/);
  for (const [tag] of template.matchAll(/<svg\b[^>]*>/g)) {
    assert.doesNotMatch(tag, /(?:width|height)="\d+(?:px)?"/);
  }
  const [left, top, width, height] = numbers(svg.match(/viewBox="([^"]+)"/)[1]);
  const { root, check, modes } = plate();
  modes.add('directing');
  const { paint, destroy } = mountAfterHours(root);
  const part = name => root.querySelector(`[data-ah-${name}]`).attrs;
  const times = [0, 0.125, 0.17, 0.269, 0.31, 0.377, 0.493, 0.58, 0.71, 0.846, 1];
  for (const p of [...times, ...times.slice().reverse()]) {
    paint(p);
    check(p);
    const [tx, ty, zoom] = numbers(part('world').transform);
    const [angle, radius] = numbers(part('stop').transform);
    assert.equal(angle, -39);
    if (p <= 0.225) assert.equal(radius, 181);
    if (p >= 0.515) assert.equal(radius, 90);
    const rad = angle * Math.PI / 180;
    const mark = [radius * Math.cos(rad), radius * Math.sin(rad)];
    // The original mark is the 16th cubic endpoint, not the new path end.
    const joint = numbers(part('track').d).slice(16 * 6, 16 * 6 + 2);
    if (p >= 0.125) assert.deepEqual(numbers(part('trail').d).slice(11 * 6, 11 * 6 + 2), joint);
    // Model xMidYMid meet for the space *remaining* after captions. This
    // is a geometry check, not a browser layout measurement.
    for (const [w, h] of [[730, 720], [390, 505], [320, 188]]) {
      paint(p);
      const fit = Math.min(w / width, h / height);
      const project = ([x, y]) => [
        (w - fit * width) / 2 + fit * (tx + zoom * x - left),
        (h - fit * height) / 2 + fit * (ty + zoom * y - top),
      ];
      const [x, y] = project(mark);
      const [railX, railY] = project(joint);
      near(x, railX);
      near(y, railY);
      assert.ok(Math.min(x, w - x, y, h - y) > 32 * zoom * fit, 'entire marker fits');
    }
  }
  destroy();
});

test('roots are independent and teardown restores the static plate, even across remounts', () => {
  const a = plate();
  const b = plate();
  const one = mountAfterHours(a.root);
  const two = mountAfterHours(b.root);
  a.tags[2].click();
  b.check(0);
  two.paint(0.45);
  a.check(1);
  one.destroy();
  one.destroy();
  for (const tag of a.tags) {
    assert.equal(tag.clicks.size, 0);
    assert.equal(tag.disabled, true);
  }
  one.paint(0.5);
  a.check(0);
  b.check(0.45);
  const next = mountAfterHours(a.root);
  a.tags[1].click();
  a.check(0.71);
  next.destroy();
  two.destroy();
});
