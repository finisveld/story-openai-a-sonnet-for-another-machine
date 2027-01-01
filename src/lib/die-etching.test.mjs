import test from 'node:test';
import assert from 'node:assert/strict';
import { dieGeometry, paintDie } from './die-etching.mjs';

class Gradient {
  addColorStop() {}
}

class MockContext {
  constructor() {
    this.ops = [];
    this.states = [];
    this.globalAlpha = 1;
    this.fillStyle = '#000';
    this.strokeStyle = '#000';
    this.lineWidth = 1;
    this.globalCompositeOperation = 'source-over';
  }

  record(name, ...args) {
    this.ops.push([name, ...args]);
  }

  count(name) {
    return this.ops.filter(([operation]) => operation === name).length;
  }

  save() {
    this.record('save');
    this.states.push({
      globalAlpha: this.globalAlpha,
      fillStyle: this.fillStyle,
      strokeStyle: this.strokeStyle,
      lineWidth: this.lineWidth,
      globalCompositeOperation: this.globalCompositeOperation,
    });
  }

  restore() {
    this.record('restore');
    const state = this.states.pop();
    if (state) Object.assign(this, state);
  }
  beginPath() { this.record('beginPath'); }
  closePath() { this.record('closePath'); }
  moveTo(...args) { this.record('moveTo', ...args); }
  lineTo(...args) { this.record('lineTo', ...args); }
  quadraticCurveTo(...args) { this.record('quadraticCurveTo', ...args); }
  rect(...args) { this.record('rect', ...args); }
  clip() { this.record('clip'); }
  fill() { this.record('fill'); }
  stroke() { this.record('stroke'); }
  fillRect(...args) { this.record('fillRect', ...args); }
  arc(...args) { this.record('arc', ...args); }
  translate(...args) { this.record('translate', ...args); }
  scale(...args) { this.record('scale', ...args); }
  createLinearGradient(...args) { this.record('linearGradient', ...args); return new Gradient(); }
  createRadialGradient(...args) { this.record('radialGradient', ...args); return new Gradient(); }
}

test('geometry has deterministic endpoint and editorial framing states', () => {
  const start = dieGeometry(1600, 900, 0);
  const boundary = dieGeometry(1600, 900, 0.35);
  const pulledBack = dieGeometry(1600, 900, 0.78);
  const end = dieGeometry(1600, 900, 1);

  assert.equal(start.progress, 0);
  assert.ok(start.zoom > 4, 'u=0 is an extreme closeup');
  assert.deepEqual(start.ember, [112, 325]);
  assert.deepEqual(boundary.ember, boundary.boundary);
  assert.ok(boundary.zoom > pulledBack.zoom, 'camera pulls back after the boundary');
  assert.ok(Math.abs(boundary.ember[0] - pulledBack.ember[0]) > 1,
    'the ember resumes after its boundary rest');
  assert.equal(pulledBack.zoom, 1);
  assert.equal(pulledBack.reveal, 1);
  assert.equal(end.zoom, 1);
  assert.deepEqual(end.target, [500, 325]);
  assert.equal(end.banks.length, 16);
  assert.equal(end.lights.length, 16);
  assert.ok(new Set(end.banks.map((bank) => bank.pattern)).size >= 6,
    'banks use varied deterministic crop patterns');
  assert.deepEqual(end.center, [1120, 450]);

  const portrait = dieGeometry(800, 1400, 1);
  assert.equal(portrait.portrait, true);
  assert.deepEqual(portrait.center, [400, 924]);
});

test('progress is clamped and paint is reentrant and deterministic', () => {
  assert.deepEqual(dieGeometry(1200, 700, -4), dieGeometry(1200, 700, 0));
  assert.deepEqual(dieGeometry(1200, 700, 4), dieGeometry(1200, 700, 1));

  const first = new MockContext();
  const second = new MockContext();
  paintDie(first, 1200, 700, 0.35);
  paintDie(second, 1200, 700, 0.35);
  assert.ok(first.ops.length > 500, 'the frame contains etched detail');
  assert.ok(first.count('lineTo') > 300, 'macro routing contributes draw calls');
  assert.ok(first.count('radialGradient') >= 18, 'ground, ember and bank glows remain present');
  assert.equal(first.count('rect'), 0, 'stage edge has no hard clip rectangle');
  assert.equal(first.ops.some(([name, x, y, w, h]) =>
    name === 'fillRect' && x === 0 && y === 0 && w === 1200 && h === 700), false,
  'caller-owned stage is not filled');
  assert.deepEqual(first.ops, second.ops);

  const reference = new MockContext();
  paintDie(reference, 1200, 700, 0.35);
  const seeking = new MockContext();
  paintDie(seeking, 1200, 700, 1);
  paintDie(seeking, 800, 1400, 0);
  seeking.ops.length = 0;
  paintDie(seeking, 1200, 700, 0.35);
  assert.deepEqual(seeking.ops, reference.ops, 'a seeked context matches a fresh context');

  const caller = new MockContext();
  const callerState = {
    globalAlpha: 0.37,
    fillStyle: '#caller-fill',
    strokeStyle: '#caller-stroke',
    lineWidth: 7,
    globalCompositeOperation: 'source-in',
  };
  Object.assign(caller, callerState);
  paintDie(caller, 390, 844, 0);
  assert.deepEqual({
    globalAlpha: caller.globalAlpha,
    fillStyle: caller.fillStyle,
    strokeStyle: caller.strokeStyle,
    lineWidth: caller.lineWidth,
    globalCompositeOperation: caller.globalCompositeOperation,
  }, callerState, 'canvas state is restored');
  assert.equal(caller.states.length, 0, 'all saves are balanced');
});
