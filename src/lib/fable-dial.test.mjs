import test from 'node:test';
import assert from 'node:assert/strict';
import { mountFableDial } from './fable-dial.mjs';

// No window, document, layout, timers or synthetic scroll events.
function element() {
  const attrs = {};
  const clicks = new Set();
  return {
    attrs, clicks, dataset: {},
    getAttribute: key => attrs[key] ?? null,
    setAttribute(key, value) { attrs[key] = String(value); },
    removeAttribute(key) { delete attrs[key]; },
    addEventListener(type, fn) { assert.equal(type, 'click'); clicks.add(fn); },
    removeEventListener(type, fn) { assert.equal(type, 'click'); clicks.delete(fn); },
    click() { for (const fn of clicks) fn({ currentTarget: this }); },
  };
}

function fixture() {
  const root = element();
  const cells = Array.from({ length: 8 }, (_, i) => {
    const cell = element();
    const glyph = element();
    glyph.setAttribute('href', i % 2 ? '#FableDial-zh-quill' : '#FableDial-zh-book');
    cell.querySelector = selector => selector === 'use' ? glyph : null;
    cell.dataset.signal = `${i % 2 ? '写' : '读'} · 信笺 ${1 + Math.floor(i / 2)}`;
    cell.disabled = true;
    return cell;
  });
  const chapters = Array.from({ length: 3 }, element);
  const papers = Array.from({ length: 4 }, element);
  const scripts = Array.from({ length: 4 }, element);
  const singles = ['ordinal', 'signal', 'icon', 'wheel', 'rope', 'pendulum', 'pen', 'hub'];
  const nodes = Object.fromEntries(singles.map(key => [key, element()]));
  nodes.hub.disabled = true;
  const groups = { beat: cells, chapter: chapters, paper: papers, script: scripts };
  const key = selector => /^\[data-fd-([a-z]+)\]$/.exec(selector)[1];
  root.querySelector = selector => nodes[key(selector)];
  root.querySelectorAll = selector => groups[key(selector)];

  function snapshot() {
    return {
      cells: cells.map(cell => [cell.dataset.state, cell.attrs['aria-pressed'], cell.disabled]),
      chapters: chapters.map(page => page.attrs['aria-hidden']),
      papers: papers.map((paper, i) => [{ ...paper.attrs }, { ...scripts[i].attrs }]),
      parts: singles.map(name => [nodes[name].textContent, { ...nodes[name].attrs }]),
    };
  }
  return { root, cells, chapters, papers, scripts, nodes, snapshot };
}

function checkBeat(f, n, changing = false) {
  const { cells, chapters, papers, nodes } = f;
  assert.deepEqual(cells.map(c => c.dataset.state), [
    ...Array(n - 1).fill('past'), 'now', ...Array(8 - n).fill('waiting'),
  ]);
  assert.deepEqual(cells.filter(c => c.attrs['aria-pressed'] === 'true'), [cells[n - 1]]);
  const stage = n === 1 ? 0 : n === 8 ? 2 : 1;
  assert.deepEqual(chapters.filter(p => p.attrs['aria-hidden'] === 'false'), [chapters[stage]]);
  const letter = Math.ceil(n / 2) - 1;
  const visible = papers.slice(letter, letter + (changing ? 2 : 1));
  assert.deepEqual(papers.filter(p => p.attrs.visibility === 'visible'), visible);
  assert.equal(nodes.ordinal.textContent, `0${n}`);
  assert.equal(nodes.signal.textContent, cells[n - 1].dataset.signal);
  assert.equal(nodes.icon.attrs.href, n % 2 ? '#FableDial-zh-book' : '#FableDial-zh-quill');
  assert.equal(nodes.pen.attrs.visibility, n % 2 ? 'hidden' : 'visible');
}

test('eight equal beats: clockwise at rest, paired letter paper, three caption stages', () => {
  const f = fixture();
  const dial = mountFableDial(f.root);
  checkBeat(f, 1);
  for (let i = 0; i < 8; i++) {
    dial.paint(i / 8);
    checkBeat(f, i + 1);
    dial.paint((i + 0.5) / 8);
    assert.equal(f.nodes.wheel.attrs.transform, `rotate(${22.5 + 45 * i})`);
    dial.paint((i + 1) / 8 - 1e-6);
    checkBeat(f, i + 1, i % 2 === 1 && i < 7);
  }
  dial.paint(1);
  checkBeat(f, 8);
  dial.destroy();
});

test('seeking backwards or skipping a turn exactly restores all moving parts', () => {
  const f = fixture();
  const { paint, destroy } = mountFableDial(f.root);
  const stops = [0, 0.03, 0.118, 0.125, 0.188, 0.25, 0.271, 0.49, 0.51, 0.76, 0.887, 1];
  const frames = stops.map(t => { paint(t); return f.snapshot(); });
  assert.notDeepEqual(frames[0], frames[1]); // motion even within a beat
  assert.equal(f.scripts[3].attrs['stroke-dashoffset'], '0');
  paint(3);
  assert.deepEqual(f.snapshot(), frames.at(-1));
  for (const i of [3, 9, 1, 10, 2, 11, ...stops.keys()].reverse()) {
    paint(stops[i]);
    assert.deepEqual(f.snapshot(), frames[i]);
  }
  paint(-1);
  assert.deepEqual(f.snapshot(), frames[0]);
  destroy();
});

test('ink and overlapping paper travel are reversible within a single writing beat', () => {
  const f = fixture();
  const { paint, destroy } = mountFableDial(f.root);
  paint(1.38 / 8);
  checkBeat(f, 2);
  assert.ok(Math.abs(Number(f.scripts[0].attrs['stroke-dashoffset']) - 50) < 1e-8);
  const halfWritten = f.snapshot();
  paint(1.87 / 8);
  checkBeat(f, 2, true);
  assert.equal(f.scripts[0].attrs['stroke-dashoffset'], '0');
  const exchange = f.snapshot();
  paint(1.38 / 8);
  assert.deepEqual(f.snapshot(), halfWritten);
  paint(2 / 8);
  checkBeat(f, 3);
  paint(1.87 / 8);
  assert.deepEqual(f.snapshot(), exchange);
  destroy();
});

test('manual selection survives remeasurement; even a small scroll resumes the film in either direction', () => {
  const f = fixture();
  const { paint, destroy } = mountFableDial(f.root);
  paint(0.3);
  checkBeat(f, 3);
  for (const n of [8, 4, 1, 6, 2, 7, 3, 5]) {
    f.cells[n - 1].click();
    checkBeat(f, n);
    const parked = f.snapshot();
    paint(0.3);
    paint(0.3);
    assert.deepEqual(f.snapshot(), parked);
  }
  paint(0.301);
  checkBeat(f, 3);
  f.cells[7].click();
  paint(0.299);
  checkBeat(f, 3);
  paint(1);
  f.cells[0].click();
  paint(1);
  checkBeat(f, 1);
  paint(0.999);
  checkBeat(f, 8);
  destroy();
});

test('hub advances from the displayed cell, wraps, and parks exactly like selecting the rim', () => {
  const f = fixture();
  const dial = mountFableDial(f.root);
  const parked = f.cells.map(cell => {
    cell.click();
    return f.snapshot();
  });
  f.cells[5].click();
  for (const n of [7, 8, 1, 2, 3, 4, 5, 6, 7]) {
    f.nodes.hub.click();
    checkBeat(f, n);
    assert.deepEqual(f.snapshot(), parked[n - 1]);
  }
  dial.destroy();
});

test('hub follows the displayed beat during a paper exchange and yields to a new scroll sample', () => {
  const f = fixture();
  const { paint, destroy } = mountFableDial(f.root);
  const t = 3.87 / 8;
  paint(t);
  checkBeat(f, 4, true);
  const exchange = f.snapshot();
  f.nodes.hub.click();
  checkBeat(f, 5);
  const parked = f.snapshot();
  paint(t);
  assert.deepEqual(f.snapshot(), parked);
  paint(t - 0.001);
  checkBeat(f, 4, true);
  paint(t);
  assert.deepEqual(f.snapshot(), exchange);
  paint(1);
  f.nodes.hub.click();
  paint(1);
  checkBeat(f, 1);
  paint(0.999);
  checkBeat(f, 8);
  destroy();
});

test('independent roots, idempotent teardown and re-mount without stale handlers', () => {
  const f = fixture();
  const other = fixture();
  const first = mountFableDial(f.root);
  const second = mountFableDial(other.root);
  const initial = f.snapshot();
  const controls = [...f.cells, f.nodes.hub];
  assert.ok(controls.every(button => !button.disabled && button.clicks.size === 1));
  first.paint(0.6);
  f.nodes.hub.click();
  checkBeat(f, 6);
  checkBeat(other, 1);
  first.destroy();
  first.destroy();
  assert.equal(f.root.getAttribute('data-fd-live'), null);
  assert.ok(controls.every(button => button.disabled && button.clicks.size === 0));
  const detached = f.snapshot();
  f.cells[6].click();
  f.nodes.hub.click();
  first.paint(1);
  assert.deepEqual(f.snapshot(), detached);
  other.cells[3].click();
  checkBeat(other, 4);
  const third = mountFableDial(f.root);
  assert.deepEqual(f.snapshot(), initial);
  first.paint(0.25);
  checkBeat(f, 1);
  assert.ok(controls.every(button => !button.disabled && button.clicks.size === 1));
  f.nodes.hub.click();
  checkBeat(f, 2);
  third.destroy();
  second.destroy();
});
