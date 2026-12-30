import test from 'node:test';
import assert from 'node:assert/strict';
import { mountReplayPrism } from './replay-prism.mjs';

class FakeElement {
  constructor({ classes = '', attrs = {} } = {}) {
    this.classes = new Set(classes.split(/\s+/).filter(Boolean));
    this.attributes = { ...attrs };
    this.dataset = {};
    this.children = [];
    this.listeners = new Map();
    this.hidden = false;
    for (const [name, value] of Object.entries(attrs)) {
      if (name.startsWith('data-')) this.dataset[toDatasetKey(name.slice(5))] = String(value);
    }
  }

  append(...children) {
    this.children.push(...children);
    return this;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith('data-')) this.dataset[toDatasetKey(name.slice(5))] = String(value);
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  addEventListener(type, handler) {
    const handlers = this.listeners.get(type) || [];
    handlers.push(handler);
    this.listeners.set(type, handlers);
  }

  removeEventListener(type, handler) {
    const handlers = this.listeners.get(type) || [];
    this.listeners.set(type, handlers.filter(candidate => candidate !== handler));
  }

  dispatch(type, extra = {}) {
    const event = {
      type,
      key: undefined,
      preventDefault() {},
      ...extra,
      target: this,
      currentTarget: this
    };
    for (const handler of this.listeners.get(type) || []) handler(event);
  }

  querySelectorAll(selector) {
    const result = [];
    const visit = node => {
      for (const child of node.children) {
        if (matches(child, selector)) result.push(child);
        visit(child);
      }
    };
    visit(this);
    return result;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function toDatasetKey(name) {
  return name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

function matches(element, selector) {
  const classNames = [...selector.matchAll(/\.([\w-]+)/g)].map(match => match[1]);
  if (classNames.some(name => !element.classes.has(name))) return false;
  const attrs = [...selector.matchAll(/\[([^\]=]+)(?:=["']?([^\]"']+)["']?)?\]/g)];
  return attrs.every(([, name, expected]) => {
    const value = element.getAttribute(name);
    return value !== null && (expected === undefined || value === expected);
  });
}

function fixture() {
  const root = new FakeElement({ classes: 'class-trip replay-prism' });
  root.ownerDocument = { defaultView: undefined };
  for (let index = 0; index < 53; index += 1) {
    root.append(new FakeElement({
      classes: 'prism-cell',
      attrs: {
        'data-frame': index,
        'data-cx': 100 + index,
        'data-cy': 120 + index,
        'aria-pressed': 'false'
      }
    }));
  }

  const lens = new FakeElement({ classes: 'prism-lens', attrs: { 'data-lens': '', 'data-frame': '0' } });
  lens.append(
    new FakeElement({ attrs: { 'data-lens-mark': '' } }),
    new FakeElement({ attrs: { 'data-lens-pin': '' } })
  );
  root.append(lens);
  root.append(
    new FakeElement({ classes: 'specimen-bar', attrs: { 'data-percent': '33.4', 'data-track-width': '380' } }),
    new FakeElement({ classes: 'specimen-bar', attrs: { 'data-percent': '40.2', 'data-track-width': '380' } })
  );
  root.append(
    new FakeElement({ attrs: { 'data-stage-copy': 'moments' } }),
    new FakeElement({ attrs: { 'data-stage-copy': 'specimens' } }),
    new FakeElement({ attrs: { 'data-stage-copy': 'replay' } })
  );
  root.append(new FakeElement({ classes: 'prism-replay' }));
  return root;
}

test('paints a reversible 53-frame sequence and keeps percentage bars exact', () => {
  const root = fixture();
  const cells = root.querySelectorAll('.prism-cell[data-frame]');
  const bars = root.querySelectorAll('.specimen-bar[data-percent]');
  const scene = mountReplayPrism(root);

  assert.equal(cells.length, 53);
  assert.equal(root.dataset.focusFrame, '1');
  assert.equal(cells[0].dataset.state, 'active');
  assert.equal(cells[1].dataset.state, 'future');
  assert.equal(bars[0].getAttribute('width'), '126.92');
  assert.equal(bars[1].getAttribute('width'), '152.76');

  scene.paint(0.6);
  assert.equal(root.dataset.phase, 'specimens');
  assert.equal(root.dataset.focusFrame, '32');
  assert.equal(cells[31].dataset.focus, 'true');
  assert.equal(cells[32].dataset.state, 'future');

  scene.paint(1);
  assert.equal(root.dataset.phase, 'replay');
  assert.equal(root.dataset.focusFrame, '53');
  assert.equal(cells[52].dataset.state, 'active');

  scene.paint(0);
  assert.equal(root.dataset.phase, 'moments');
  assert.equal(root.dataset.focusFrame, '1');
  assert.equal(cells[1].dataset.state, 'future');
  scene.destroy();
});

test('a clicked frame holds at the same progress, then yields to scrolling', () => {
  const root = fixture();
  const cells = root.querySelectorAll('.prism-cell[data-frame]');
  const scene = mountReplayPrism(root);

  scene.paint(0.25);
  cells[40].dispatch('click');
  assert.equal(root.dataset.focusMode, 'manual');
  assert.equal(root.dataset.focusFrame, '41');
  assert.equal(root.dataset.phase, 'moments');
  assert.equal(cells[40].getAttribute('aria-pressed'), 'true');

  scene.paint(0.25);
  assert.equal(root.dataset.focusFrame, '41');
  scene.paint(0.26);
  assert.equal(root.dataset.focusMode, 'auto');
  assert.equal(root.dataset.focusFrame, '14');
  assert.equal(cells[40].getAttribute('aria-pressed'), 'false');
  scene.destroy();
});

test('a replay click is synchronous and a direct host jump to 0.8 wins', () => {
  const root = fixture();
  root.ownerDocument = {
    defaultView: {
      requestAnimationFrame() {
        throw new Error('replay must not schedule a frame');
      }
    }
  };
  const scene = mountReplayPrism(root);
  const replayButton = root.querySelector('.prism-replay');

  scene.paint(0.6);
  replayButton.dispatch('click');
  assert.equal(root.dataset.progress, '0.000000');
  assert.equal(root.dataset.focusFrame, '1');

  scene.paint(0.8);
  const direct = {
    phase: root.dataset.phase,
    focusFrame: root.dataset.focusFrame,
    progress: root.dataset.progress,
    lensFrame: root.querySelector('[data-lens]').dataset.frame,
    states: root.querySelectorAll('.prism-cell[data-frame]').map(cell => cell.dataset.state)
  };
  assert.equal(direct.phase, 'replay');
  assert.equal(direct.focusFrame, '43');

  scene.paint(0.2);
  scene.paint(0.8);
  assert.deepEqual({
    phase: root.dataset.phase,
    focusFrame: root.dataset.focusFrame,
    progress: root.dataset.progress,
    lensFrame: root.querySelector('[data-lens]').dataset.frame,
    states: root.querySelectorAll('.prism-cell[data-frame]').map(cell => cell.dataset.state)
  }, direct);
  scene.destroy();
});

test('destroy detaches focus listeners and makes later paints inert', () => {
  const root = fixture();
  const cells = root.querySelectorAll('.prism-cell[data-frame]');
  const scene = mountReplayPrism(root);
  const frameBeforeDestroy = root.dataset.focusFrame;
  scene.destroy();

  cells[12].dispatch('click');
  scene.paint(1);
  assert.equal(root.dataset.focusFrame, frameBeforeDestroy);
  assert.equal(cells[12].getAttribute('aria-pressed'), 'false');
});
