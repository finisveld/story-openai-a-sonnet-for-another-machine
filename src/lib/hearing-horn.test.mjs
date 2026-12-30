import test from 'node:test';
import assert from 'node:assert/strict';
import { mountHearingHorn } from './hearing-horn.mjs';

// No globals or rendering engine. Keep the same string conversions and listener
// identity rules that matter to this scene, including disabled native buttons.
function element() {
  const attrs = {};
  const clicks = new Set();
  return {
    attrs, clicks,
    setAttribute(key, value) { attrs[key] = String(value); },
    removeAttribute(key) { delete attrs[key]; },
    addEventListener(event, fn) {
      assert.equal(event, 'click');
      clicks.add(fn);
    },
    removeEventListener(event, fn) {
      assert.equal(event, 'click');
      clicks.delete(fn);
    },
    click() {
      if (!('disabled' in attrs)) for (const fn of clicks) fn();
    },
  };
}

function fixture() {
  const list = n => Array.from({ length: n }, element);
  const parts = {
    stop: list(3), needle: list(1), text: list(3), pin: list(3), grain: list(84),
    sleeve: list(1), glints: list(1), lower: list(1), upper: list(1), dust: list(1),
  };
  const controls = [...parts.stop, ...parts.needle];
  for (const button of controls) button.setAttribute('disabled', '');
  const selectors = new Map(Object.entries(parts).map(([key, nodes]) => [`[data-hh-${key}]`, nodes]));
  const root = {
    ...element(),
    querySelectorAll(selector) { return selectors.get(selector); },
    querySelector(selector) { return selectors.get(selector)[0]; },
  };
  const first = key => parts[key][0].attrs;
  const snapshot = () => JSON.stringify([root.attrs, ...Object.values(parts).flat().map(node => node.attrs)]);
  function selection(n) {
    assert.equal(first('needle')['aria-pressed'], String(n === 1));
    for (let i = 0; i < 3; ++i) {
      assert.equal(parts.stop[i].attrs['aria-pressed'], String(i === n));
      assert.equal(parts.text[i].attrs['aria-hidden'], String(i !== n));
      assert.equal(parts.pin[i].attrs.visibility, i === n ? 'visible' : 'hidden');
    }
  }
  return { ...mountHearingHorn(root), ...parts, controls, root, first, selection, snapshot };
}

test('the three rest positions expose the grooves, break, then a continuous section', () => {
  const { paint, selection, first, grain } = fixture();
  selection(0);
  const closed = first('sleeve').transform;
  assert.equal(first('lower').opacity, '0');
  assert.equal(first('upper').opacity, '0');
  assert.equal(first('dust').opacity, '0');
  paint(0.5);
  selection(1);
  assert.equal(first('sleeve').transform, 'translate(0 -56)');
  assert.notEqual(first('sleeve').transform, closed);
  assert.equal(first('lower')['stroke-dashoffset'], '0');
  assert.equal(first('upper').opacity, '0');
  assert.equal(first('dust').opacity, '0');
  paint(0.7);
  selection(2);
  assert.equal(first('sleeve').transform, closed);
  assert.ok(Number(first('upper')['stroke-dashoffset']) > 0);
  assert.ok(Number(first('upper')['stroke-dashoffset']) < 1);
  assert.equal(first('dust').opacity, '0');
  paint(1);
  assert.equal(first('upper')['stroke-dashoffset'], '0');
  assert.equal(first('dust').opacity, '1');
  assert.ok(grain.every(node => Number(node.attrs.opacity) > 0));
  assert.equal(new Set(grain.map(node => node.attrs.transform)).size, grain.length);
});

test('needle clicks reach the same full frames as the gap and return stops', () => {
  const { needle: [needle], stop, selection, paint, snapshot } = fixture();
  const reference = fixture();
  for (const index of [1, 2, 1]) {
    needle.click();
    paint(0); // A remeasurement must not undo the click.
    selection(index);
    reference.stop[index].click();
    assert.equal(snapshot(), reference.snapshot());
  }

  // The host still measures the gap, but a brass stop can override it.
  paint(0.5);
  for (const index of [0, 1, 2]) {
    stop[index].click();
    selection(index);
    needle.click();
    paint(0.5);
    selection(index === 1 ? 2 : 1);
  }
  paint(0.8);
  selection(2);
  needle.click();
  selection(1);
  paint(0.79);
  selection(2);
});

test('needle follows the visible phase on both sides of each caption change', () => {
  const { paint, needle: [needle], selection, first } = fixture();
  for (const [t, visible, target] of [
    [0.30999, 0, 1], [0.31, 1, 2], [0.663, 2, 1], [0.66299, 1, 2],
  ]) {
    paint(t);
    selection(visible);
    needle.click();
    paint(t + Number.EPSILON);
    selection(target);
    assert.equal(first('sleeve').transform, target === 1 ? 'translate(0 -56)' : 'translate(0 0)');
    assert.equal(first('dust').opacity, target === 1 ? '0' : '1');
  }
});

test('repainting a measured position preserves the manual stop until travel resumes either way', () => {
  const { paint, selection, stop, snapshot } = fixture();
  stop[2].click();
  paint(0);
  selection(2);
  const last = snapshot();
  paint(0.25);
  selection(0);
  stop[1].click();
  selection(1);
  stop[2].click();
  paint(0.25);
  paint(0.25 + Number.EPSILON);
  assert.equal(snapshot(), last);
  paint(0.26);
  selection(0);
  paint(0.5);
  stop[0].click();
  paint(0.5);
  selection(0);
  paint(0.499);
  selection(1);
});

test('arbitrary seeks, reverse scrubs and out-of-range frames reproduce the complete plate', () => {
  const { paint, snapshot } = fixture();
  const frames = [0, 0.154, 0.29, 0.349, 0.41, 0.59, 0.663, 0.734, 0.791, 0.89, 0.952, 1];
  const expected = frames.map(t => { paint(t); return snapshot(); });
  paint(1.2);
  assert.equal(snapshot(), expected.at(-1));
  for (const index of [0, 10, 6, 3, 11, 2, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]) {
    paint(frames[index]);
    assert.equal(snapshot(), expected[index], `t=${frames[index]}`);
  }
  paint(0.83);
  paint(-0.2);
  assert.equal(snapshot(), expected[0]);
});

test('the plume stays within the viewBox and leaves the bell towards the upper left', () => {
  const { paint, grain } = fixture();
  let outside = 0;
  for (let frame = 74; frame <= 100; ++frame) {
    paint(frame / 100);
    for (const node of grain) {
      const [, x, y] = /^translate\(([\d.-]+) ([\d.-]+)\)$/.exec(node.attrs.transform);
      assert.ok(x >= 10 && x <= 1030 && y >= 11 && y <= 885);
      if (frame === 100 && x < 100 && y < 220) ++outside;
    }
  }
  assert.ok(outside >= 10);
});

test('instances are independent; destroy is idempotent and leaves no callbacks on remount', () => {
  const a = fixture();
  const b = fixture();
  a.needle[0].click();
  a.selection(1);
  b.selection(0);
  a.destroy();
  a.destroy();
  assert.ok(a.controls.every(button => button.clicks.size === 0 && 'disabled' in button.attrs));
  assert.ok(!('data-hh-ready' in a.root.attrs));
  const still = a.snapshot();
  a.paint(1);
  a.needle[0].click();
  a.stop[2].click();
  assert.equal(a.snapshot(), still);
  const remount = mountHearingHorn(a.root);
  a.selection(0);
  assert.ok(a.controls.every(button => button.clicks.size === 1));
  a.needle[0].click();
  a.selection(1);
  a.stop[2].click();
  a.selection(2);
  b.stop[1].click();
  b.selection(1);
  remount.destroy();
  b.destroy();
});
