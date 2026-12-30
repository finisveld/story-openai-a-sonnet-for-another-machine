import test from 'node:test';
import assert from 'node:assert/strict';
import { mountGlassTrace } from './glass-trace.mjs';

class FakeClassList {
  constructor(...names) {
    this.names = new Set(names);
  }

  contains(name) {
    return this.names.has(name);
  }

  toggle(name, force) {
    const shouldHave = force === undefined ? !this.names.has(name) : force;
    if (shouldHave) this.names.add(name);
    else this.names.delete(name);
    return shouldHave;
  }
}

class FakeStyle {
  constructor() {
    this.values = new Map();
  }

  setProperty(name, value) {
    this.values.set(name, String(value));
  }

  getPropertyValue(name) {
    return this.values.get(name) || '';
  }

  removeProperty(name) {
    this.values.delete(name);
  }
}

class FakeNode {
  constructor(attributes = {}) {
    this.attributes = new Map(Object.entries(attributes));
    this.classList = new FakeClassList(...String(attributes.class || '').split(' ').filter(Boolean));
    this.listeners = new Map();
    this.textContent = '';
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  addEventListener(type, listener) {
    this.listeners.set(type, listener);
  }

  removeEventListener(type, listener) {
    if (this.listeners.get(type) === listener) this.listeners.delete(type);
  }

  click() {
    this.listeners.get('click')?.({ currentTarget: this });
  }
}

function makeRoot() {
  const cells = [];
  const keys = ['a-1', 'a-2', 'a-3', 'a-4', 'b-1', 'b-2', 'b-3', 'b-4'];
  keys.forEach((key, index) => {
    const kind = index === 1 || index === 3 || index === 6 || index === 7 ? 'wait' : 'work';
    cells.push(new FakeNode({
      class: `trace-cell ${kind === 'work' ? 'is-work' : 'is-wait'}${key === 'a-2' ? ' is-selected' : ''}`,
      'data-trace-cell': '',
      'data-cell': key,
      'data-kind': kind,
      'data-kind-label': kind.toUpperCase(),
      'data-slot': `0${(index % 4) + 1}`,
      'data-line-label': index < 4 ? 'A' : 'B',
      'aria-pressed': key === 'a-2' ? 'true' : 'false',
    }));
  });
  const details = ['a-2', 'a-4', 'b-3', 'b-4'].map(key => new FakeNode({
    'data-trace-detail': '',
    'data-cell-detail': key,
    'data-active': key === 'a-2' ? 'true' : 'false',
  }));
  const indexes = [0, 1, 2].map(index => new FakeNode({
    'data-trace-index': String(index),
    'data-active': index === 0 ? 'true' : 'false',
    'aria-current': index === 0 ? 'step' : undefined,
  }));
  const notes = [0, 1, 2].map(index => new FakeNode({
    'data-trace-note': String(index),
    'data-active': index === 0 ? 'true' : 'false',
    'aria-hidden': index === 0 ? 'false' : 'true',
  }));
  const lens = new FakeNode({ 'data-trace-lens': '', transform: 'translate(112 180)' });
  const lensShape = new FakeNode({ 'data-trace-lens-shape': '' });
  const lensLayer = new FakeNode({ 'data-trace-lens-layer': '' });
  const selectedCell = new FakeNode({ 'data-selected-cell': '' });
  selectedCell.textContent = 'A 02';
  const selectedKind = new FakeNode({ 'data-selected-kind': '' });
  selectedKind.textContent = 'WAIT';
  const html = new FakeNode({ class: 'moving' });
  const ownerDocument = { documentElement: html, defaultView: null };
  const root = new FakeNode({
    'data-glass-trace': '',
    'data-recording': 'false',
    'data-moving': 'false',
    'data-directing': 'false',
    'data-phase': '0',
  });
  root.ownerDocument = ownerDocument;
  root.style = new FakeStyle();
  root.querySelectorAll = selector => ({
    '[data-trace-cell]': cells,
    '[data-trace-detail]': details,
    '[data-trace-index]': indexes,
    '[data-trace-note]': notes,
  }[selector] || []);
  root.querySelector = selector => ({
    '[data-trace-lens]': lens,
    '[data-trace-lens-shape]': lensShape,
    '[data-trace-lens-layer]': lensLayer,
    '[data-selected-cell]': selectedCell,
    '[data-selected-kind]': selectedKind,
  }[selector] || null);
  return { root, cells, details, indexes, notes, lens, lensShape, lensLayer, selectedCell, selectedKind, html };
}

test('mountGlassTrace paints a reversible, deterministic lens and cell sequence', () => {
  const fixture = makeRoot();
  const scene = mountGlassTrace(fixture.root);

  scene.paint(0);
  assert.equal(fixture.root.getAttribute('data-moving'), 'true');
  assert.equal(fixture.cells[0].getAttribute('aria-pressed'), 'true');
  assert.equal(fixture.lens.getAttribute('transform'), 'translate(126.00 176.00)');
  assert.equal(fixture.lensShape.getAttribute('transform'), 'scale(1 1.00000)');

  scene.paint(1);
  assert.equal(fixture.cells[7].getAttribute('aria-pressed'), 'true');
  assert.equal(fixture.lens.getAttribute('transform'), 'translate(558.00 520.00)');
  assert.equal(fixture.root.style.getPropertyValue('--trace-progress'), '1');

  scene.paint(0);
  assert.equal(fixture.cells[0].getAttribute('aria-pressed'), 'true');
  assert.equal(fixture.lens.getAttribute('transform'), 'translate(126.00 176.00)');
  scene.destroy();
});

test('manual selection survives a repeated progress value and yields to travel', () => {
  const fixture = makeRoot();
  const scene = mountGlassTrace(fixture.root);

  scene.paint(.24);
  fixture.cells[7].click();
  assert.equal(fixture.selectedCell.textContent, 'B 04');
  assert.equal(fixture.details[3].getAttribute('data-active'), 'true');
  assert.equal(fixture.lens.getAttribute('transform'), 'translate(996.00 322.00)');

  scene.paint(.24);
  assert.equal(fixture.cells[7].getAttribute('aria-pressed'), 'true');
  assert.equal(fixture.selectedKind.textContent, 'WAIT');
  assert.equal(fixture.lens.getAttribute('transform'), 'translate(996.00 322.00)');

  scene.paint(.75);
  assert.equal(fixture.cells[6].getAttribute('aria-pressed'), 'true');
  assert.equal(fixture.root.getAttribute('data-phase'), '2');
  assert.equal(fixture.lens.getAttribute('transform'), 'translate(923.50 322.00)');

  scene.paint(.1);
  assert.equal(fixture.cells[0].getAttribute('aria-pressed'), 'true');
  assert.equal(fixture.lens.getAttribute('transform'), 'translate(387.00 176.00)');
  scene.destroy();
});

test('manual lens uses the selected cell center when geometry is available', () => {
  const fixture = makeRoot();
  fixture.lensLayer.getBoundingClientRect = () => ({ left: 100, top: 200, width: 1200, height: 720 });
  fixture.cells[4].getBoundingClientRect = () => ({ left: 500, top: 300, width: 100, height: 80 });
  const scene = mountGlassTrace(fixture.root);

  scene.paint(.5);
  fixture.cells[4].click();
  assert.equal(fixture.lens.getAttribute('transform'), 'translate(450.00 140.00)');
  scene.paint(.5);
  assert.equal(fixture.lens.getAttribute('transform'), 'translate(450.00 140.00)');
  scene.destroy();
});

test('mode changes are reflected without timers and destroy releases the scene', () => {
  const fixture = makeRoot();
  const scene = mountGlassTrace(fixture.root);

  scene.paint(.4);
  const automaticTransform = fixture.lens.getAttribute('transform');
  fixture.cells[7].click();
  assert.notEqual(fixture.lens.getAttribute('transform'), automaticTransform);
  fixture.html.classList.toggle('recording', true);
  fixture.html.classList.toggle('directing', true);
  scene.paint(.4);
  assert.equal(fixture.root.getAttribute('data-recording'), 'true');
  assert.equal(fixture.root.getAttribute('data-directing'), 'true');
  assert.equal(fixture.lens.getAttribute('transform'), automaticTransform);
  assert.equal(fixture.cells[3].getAttribute('aria-pressed'), 'true');
  fixture.cells[0].click();
  assert.equal(fixture.cells[3].getAttribute('aria-pressed'), 'true');

  scene.destroy();
  assert.equal(fixture.root.getAttribute('data-progress'), null);
  assert.equal(fixture.root.getAttribute('data-recording'), 'false');
  assert.equal(fixture.cells[1].getAttribute('aria-pressed'), 'true');
  assert.equal(fixture.cells[1].getAttribute('class').includes('is-selected'), true);
  assert.equal(fixture.cells[0].listeners.has('click'), false);
  scene.paint(1);
  assert.equal(fixture.root.getAttribute('data-progress'), null);
});

test('the lens visits eight cells, descends to the detail and holds in either direction', () => {
  const fixture = makeRoot();
  const scene = mountGlassTrace(fixture.root);
  const stops = [[126,176],[416,176],[706,176],[996,176],
                 [126,322],[416,322],[706,322],[996,322],[558,520],[558,520]];
  for (const step of [0,1,2,3,4,5,6,7,8,9,8,7,6,5,4,3,2,1,0]) {
    scene.paint(step / 9);
    const [x,y] = stops[step];
    assert.equal(fixture.lens.getAttribute('transform'), 'translate('+x+'.00 '+y+'.00)');
    assert.equal(fixture.cells[Math.min(7,step)].getAttribute('aria-pressed'), 'true');
  }
  scene.destroy();
  assert.equal(fixture.lensShape.getAttribute('transform'), null);
});

test('manual lens uses narrow-screen cell geometry while the shape stays circular', () => {
  const fixture = makeRoot();
  fixture.lensLayer.getBoundingClientRect = () => ({ left: 0, top: 0, width: 320, height: 568 });
  fixture.cells[4].getBoundingClientRect = () => ({ left: 100, top: 200, width: 60, height: 48 });
  const scene = mountGlassTrace(fixture.root);

  scene.paint(.5);
  fixture.cells[4].click();
  assert.equal(fixture.lens.getAttribute('transform'), 'translate(487.50 283.94)');
  assert.equal(fixture.lensShape.getAttribute('transform'), 'scale(1 0.33803)');
  scene.paint(.5);
  assert.equal(fixture.lens.getAttribute('transform'), 'translate(487.50 283.94)');
  scene.destroy();
});

