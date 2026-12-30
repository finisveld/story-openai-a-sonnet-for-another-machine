import test from 'node:test';
import assert from 'node:assert/strict';
import { dockFrame, dockLetters, dockReading, dockScores, mountDockCranes } from './dock-cranes.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
const incoming = [359, 261, 163, 65];
const outgoing = [1135, 1037, 939, 841];
const onDeck = (x, y, i) => y === 560 && (x === incoming[i] || x === outgoing[i]);
const seated = (x, y, run) => y === 532 && (run ? x === 545 || x === 655 : x === 600);

// Each string is an independent inventory in A, B, C, D order. A digit is
// a specific berth, L and R are reserved deck positions, not just ship IDs.
const manifests = [
  ['LLLL', '1LLL', 'RLLL', 'R1LL', 'RRLL', 'RR1L', 'RRRL', 'RRR1', 'RRRR'],
  ['LLLL', '1LLL', 'R2LL', 'RR1L', 'RRR2', 'RRRR']
];
const movements = ['A- -A B- -B C- -C D- -D', 'A- BA CB DC -D'];

for (const run of [0, 1]) {
  test(`${run + 1} berth(s): whole beats and simultaneous transfers match the printed score`, () => {
    assert.equal(dockLetters.join(''), 'ABCD');
    const score = dockScores[run].map(({ inbound, outbound }) =>
      (dockLetters[inbound] ?? '-') + (dockLetters[outbound] ?? '-'));
    assert.equal(score.join(' '), movements[run]);
    for (const [beat, manifest] of manifests[run].entries()) {
      const rest = dockFrame(run, beat);
      assert.equal(rest.beat, beat);
      assert.equal(rest.boxes.length, 4);
      rest.boxes.forEach(({ x, y }, i) => {
        const code = manifest[i];
        assert.equal(x, ({ L: incoming[i], R: outgoing[i], 1: run ? 545 : 600, 2: 655 })[code]);
        assert.equal(y, /[LR]/.test(code) ? 560 : 532);
      });
      assert.deepEqual(dockReading((run ? .60 : .02) + .0575 * beat), rest);
      if (beat === 0) continue;
      const moving = dockFrame(run, beat - .5);
      const loads = moving.arms.map(arm => {
        const crate = moving.boxes.findIndex(({ x, y }) => y === 370 && x === arm.x);
        return dockLetters[crate] ?? '-';
      });
      assert.equal(loads.join(''), score[beat - 1]);
    }
  });

  test(`${run + 1} berth(s): no jumps, cuts through other freight, or unsupported loads`, () => {
    const samples = 400;
    let old = dockFrame(run);
    for (let n = 1; n <= samples * dockScores[run].length; n++) {
      const next = dockFrame(run, n / samples);
      const { arms, boxes } = next;
      assert.ok(arms[1].x - arms[0].x > 200);
      arms.forEach(({ base, x, angle, tip, hook }, i) => {
        const theta = angle * Math.PI / 180;
        close(base + 444 * Math.sin(theta), x);
        close(464 - 444 * Math.cos(theta), tip);
        assert.ok(hook - tip > 40, 'positive cable, room for the block');
        assert.ok(Math.abs(x - old.arms[i].x) < 9);
        assert.ok(Math.abs(hook - old.arms[i].hook) < 8);
      });
      boxes.forEach(({ x, y }, i) => {
        assert.ok(Math.abs(x - old.boxes[i].x) < 8);
        assert.ok(Math.abs(y - old.boxes[i].y) < 7);
        for (const other of boxes.slice(i + 1)) {
          // Includes the raised lifting eye, not just the wooden rectangle.
          assert.ok(Math.abs(x - other.x) > 90 || Math.abs(y - other.y) > 120);
        }
        if (onDeck(x, y, i) || seated(x, y, run)) return;
        const attached = arms.filter(arm => arm.x === x && Math.abs(arm.hook + 114 - y) < 1e-7);
        assert.equal(attached.length, 1, `crate ${i}, beat ${n / samples}`);
      });
      old = next;
    }
  });
}

test('change of boats: freight rides the hulls and only resets entirely beyond the print', () => {
  assert.deepEqual(dockReading(.50), dockFrame(0, 8));
  assert.deepEqual(dockReading(.58), dockFrame(1));
  let previous = dockReading(.50);
  for (let n = 1; n <= 800; n++) {
    const current = dockReading(.50 + n / 10000);
    const sailingOut = current.view === 0;
    assert.ok(current.split >= previous.split);
    assert.ok(Math.abs(current.sail - previous.sail) < 8);
    current.boxes.forEach(({ x, y }, i) => {
      assert.equal(y, 560);
      close(x, sailingOut ? outgoing[i] + current.sail : incoming[i] - current.sail);
      if (previous.view !== current.view) {
        assert.ok(previous.boxes[i].x - 45 > 2250);
        assert.ok(x + 45 < -1050);
      }
    });
    previous = current;
  }
  assert.equal(previous.view, 1);
});

test('direct, repeated and reverse seeks give identical plates and quiet endpoints', () => {
  assert.deepEqual(dockReading(-1), dockReading(.019));
  assert.deepEqual(dockReading(.91), dockReading(1.2));
  assert.deepEqual(dockReading(1).boxes, dockFrame(1, 5).boxes);
  const times = [0, .02, .149, .39, .50, .533, .54, .568, .78, .91, 1];
  const forward = times.map(dockReading);
  assert.deepEqual(times.reverse().map(dockReading).reverse(), forward);
});

class NodeStub {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.attributes = {};
    this.handlers = new Map();
  }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
  }
  removeEventListener(type, fn) {
    const listeners = this.handlers.get(type);
    listeners?.delete(fn);
    if (!listeners?.size) this.handlers.delete(type);
  }
  dispatch(type, props = {}) {
    const event = { type, currentTarget: this, defaultPrevented: false, ...props,
      preventDefault() { this.defaultPrevented = true; } };
    this.handlers.get(type)?.forEach(fn => fn(event));
    return event;
  }
  click() { this.dispatch('click'); }
}

function mockPrint() {
  const root = new NodeStub();
  const nodes = n => Array.from({ length: n }, () => new NodeStub());
  const groups = {
    mode: ['0', '1', '2'].map(dcMode => new NodeStub({ dcMode })),
    crane: ['0', '1'].map(dcCrane => new NodeStub({ dcCrane })),
    step: dockScores.flatMap((score, run) => score.map((_, i) =>
      new NodeStub({ dcRun: String(run), dcStep: String(i + 1) }))),
    count: nodes(3), boom: nodes(2), cable: nodes(2), hook: nodes(2), box: nodes(4),
    boat: nodes(2), bed: nodes(2)
  };
  root.querySelectorAll = selector => groups[selector.match(/^\[data-dc-(\w+)\]$/)[1]];
  return { root, ...groups };
}

test('either crane advances the active score, wrapping 8 and 5 to beat one, never zero', () => {
  const { root, mode, step, crane, count, box } = mockPrint();
  const { destroy } = mountDockCranes(root);
  for (const [run, length] of [8, 5].entries()) {
    mode[run].click();
    assert.equal(count[0].textContent, '0');
    for (let i = 0; i <= length; i++) {
      // A click can originate inside the moving boom or the stationary winch.
      crane[i % 2].dispatch('click', { target: new NodeStub() });
      const beat = i === length ? 1 : i + 1;
      assert.equal(count.map(n => n.textContent).join(''), `${beat}⁄${length}`);
      assert.equal(root.attributes['data-dc-view'], String(run));
      const selected = step.filter(n => n.attributes['aria-current'] === 'true');
      assert.deepEqual(selected.map(n => n.dataset), [{ dcRun: String(run), dcStep: String(beat) }]);
      if (beat === 1) assert.equal(box[0].attributes.transform, `translate(${run ? 545 : 600} 532)`);
    }
  }
  destroy();
});

test('comparison uses the clicked side only for entry; selecting a beat and scrolling retake control', () => {
  const { root, mode, step, crane, count, bed, box } = mockPrint();
  const { paint, destroy } = mountDockCranes(root);
  const counter = () => count.map(n => n.textContent).join('');
  paint(1);
  assert.equal(counter(), '8:5');
  crane[0].click();
  paint(1);
  assert.equal(counter(), '1⁄8');
  assert.equal(mode[0].attributes['aria-pressed'], 'true');
  assert.equal(bed[1].attributes.opacity, '0');
  crane[1].click();
  assert.equal(counter(), '2⁄8');
  mode[2].click();
  crane[1].click();
  paint(1 - Number.EPSILON);
  assert.equal(counter(), '1⁄5');
  assert.equal(mode[1].attributes['aria-pressed'], 'true');
  assert.equal(bed[1].attributes.opacity, '1');
  step[11].click(); // double berth, beat four
  crane[0].click();
  assert.equal(counter(), '5⁄5');
  const midBeat = .02 + .0575 * 2.5;
  paint(midBeat); // seek back into the middle of beat three
  assert.equal(counter(), '3⁄8');
  const { x, y } = dockReading(midBeat).boxes[1];
  assert.equal(box[1].attributes.transform, `translate(${x} ${y})`);
  crane[1].click();
  assert.equal(counter(), '4⁄8');
  paint(.60);
  assert.equal(counter(), '0⁄5');
  assert.equal(root.attributes['data-dc-view'], '1');
  destroy();
});

test('crane keyboard activation suppresses page scroll and repeat; destroy removes both handlers', () => {
  const { root, crane, count } = mockPrint();
  const { destroy } = mountDockCranes(root);
  assert.equal(crane[0].dispatch('keydown', { key: 'Tab' }).defaultPrevented, false);
  assert.equal(count[0].textContent, '0');
  assert.equal(crane[0].dispatch('keydown', { key: 'Enter' }).defaultPrevented, true);
  assert.equal(crane[1].dispatch('keydown', { key: ' ' }).defaultPrevented, true);
  assert.equal(crane[1].dispatch('keydown', { key: ' ', repeat: true }).defaultPrevented, true);
  assert.equal(count[0].textContent, '2');
  destroy();
  assert.ok(crane.every(n => n.handlers.size === 0));
  crane[0].click();
  assert.equal(crane[1].dispatch('keydown', { key: ' ' }).defaultPrevented, false);
  assert.equal(count[0].textContent, '2');
});

test('manual plates survive identical host paints; subsequent scroll and cleanup are local', () => {
  const { root, mode, step, count, box, bed, boat } = mockPrint();
  const { paint, destroy } = mountDockCranes(root);
  const counter = () => count.map(n => n.textContent).join('');
  assert.equal(counter(), '0⁄8');
  mode[1].click();
  paint(0);
  assert.equal(counter(), '0⁄5');
  assert.equal(bed[1].attributes.opacity, '1');
  step[9].click(); // second beat of the second score
  assert.equal(counter(), '2⁄5');
  assert.equal(box[0].attributes.transform, 'translate(1135 560)');
  assert.equal(box[1].attributes.transform, 'translate(655 532)');
  assert.equal(step[9].attributes['aria-current'], 'true');
  paint(.53);
  assert.notEqual(boat[1].attributes.transform, 'translate(0 0)');
  mode[2].click();
  paint(.53 + Number.EPSILON);
  assert.equal(counter(), '8:5');
  assert.equal(boat[1].attributes.transform, 'translate(0 0)');
  assert.equal(mode[2].attributes['aria-pressed'], 'true');
  step[2].click();
  paint(.53);
  assert.equal(counter(), '3⁄8');
  assert.equal(bed[1].attributes.opacity, '0');
  paint(.01);
  assert.equal(counter(), '0⁄8');
  paint(1);
  assert.equal(root.attributes['data-dc-view'], '2');
  paint(.63);
  assert.equal(counter(), '1⁄5');
  destroy();
  destroy();
  assert.ok([...mode, ...step].every(n => n.handlers.size === 0));
  mode[0].click();
  paint(0);
  assert.equal(counter(), '1⁄5');
});
