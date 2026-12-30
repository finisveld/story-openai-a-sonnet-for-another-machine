import test from 'node:test';
import assert from 'node:assert/strict';
import { mountNightDesk, nightDeskCell, nightDeskFrame } from './night-desk.mjs';

const sizes = [12, 7, 12];
const frame = t => nightDeskFrame(t, sizes, false);

function xy(part) {
  // Local coordinates before the common, final tilt of the posted bundle.
  const match = /translate\(([-.\d]+) ([-.\d]+)\)/.exec(part.transform);
  assert.ok(match, part.transform);
  return match.slice(1).map(Number);
}

test('both full measures fit the paper; even a single final mark owns the proof cell', () => {
  for (const [en, limit] of [[true, 22], [false, 12]]) {
    for (let length = 1; length <= limit; length++) {
      for (const line of [0, 1, 2]) {
        const centers = Array.from({ length }, (_, i) => nightDeskCell(en, line, i, length));
        assert.ok(centers[0] >= 145 && centers.at(-1) <= 565);
        centers.slice(1).forEach((x, i) => assert.ok(x - centers[i] >= (en ? 19 : 35)));
        if (line !== 2) continue;
        assert.equal(centers.at(-1), 565);
        if (length > 1) assert.ok(565 - centers.at(-2) >= 40);
      }
    }
  }
});

test('rest positions, delayed strike, and endpoint holds do not depend on frame rate', () => {
  assert.deepEqual(frame(0), frame(0.001));
  assert.deepEqual(frame(1), frame(0.999));
  assert.deepEqual(frame(0.18).counts, [12, 0, 0]);
  assert.deepEqual(frame(0.425).counts, [12, 7, 0]);
  assert.deepEqual(frame(0.64).counts, [12, 7, 11]);
  assert.deepEqual(frame(0.666).counts, [12, 7, 11]);
  assert.deepEqual(frame(0.667).counts, sizes);
  assert.equal(frame(0.667).parts.lens.opacity, 0);
  assert.equal(frame(0.75).parts.lens.opacity, 1);
  assert.deepEqual(xy(frame(0.75).parts.lens), [121 + 565, 324 + 49]);
  assert.deepEqual(nightDeskFrame(0.65, [1, 1, 1], true).counts, [1, 1, 0]);
  assert.deepEqual(nightDeskFrame(0.67, [1, 1, 1], true).counts, [1, 1, 1]);
  assert.deepEqual([0, 0.25, 0.495, 0.84].map(t => frame(t).stop), [0, 1, 2, 3]);
  assert.equal(frame(1).page, 2);
});

test('only the two received tapes cross the lip, sharing one tilt and displacement', () => {
  const early = frame(0.18).parts;
  assert.ok(xy(early.reply)[1] > early.aperture.height);
  assert.ok(xy(early.third)[1] > early.aperture.height);
  const gathered = frame(0.84).parts;
  assert.ok(xy(gathered.third)[1] + 98 < xy(gathered.front)[1]);
  const inserted = frame(0.92).parts;
  const posted = frame(1).parts;
  for (const part of [gathered, inserted, posted]) {
    const [left, lip] = xy(part.front);
    assert.deepEqual(part.front, part.back);
    assert.deepEqual(part.reply, gathered.reply);
    assert.ok(xy(part.reply)[1] + 98 < lip);
    const gap = xy(part.third)[1] - xy(part.first)[1];
    assert.ok(gap > 65 && gap < 98, 'overlap without covering the first timestamp');
    for (const key of ['first', 'third']) {
      const [x, y] = xy(part[key]);
      assert.ok(x > left && x + 620 < left + 664);
      assert.equal(part[key].transform.split(' translate')[0], part.front.transform.split(' translate')[0]);
      if (part !== gathered) {
        assert.ok(y < lip && y + 98 > lip + (x - left) * 73 / 332);
        assert.equal(y - lip, xy(inserted[key])[1] - xy(inserted.front)[1]);
      }
    }
  }
  assert.ok(xy(posted.front)[1] < xy(inserted.front)[1]);
  assert.equal(inserted.pin.opacity, 0);
  assert.equal(posted.pin.opacity, 1);
});

test('all impressions advance monotonically and all transforms remain finite', () => {
  const lengths = [22, 22, 22];
  let previous = [0, 0, 0];
  for (let i = 0; i <= 1000; i++) {
    const { parts, counts } = nightDeskFrame(i / 1000, lengths, true);
    assert.doesNotMatch(JSON.stringify(parts), /NaN|Infinity|:null/);
    counts.forEach((n, line) => {
      assert.ok(Number.isInteger(n) && n >= previous[line] && n <= lengths[line]);
      if (line && n > 0) assert.equal(counts[line - 1], lengths[line - 1]);
    });
    previous = counts;
  }
  assert.deepEqual(previous, lengths);
});

// Small DOM double: the static plate starts fully inked and controls disabled.
class Element {
  listeners = new Set();
  constructor(attributes = {}) {
    this.attrs = new Map();
    for (const [k, v] of Object.entries(attributes)) this.setAttribute(k, v);
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  removeAttribute(k) { this.attrs.delete(k); }
  addEventListener(type, fn) { assert.equal(type, 'click'); this.listeners.add(fn); }
  removeEventListener(type, fn) { assert.equal(type, 'click'); this.listeners.delete(fn); }
  click(init = {}) {
    if (!this.ownerSVGElement) assert.equal(this.disabled, false);
    for (const fn of this.listeners) fn({ detail: 0, ...init, currentTarget: this });
  }
}

function fixture() {
  const nodes = n => Array.from({ length: n }, () => new Element());
  const root = new Element({ lang: 'zh' });
  const parts = Object.entries(frame(1).parts).map(([key, attrs]) => new Element({ 'data-nd-part': key, ...attrs }));
  const pages = nodes(3), times = nodes(4), buttons = nodes(3), advance = new Element();
  const ink = sizes.map(nodes);
  const controls = [...buttons, advance];
  controls.forEach(node => { node.disabled = true; });

  // Stand in for the browser's front-to-back list, not a second SVG renderer.
  const plate = new Element();
  const shape = attrs => Object.assign(new Element(attrs), { ownerSVGElement: plate });
  const paper = sizes.map((_, i) => shape({ 'data-nd-paper': i }));
  const cover = shape();
  let under;
  root.ownerDocument = {
    elementsFromPoint(x, y) {
      assert.ok(under, 'only pointer clicks on advance should hit-test');
      assert.deepEqual([x, y], [164.5, 271]);
      return [advance, ...under, plate, root];
    },
  };
  function tap(...stack) {
    under = stack;
    advance.click({ detail: 1, clientX: 164.5, clientY: 271 });
    under = undefined;
  }
  const groups = new Map([
    ['[data-nd-paper]', [paper[1], paper[0], paper[2]]],
    ['[data-nd-part]', parts], ['[data-nd-page]', pages], ['[data-nd-time]', times],
    ['[data-nd-read]', buttons], ['[data-nd-advance]', [advance]],
    ...ink.map((line, i) => [`[data-nd-ink="${i}"]`, line]),
  ]);
  root.querySelectorAll = selector => groups.get(selector);
  root.querySelector = selector => groups.get(selector)[0];
  const snapshot = () => [root, ...Array.from(groups.values()).flat()].map(node => [Object.fromEntries(node.attrs), node.disabled]);
  function check(t) {
    const expected = frame(t);
    pages.forEach((node, i) => assert.equal(node.getAttribute('aria-hidden'), String(i !== expected.page)));
    times.forEach((node, i) => assert.equal(node.getAttribute('aria-hidden'), String(i !== expected.stop)));
    buttons.forEach((node, i) => assert.equal(node.getAttribute('aria-pressed'), String(i === expected.page)));
    ink.forEach((line, i) => line.forEach((node, j) => {
      assert.equal(node.getAttribute('visibility'), j < expected.counts[i] ? null : 'hidden');
    }));
    for (const node of parts) {
      const key = node.getAttribute('data-nd-part');
      for (const [attr, value] of Object.entries(expected.parts[key])) assert.equal(node.getAttribute(attr), String(value));
    }
  }
  return { root, snapshot, check, targets: [...controls, ...paper], buttons, advance, paper, cover, tap };
}

test('direct seeks through the proof and pocket reverse exactly, including hidden glyphs', () => {
  const dom = fixture();
  const desk = mountNightDesk(dom.root);
  dom.check(1);
  const positions = [0, 0.081, 0.24, 0.36, 0.495, 0.55, 0.64, 0.667, 0.7, 0.78, 0.85, 0.946, 1];
  const forward = positions.map(t => {
    desk.paint(t);
    dom.check(t);
    return dom.snapshot();
  });
  for (let i = positions.length - 1; i >= 0; i--) {
    desk.paint(positions[i]);
    assert.deepEqual(dom.snapshot(), forward[i]);
  }
  desk.paint(12);
  assert.deepEqual(dom.snapshot(), forward.at(-1));
  desk.paint(-0.5);
  assert.deepEqual(dom.snapshot(), forward[0]);
  desk.destroy();
});

test('manual rests survive the same host sample but yield to either scroll direction', () => {
  const dom = fixture();
  const desk = mountNightDesk(dom.root);
  desk.paint(0.12);
  dom.buttons[1].click();
  desk.paint(0.12);
  dom.check(0.425);
  dom.advance.click();
  dom.check(0.755);
  dom.advance.click();
  dom.check(1);
  dom.advance.click();
  dom.check(0.18);
  dom.buttons[2].click();
  desk.paint(0.12);
  dom.check(0.755);
  desk.paint(0.119);
  dom.check(0.119);
  dom.buttons[0].click();
  desk.paint(0.89);
  dom.check(0.89);
  desk.destroy();
});

test('each exposed face recalls exactly its log entry, independent of SVG order', () => {
  const dom = fixture();
  const desk = mountNightDesk(dom.root);
  const other = fixture();
  for (const [line, rest] of [0.18, 0.425, 0.755].entries()) {
    dom.buttons[line].click();
    const fromLog = dom.snapshot();
    desk.paint(0.75);
    dom.tap(other.paper[(line + 1) % 3], dom.paper[line]);
    desk.paint(0.75);
    dom.check(rest);
    assert.deepEqual(dom.snapshot(), fromLog);
    desk.paint(0.74);
    dom.check(0.74);
    dom.paper[line].click({ detail: 1 }); // beyond the inset advance overlay
    assert.deepEqual(dom.snapshot(), fromLog);
    desk.paint(0.76);
    dom.check(0.76);
  }
  desk.destroy();
});

test('top paper wins; blank stock, solid covers and empty space never pick through', () => {
  const dom = fixture();
  const desk = mountNightDesk(dom.root);
  const [first, reply, third] = dom.paper;
  desk.paint(0.85);
  dom.tap(third, first);
  dom.check(0.755);
  dom.tap(dom.cover, third); // glass over the proof: ordinary advance to dispatch
  dom.check(1);
  dom.tap(dom.cover, third, first); // envelope lip: wrap, not third
  dom.check(0.18);
  dom.tap(dom.cover, first); // carriage
  dom.check(0.425);
  dom.tap(); // no painted surface in this plate
  dom.check(0.755);

  desk.paint(0.54);
  dom.tap(third, reply); // blank third tape is already physically in front
  dom.check(1);
  desk.paint(0);
  first.click({ detail: 1 }); // unprinted edge outside the button: no action
  dom.check(0);
  dom.tap(first);
  dom.check(0.425);
  desk.paint(0.08);
  dom.tap(first); // after the first impressions it can be reread
  dom.check(0.18);
  dom.advance.click(); // keyboard activation does not inspect the drawing
  dom.check(0.425);
  desk.destroy();
});

test('destroy restores the printed plate, releases clicks and makes stale paints inert', () => {
  const dom = fixture();
  const original = dom.snapshot();
  const first = mountNightDesk(dom.root);
  first.paint(0.32);
  first.destroy();
  first.destroy();
  first.paint(0);
  assert.deepEqual(dom.snapshot(), original);
  for (const node of dom.targets) assert.equal(node.listeners.size, 0);
  const next = mountNightDesk(dom.root);
  for (const node of dom.targets) assert.equal(node.listeners.size, 1);
  dom.advance.click();
  first.paint(0.49);
  dom.check(0.18);
  next.destroy();
  assert.deepEqual(dom.snapshot(), original);
});
