import assert from 'node:assert/strict';
import test from 'node:test';
import { choicesAfter } from './next-letter.mjs';

test('ranks by count, keeps first-seen ties and returns unrounded shares', () => {
  assert.deepEqual(choicesAfter(['cat car can', 'can car cat car ca'], 'ca'), [
    { glyph: 'r', count: 3, share: 3 / 7 },
    { glyph: 't', count: 2, share: 2 / 7 },
    { glyph: 'n', count: 2, share: 2 / 7 },
  ]);
});

test('counts overlapping repeats and recovers from partial matches', () => {
  assert.deepEqual(choicesAfter(['aaaaab'], 'aaa'), [
    { glyph: 'a', count: 2, share: 2 / 3 },
    { glyph: 'b', count: 1, share: 1 / 3 },
  ]);
  assert.deepEqual(choicesAfter(['abababac!'], 'ababac'), [
    { glyph: '!', count: 1, share: 1 },
  ]);
});

test('reads supplementary code points in both prefix and successors', () => {
  assert.deepEqual(choicesAfter(['𠮷a😀𠮷a𠮷a😀'], '𠮷a'), [
    { glyph: '😀', count: 2, share: 2 / 3 },
    { glyph: '𠮷', count: 1, share: 1 / 3 },
  ]);
});

test('counts combining marks and spaces as individual code points', () => {
  assert.deepEqual(choicesAfter(['e\u0301e ', 'é!'], 'e'), [
    { glyph: '\u0301', count: 1, share: 0.5 },
    { glyph: ' ', count: 1, share: 0.5 },
  ]);
});

test('neither a partial prefix nor a pending successor crosses a line break', () => {
  const lines = ['a', '', 'b!', 'ab', 'x', 'ab\r\ny', 'a\nbz', 'ab?'];
  assert.deepEqual(choicesAfter(lines, 'ab'), [
    { glyph: '?', count: 1, share: 1 },
  ]);
});

test('returns no choices for empty input, absent prefixes or terminal matches', () => {
  assert.deepEqual(choicesAfter([], 'ab'), []);
  assert.deepEqual(choicesAfter(['', 'a', 'xyz', '', 'ab', 'cab'], 'ab'), []);
});

test('rejects an empty prefix', () => {
  assert.throws(() => choicesAfter(['abc'], ''), TypeError);
});

test('handles a long repeated prefix with many overlapping matches', () => {
  const prefix = 'a'.repeat(8192);
  const repeats = 7 * prefix.length;
  assert.deepEqual(choicesAfter([prefix.repeat(8) + '!'], prefix), [
    { glyph: 'a', count: repeats, share: repeats / (repeats + 1) },
    { glyph: '!', count: 1, share: 1 / (repeats + 1) },
  ]);
});

import { mountChoices } from './next-letter.mjs';

// Only the DOM surface used by the lesson. No document or window globals.
class TestElement {
  constructor(doc, tag) {
    this.ownerDocument = doc;
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attributes = new Map();
    this.clicks = new Set();
    this.hidden = false;
    this.text = '';
    this.replacements = 0;
  }

  get textContent() { return this.text + this.children.map((node) => node.textContent).join(''); }
  set textContent(value) { this.children = []; this.text = String(value); }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) {
    this.replacements++;
    this.text = '';
    this.children = nodes;
  }

  setAttribute(key, value) { this.attributes.set(key, String(value)); }
  getAttribute(key) { return this.attributes.get(key) ?? null; }
  hasAttribute(key) { return this.attributes.has(key); }
  removeAttribute(key) { this.attributes.delete(key); }
  toggleAttribute(key, on) {
    if (on) this.setAttribute(key, '');
    else this.removeAttribute(key);
  }

  querySelectorAll(selector) {
    assert.match(selector, /^\[data-[a-z-]+\]$/);
    const name = selector.slice(1, -1);
    const matches = [];
    for (const child of this.children) {
      if (child.hasAttribute(name)) matches.push(child);
      matches.push(...child.querySelectorAll(selector));
    }
    return matches;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  addEventListener(type, listener) { assert.equal(type, 'click'); this.clicks.add(listener); }
  removeEventListener(type, listener) { assert.equal(type, 'click'); this.clicks.delete(listener); }
  click() { for (const listener of this.clicks) listener(); }
}

function lesson(lines, prefixes) {
  const doc = { createElement: (tag) => new TestElement(doc, tag) };
  const root = doc.createElement('section');
  function add(parent, tag, attr, value = '') {
    const node = doc.createElement(tag);
    if (attr) node.setAttribute(attr, value);
    parent.append(node);
    return node;
  }
  const plate = add(add(root, 'figure'), 'div');
  const pick = add(plate, 'div', 'data-choice-panel');
  const buttons = prefixes.map((prefix) => {
    const button = add(pick, 'button', 'data-choice-prefix', prefix);
    button.setAttribute('aria-pressed', 'false');
    add(button, 'span').textContent = prefix === ' ' ? '␣' : prefix;
    return button;
  });
  const list = add(plate, 'ol');
  const rows = lines.map((line) => {
    const row = add(add(list, 'li'), 'span', 'data-choice-line');
    for (const glyph of line) add(row, 'span').textContent = glyph;
    return row;
  });
  const tally = add(plate, 'div', 'data-choice-panel');
  const output = add(tally, 'ul', 'data-choice-counts');
  output.setAttribute('data-empty', '没有后继字。');
  output.setAttribute('data-space', '空格');
  pick.hidden = tally.hidden = true;
  const active = () => buttons.filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.textContent);
  return { root, pick, buttons, rows, tally, output, active };
}

function marked(row, ink) {
  return row.children.flatMap((cell, i) => cell.hasAttribute(`data-${ink}`) ? [i] : []);
}

test('mount preserves the printed lines and distinguishes overlaps from terminal matches', () => {
  const lines = ['𠮷𠮷𠮷𠮷<', '', '𠮷𠮷', '𠮷𠮷&'];
  const { root, rows, buttons, active, output, pick, tally } = lesson(lines, ['𠮷𠮷', '<', 'x']);
  const { paint, destroy } = mountChoices(root);
  assert.equal(pick.hidden, false);
  assert.equal(tally.hidden, false);
  assert.deepEqual(active(), ['𠮷𠮷']);
  assert.deepEqual(rows.map((row) => row.textContent), lines);
  assert.deepEqual(marked(rows[0], 'underline'), [0, 1, 2, 3]);
  assert.deepEqual(marked(rows[0], 'circle'), [2, 3, 4]);
  assert.deepEqual(marked(rows[2], 'underline'), []);
  assert.deepEqual(marked(rows[3], 'circle'), [2]);
  assert.deepEqual(output.children.map((item) => item.textContent), ['𠮷× 2', '<× 1', '&× 1']);
  assert.equal(output.children[1].children[0].tagName, 'BDI');
  assert.deepEqual(marked(rows[0], 'trace'), [2]);
  paint(.32);
  assert.deepEqual(marked(rows[0], 'trace'), []);
  assert.deepEqual(marked(rows[3], 'trace'), [2]);
  paint(.1);
  assert.deepEqual(marked(rows[0], 'trace'), [3]);
  assert.equal(output.replacements, 1);
  buttons[1].click();
  assert.equal(output.textContent, '没有后继字。');
  for (const ink of ['circle', 'underline', 'trace']) assert.deepEqual(marked(rows[0], ink), []);
  destroy();
});

test('a click owns stationary frames; moving either way resumes the absolute scroll position', () => {
  const { root, buttons, active, rows, output } = lesson(['a1b2c3c4'], ['a', 'b', 'c']);
  const { paint, destroy } = mountChoices(root);
  buttons[1].click();
  paint(0);
  paint(-1);
  assert.deepEqual(active(), ['b']);
  paint(.2);
  assert.deepEqual(active(), ['a']);
  buttons[2].click();
  const writes = output.replacements;
  for (const t of [.2, .2, NaN, Infinity, undefined, .2]) paint(t);
  assert.deepEqual(active(), ['c']);
  assert.deepEqual(marked(rows[0], 'trace'), []);
  assert.equal(output.replacements, writes);
  paint(.21);
  assert.deepEqual(active(), ['a']);
  paint(1 / 3);
  assert.deepEqual(active(), ['b']);
  paint(2 / 3);
  assert.deepEqual(active(), ['c']);
  assert.deepEqual(marked(rows[0], 'trace'), [5]);
  paint(1);
  assert.deepEqual(marked(rows[0], 'trace'), [7]);
  buttons[0].click();
  paint(2);
  assert.deepEqual(active(), ['a']);
  paint(.99);
  assert.deepEqual(active(), ['c']);
  paint(.5);
  assert.deepEqual(active(), ['b']);
  paint(-2);
  assert.deepEqual(active(), ['a']);
  destroy();
});

test('all observed successors are printed, including spaces and dense tallies', () => {
  const lines = ['a1a2a3a4', 'a5a6a7a8', 'a9a a𠮷a0', 'bAbBbCbD'];
  const { root, buttons, output } = lesson(lines, ['a', 'b']);
  const { destroy } = mountChoices(root);
  assert.equal(output.getAttribute('data-density'), 'dense');
  assert.equal(output.children.length, 12);
  assert.equal(output.children[9].textContent, '␣× 1');
  assert.equal(output.children[9].children[0].title, '空格');
  buttons[1].click();
  assert.equal(output.getAttribute('data-density'), 'compact');
  assert.deepEqual(output.children.map((item) => item.textContent), ['A× 1', 'B× 1', 'C× 1', 'D× 1']);
  destroy();
});

test('multiple roots, replacement mounts and stale controllers stay isolated', () => {
  const a = lesson(['ababa!'], ['aba', 'b']);
  const b = lesson(['xy'], ['x', 'y']);
  const stale = mountChoices(a.root);
  const other = mountChoices(b.root);
  stale.paint(1);
  assert.deepEqual(b.active(), ['x']);
  const live = mountChoices(a.root);
  assert.deepEqual(a.active(), ['aba']);
  assert.deepEqual(marked(a.rows[0], 'circle'), [3, 5]);
  assert.deepEqual(marked(a.rows[0], 'underline'), [0, 1, 2, 3, 4]);
  stale.paint(.9);
  stale.destroy();
  assert.deepEqual(a.active(), ['aba']);
  assert.deepEqual(a.buttons.map((button) => button.clicks.size), [1, 1]);
  live.paint(1);
  live.destroy();
  live.destroy();
  live.paint(0);
  a.buttons[0].click();
  assert.deepEqual(a.active(), []);
  assert.equal(a.pick.hidden, true);
  assert.equal(a.tally.hidden, true);
  assert.equal(a.output.children.length, 0);
  assert.equal(a.output.hasAttribute('data-density'), false);
  assert.equal(a.rows[0].textContent, 'ababa!');
  assert.deepEqual(a.buttons.map((button) => button.clicks.size), [0, 0]);
  for (const ink of ['circle', 'underline', 'trace']) assert.deepEqual(marked(a.rows[0], ink), []);
  b.buttons[1].click();
  assert.deepEqual(b.active(), ['y']);
  other.destroy();
});

test('no keys leave the fallback alone; a single key with no lines uses the supplied language', () => {
  const fallback = lesson(['xyz'], []);
  const inert = mountChoices(fallback.root);
  inert.paint(.5);
  inert.destroy();
  assert.equal(fallback.pick.hidden, true);
  assert.equal(fallback.tally.hidden, true);
  assert.equal(fallback.rows[0].textContent, 'xyz');
  const single = lesson([], ['字']);
  single.output.setAttribute('data-empty', 'No following glyph.');
  const { paint, destroy } = mountChoices(single.root);
  paint(1);
  assert.deepEqual(single.active(), ['字']);
  assert.equal(single.output.textContent, 'No following glyph.');
  destroy();
});

test('uses the raw prefix, not its display label, and aligns ink after partial matches', () => {
  const { root, rows, buttons, output } = lesson(
    [' x x', 'abababac!', 'e\u0301?', 'é!'], [' ', 'ababac', 'e\u0301'],
  );
  const { destroy } = mountChoices(root);
  assert.equal(buttons[0].textContent, '␣');
  assert.equal(output.textContent, 'x× 2');
  assert.deepEqual(marked(rows[0], 'circle'), [1, 3]);
  buttons[1].click();
  assert.deepEqual(marked(rows[1], 'underline'), [2, 3, 4, 5, 6, 7]);
  assert.deepEqual(marked(rows[1], 'circle'), [8]);
  assert.equal(output.textContent, '!× 1');
  buttons[2].click();
  assert.deepEqual(marked(rows[2], 'underline'), [0, 1]);
  assert.deepEqual(marked(rows[3], 'circle'), []);
  assert.equal(output.textContent, '?× 1');
  destroy();
});
