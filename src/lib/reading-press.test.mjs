import assert from 'node:assert/strict';
import test from 'node:test';
import { mountReadingPress } from './reading-press.mjs';

// The server has typeset the sheets before the controller sees them. Keep the
// fixture local so the module is also imported without window or document.
class Part {
  constructor() {
    this.attributes = new Map();
    this.listeners = new Set();
    this.children = new Map();
    this.writes = 0;
    this.concealed = false;
  }

  querySelectorAll(selector) {
    assert.ok(this.children.has(selector), `Unexpected selector: ${selector}`);
    return this.children.get(selector).slice();
  }
  get hidden() { return this.concealed; }
  set hidden(value) { this.writes++; this.concealed = value; }
  setAttribute(key, value) { this.writes++; this.attributes.set(key, String(value)); }
  getAttribute(key) { return this.attributes.get(key) ?? null; }
  removeAttribute(key) { this.writes++; this.attributes.delete(key); }
  addEventListener(type, handler) { assert.equal(type, 'click'); this.listeners.add(handler); }
  removeEventListener(type, handler) { assert.equal(type, 'click'); this.listeners.delete(handler); }
  click() { if (!this.disabled) for (const handler of this.listeners) handler(); }
}

function fixture() {
  const root = new Part();
  const styles = new Map();
  root.style = { setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k),getPropertyValue:k=>styles.get(k) };
  function buttons(length, initial) {
    return Array.from({ length }, (_, i) => {
      const button = new Part();
      button.disabled = true;
      button.setAttribute('aria-pressed', String(i === initial));
      return button;
    });
  }
  const prompts = buttons(8, 0);
  const seeds = buttons(3, 2);
  const rows = prompts.map((_, i) => seeds.map((_, j) => {
    const row = new Part();
    row.hidden = i !== 0 || j !== 2;
    row.textContent = `${i}${j}`.repeat(8);
    return row;
  }));
  const prints = rows.map((takes, i) => {
    const print = new Part();
    print.hidden = i !== 0;
    print.children.set('[data-read-row]', takes);
    return print;
  });
  root.children.set('button.read-prompt', prompts);
  root.children.set('button.read-seed', seeds);
  root.children.set('[data-read-print]', prints);
  const all = [...prompts, ...seeds];
  const writes = () => [root, ...all, ...prints, ...rows.flat()].reduce((sum, el) => sum + el.writes, 0);
  return { root, prompts, seeds, all, rows, prints, writes };
}

function check(book, word, seed) {
  const { prompts, seeds, prints, rows } = book;
  prompts.forEach((button, i) => assert.equal(button.getAttribute('aria-pressed'), String(i === word)));
  seeds.forEach((button, j) => assert.equal(button.getAttribute('aria-pressed'), String(j === seed)));
  prints.forEach((print, i) => assert.equal(print.hidden, i !== word));
  rows.forEach((takes, i) => takes.forEach((take, j) => {
    assert.equal(take.hidden, i !== word || j !== seed, `Unexpected visibility at ${i},${j}`);
  }));
}

test('eight equal holds, exact cuts, endpoints and backwards seeks use the third seed', () => {
  const book = fixture();
  const { paint, destroy } = mountReadingPress(book.root);
  assert.ok(book.all.every((button) => !button.disabled && button.listeners.size === 1));
  assert.equal(book.root.getAttribute('data-read-ready'), '');
  check(book, 0, 2);
  for (let i = 0; i < 8; i++) {
    paint(i / 8);
    check(book, i, 2);
    const before = book.writes();
    paint((i + .5) / 8);
    paint((i + 1) / 8 - Number.EPSILON);
    assert.equal(book.writes(), before);
  }
  paint(1);
  check(book, 7, 2);
  for (let i = 7; i >= 0; i--) {
    paint(i / 8);
    check(book, i, 2);
  }
  paint(.96);
  paint(.13);
  check(book, 1, 2);
  destroy();
});

test('each control keeps the other axis, including all 24 manual results', () => {
  const book = fixture();
  const { paint, destroy } = mountReadingPress(book.root);
  for (let j = 0; j < 3; j++) {
    book.seeds[j].click();
    check(book, j === 0 ? 0 : 7, j);
    for (let i = 0; i < 8; i++) {
      book.prompts[i].click();
      paint(0);
      check(book, i, j);
      assert.equal(book.rows[i][j].textContent, `${i}${j}`.repeat(8));
    }
  }
  const before = book.writes();
  book.seeds[2].click();
  book.prompts[7].click();
  assert.equal(book.writes(), before);
  destroy();
});

test('frozen frames keep the manual proof; even within one hold motion retakes both axes', () => {
  const book = fixture();
  const { paint, destroy } = mountReadingPress(book.root);
  paint(.42);
  book.seeds[1].click();
  book.prompts[6].click();
  const before = book.writes();
  for (const t of [.42, .42, NaN, Infinity, -Infinity, '0.6', null, undefined, .42]) paint(t);
  assert.equal(book.writes(), before);
  check(book, 6, 1);
  paint(.421);
  check(book, 3, 2);
  book.seeds[0].click();
  paint(.42);
  check(book, 3, 2);
  paint(-2);
  check(book, 0, 2);
  book.prompts[4].click();
  paint(0);
  check(book, 4, 2);
  paint(3);
  check(book, 7, 2);
  book.seeds[1].click();
  paint(1);
  check(book, 7, 1);
  paint(.99);
  check(book, 7, 2);
  destroy();
});

test('selection never reconstructs, trims or interprets the typeset code points', () => {
  const book = fixture();
  const text = ' 𠮷  ↵~、。<&>e\u0301😀? ';
  assert.equal(Array.from(text).length, 16);
  const sample = book.rows[5][0];
  Object.defineProperty(sample, 'textContent', { value: text, writable: false });
  const { paint, destroy } = mountReadingPress(book.root);
  book.prompts[5].click();
  book.seeds[0].click();
  check(book, 5, 0);
  paint(1);
  paint(5 / 8);
  book.seeds[0].click();
  check(book, 5, 0);
  assert.equal(book.rows[5][0], sample);
  assert.equal(sample.textContent, text);
  destroy();
});

test('replacement mounts release listeners; stale handles cannot change either book', () => {
  const a = fixture();
  const b = fixture();
  const old = mountReadingPress(a.root);
  const other = mountReadingPress(b.root);
  old.paint(1);
  a.seeds[1].click();
  other.paint(.25);
  const live = mountReadingPress(a.root);
  old.paint(.5);
  old.destroy();
  check(a, 0, 2);
  check(b, 2, 2);
  assert.ok(a.all.every((button) => button.listeners.size === 1));
  live.paint(.76);
  a.seeds[0].click();
  check(a, 6, 0);
  const [queued] = a.prompts[3].listeners;
  live.destroy();
  const after = a.writes();
  queued();
  live.destroy();
  live.paint(.5);
  a.prompts[1].click();
  assert.equal(a.writes(), after);
  check(a, 0, 2);
  assert.ok(a.all.every((button) => button.disabled && button.listeners.size === 0));
  assert.equal(a.root.getAttribute('data-read-ready'), null);
  b.seeds[1].click();
  check(b, 2, 1);
  other.destroy();
});

test('an incomplete fragment keeps its static print and receives no partial bindings', () => {
  const book = fixture();
  book.rows[7].pop();
  const before = book.writes();
  const { paint, destroy } = mountReadingPress(book.root);
  paint(1);
  destroy();
  assert.equal(book.writes(), before);
  assert.equal(book.rows[0][2].hidden, false);
  assert.ok(book.all.every((button) => button.disabled && !button.listeners.size));
});

test('ink wash follows absolute position through user input, reversal and detach',()=>{
  const b=fixture(), sheet=mountReadingPress(b.root);
  const wash=()=>b.root.style.getPropertyValue('--rp-wash');
  sheet.paint(.505);
  const wet=wash();
  assert.ok(Number(wet)>0 && Number(wet)<1);
  b.seeds[0].click();
  assert.equal(b.root.getAttribute('data-read-hand'),'');
  sheet.paint(.72);
  assert.equal(wash(),'0');
  assert.equal(b.root.getAttribute('data-read-hand'),null);
  sheet.paint(.505);
  assert.equal(wash(),wet);
  sheet.destroy();
  assert.equal(wash(),undefined);
});
