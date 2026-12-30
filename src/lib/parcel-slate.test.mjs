import test from 'node:test';
import assert from 'node:assert/strict';
import { mountParcelSlate, parcelOrder, parcelResult } from './parcel-slate.mjs';

// Exercise the actual buttons, not a second implementation of the scheduler.
class Part {
  constructor(attributes = {}) {
    this.attributes = attributes;
    this.disabled = false;
    this.textContent = '';
    this.listeners = new Set();
  }
  getAttribute(name) { return this.attributes[name] ?? null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  hasAttribute(name) { return this.getAttribute(name) !== null; }
  addEventListener(type, listener) {
    assert.equal(type, 'click');
    this.listeners.add(listener);
  }
  removeEventListener(type, listener) {
    assert.equal(type, 'click');
    this.listeners.delete(listener);
  }
  click() {
    if (!this.disabled) for (const f of this.listeners) f({ currentTarget: this });
  }
}

function rack(lang = 'zh-CN', moving = true) {
  const root = new Part({ lang });
  const parts = n => Array.from({ length: n }, () => new Part());
  const toggles = ['serial', 'batch', '1', '2', '4'];
  const keys = [...toggles, 'send', 'tick', 'undo', 'reset'];
  const buttons = Object.fromEntries(keys.map(key => {
    const button = new Part({ 'data-ps-action': key });
    if (toggles.includes(key)) button.setAttribute('aria-pressed', 'false');
    return [key, button];
  }));
  const dom = {
    action: Object.values(buttons), pin: parts(8), feed: parts(8), lane: parts(4), copy: parts(3),
    hand: parts(1), cursor: parts(1), count: parts(1), next: parts(1), hint: parts(1),
  };
  const flags = new Set(moving ? ['moving'] : []);
  const classList = { contains: name => flags.has(name) };
  root.ownerDocument = { documentElement: { classList } };
  root.querySelectorAll = selector => dom[selector.slice('[data-ps-'.length, -1)];
  const scene = mountParcelSlate(root);
  return {
    ...scene, dom, buttons, root, flags,
    press: (...actions) => actions.forEach(key => buttons[key].click()),
    beat: () => Number(dom.count[0].textContent),
    active: () => toggles.filter(key => buttons[key].getAttribute('aria-pressed') === 'true'),
    chapter: () => dom.copy.findIndex(node => node.getAttribute('aria-hidden') === 'false'),
    pins: () => dom.pin.map(pin => pin.getAttribute('transform')),
    snapshot: () => JSON.stringify(dom),
  };
}

test('queue order, cyclic destinations, two different kinds of undo', () => {
  const view = rack();
  assert.deepEqual(parcelOrder('serial', 4), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(parcelOrder('batch', 1), parcelOrder('serial', 1));
  assert.deepEqual(parcelOrder('batch', 2), [0, 2, 1, 3, 4, 6, 5, 7]);
  assert.deepEqual(parcelOrder('batch', 4), [0, 2, 4, 6, 1, 3, 5, 7]);
  const feed = () => view.dom.feed.map(node => node.textContent).join('');
  assert.equal(feed(), 'AABBAABB');
  const initial = view.snapshot();
  view.press('tick', 'undo');
  assert.equal(view.snapshot(), initial);
  view.press('send');
  assert.equal(view.dom.next[0].textContent, '1出 → A');
  assert.equal(view.dom.lane[0].getAttribute('data-light'), 'stop');
  assert.match(view.dom.hint[0].textContent, /走一拍/);
  const blocked = view.snapshot();
  view.press('send');
  assert.equal(view.snapshot(), blocked);
  view.press('tick', 'send');
  assert.equal(view.buttons.send.disabled, false);
  assert.equal(view.buttons.tick.disabled, false);
  view.press('undo', 'undo');
  assert.equal(view.snapshot(), blocked);
  view.press('undo');
  assert.equal(view.snapshot(), initial);
  view.press('batch');
  assert.equal(feed(), 'ABABABAB');
  view.press('send', 'send', 'tick', '4');
  assert.equal(view.beat(), 1);
  assert.equal(feed(), 'ABCDABCD');
  const empty = view.snapshot();
  view.press('send', 'tick', 'send', 'reset');
  assert.equal(view.snapshot(), empty);
  view.destroy();
});

for (const [mode, slots, total, fastest] of [
  ['serial', 1, 1, 8], ['serial', 2, 8, 5], ['serial', 4, 8, 5],
  ['batch', 1, 1, 8], ['batch', 2, 34, 4], ['batch', 4, 108, 2],
]) {
  test(`${mode}, ${slots} slots: exactly ${total} complete paths`, () => {
    const view = rack('en');
    view.press(mode, slots);
    let count = 0;
    let minimum = Infinity;
    const used = new Set();
    const order = parcelOrder(mode, slots);
    function visit(sent, beat) {
      assert.equal(view.beat(), beat);
      const slot = Math.floor(order[sent] / 2) % slots;
      const position = `${beat}:${slot}`;
      assert.equal(view.buttons.tick.disabled, sent === 8 || ![...used].some(key => key.startsWith(`${beat}:`)));
      assert.equal(view.buttons.send.disabled, sent === 8 || used.has(position));
      if (sent === 8) {
        assert.equal(view.dom.next[0].textContent, 'All sent');
        count++;
        minimum = Math.min(beat, minimum);
        return;
      }
      const before = view.snapshot();
      for (const action of ['send', 'tick']) {
        if (view.buttons[action].disabled) continue;
        view.press(action);
        if (action === 'send') {
          used.add(position);
          visit(sent + 1, beat);
          used.delete(position);
        } else visit(sent, beat + 1);
        view.press('undo');
        assert.equal(view.snapshot(), before);
      }
    }
    visit(0, 1);
    assert.equal(count, total);
    assert.equal(minimum, fastest);
    view.destroy();
  });
}

test('all 159 leaves have consecutive lexicographic ordinals within their plate and beat count', () => {
  // Independent of the button walk: partition the eight items at every
  // subset of the seven gaps, then discard duplicate (column, lane) pairs.
  const settings = [
    ['serial', 1, 'AAAAAAAA', 1],
    ['serial', 2, 'AABBAABB', 8],
    ['serial', 4, 'AABBCCDD', 8],
    ['batch', 2, 'ABABABAB', 34],
    ['batch', 4, 'ABCDABCD', 108],
  ];
  let checked = 0;
  settings.forEach(([mode, slots, lanes, total], plate) => {
    const groups = Array.from({ length: 9 }, () => []);
    for (let cuts = 0; cuts < 128; cuts++) {
      const columns = [0];
      for (let i = 0; i < 7; i++) columns.push(columns[i] + ((cuts >> i) & 1));
      const cells = new Set(columns.map((column, i) => `${column}:${lanes[i]}`));
      if (cells.size !== 8) {
        assert.throws(() => parcelResult(mode, slots, columns), RangeError);
        continue;
      }
      groups[columns[7] + 1].push(columns);
    }
    assert.equal(groups.flat().length, total);
    groups.forEach((paths, beats) => {
      // All columns are single digits, so array string order is lexicographic.
      paths.sort().forEach((columns, ordinal) => {
        const expected = { plate, beats, ordinal, count: paths.length };
        assert.deepEqual(parcelResult(mode, slots, columns), expected);
        if (slots === 1) assert.deepEqual(parcelResult('batch', 1, columns), expected);
        checked++;
      });
    });
  });
  assert.equal(checked, 159);
});

test('a partial, malformed or non-contiguous schedule cannot name a leaf', () => {
  const valid = Object.freeze([0, 0, 0, 0, 1, 1, 1, 1]);
  const separate = [0, 1, 2, 3, 4, 5, 6, 7];
  assert.throws(() => parcelResult('other', 1, separate), RangeError);
  assert.throws(() => parcelResult('batch', 3, separate), RangeError);
  for (const columns of [
    null, '00001111', valid.slice(0, 7), [...valid, 2],
    [1, 1, 1, 1, 2, 2, 2, 2], [0, 0, 0, 0, 2, 2, 2, 2],
    [0, 1, 0, 0, 1, 1, 1, 1], [0, 0, 0, .5, 1, 1, 1, 1],
    [0, 0, 0, 0, 1, 1, 1, '1'],
  ]) assert.throws(() => parcelResult('batch', 4, columns), RangeError);
  assert.deepEqual(parcelResult('batch', 4, valid), { plate: 4, beats: 2, ordinal: 0, count: 1 });
});

test('only a reader finishing or re-finishing emits a bubbling parcel-result', () => {
  const view = rack();
  const events = [];
  class CustomEvent {
    constructor(type, { detail, bubbles }) {
      this.type = type;
      this.detail = detail;
      this.bubbles = bubbles;
    }
  }
  view.root.ownerDocument.defaultView = { CustomEvent };
  view.root.dispatchEvent = event => events.push(event);
  for (const t of [.45, .85, .45, 1]) view.paint(t);
  // Serial two-slot path [0,1,2,3,3,4,4,5]: take the earliest optional tick.
  view.press('send', 'tick', 'send', 'tick', 'send', 'tick', 'send', 'send', 'tick', 'send', 'send', 'tick');
  assert.equal(events.length, 0);
  view.press('send', 'send');
  view.paint(1);
  assert.equal(events.length, 1);
  assert.ok(events[0] instanceof CustomEvent);
  assert.equal(events[0].type, 'parcel-result');
  assert.equal(events[0].bubbles, true);
  assert.deepEqual(events[0].detail, { plate: 1, beats: 6, ordinal: 2, count: 3 });
  view.press('undo', 'send');
  assert.equal(events.length, 2);
  assert.deepEqual(events[1].detail, events[0].detail);
  for (const flag of ['directing', 'recording']) {
    view.flags.add(flag);
    view.press('undo', 'send');
    view.flags.delete(flag);
    view.paint(1);
    assert.equal(events.length, 2);
  }
  view.press('undo', 'send');
  assert.equal(events.length, 3);
  view.press('reset', 'batch', '4', 'send', 'send', 'send', 'send', 'tick', 'send', 'send', 'send', 'send');
  assert.equal(events.length, 4);
  assert.deepEqual(events[3].detail, { plate: 4, beats: 2, ordinal: 0, count: 1 });
  view.paint(.85);
  view.paint(.45);
  view.destroy();
  view.press('undo', 'send');
  assert.equal(events.length, 4);
});

test('the two rest positions are complete, readable timetables and end in a fresh rack', () => {
  const view = rack();
  const initial = view.pins();
  view.paint(.45);
  assert.equal(view.chapter(), 0);
  assert.deepEqual(view.active(), ['serial', '2']);
  assert.equal(view.beat(), 5);
  assert.deepEqual(view.pins(), [
    'translate(200 292)', 'translate(300 292)', 'translate(300 392)', 'translate(400 392)',
    'translate(400 292)', 'translate(500 292)', 'translate(500 392)', 'translate(600 392)',
  ]);
  view.paint(.85);
  assert.equal(view.chapter(), 1);
  assert.deepEqual(view.active(), ['batch', '4']);
  assert.equal(view.beat(), 2);
  assert.deepEqual(view.pins(), [292, 392, 492, 592].flatMap(y => [
    `translate(200 ${y})`, `translate(300 ${y})`,
  ]));
  view.paint(1);
  assert.equal(view.chapter(), 2);
  assert.deepEqual(view.pins(), initial);
  assert.equal(view.buttons.send.disabled, false);
  assert.equal(view.buttons.tick.disabled, true);
  view.destroy();
});

test('seeking backwards across strokes and both exchanges reproduces every part', () => {
  const view = rack();
  const samples = [0, .044, .055, .21, .47, .493, .52, .55, .588, .83, .88, .907, .94, .96, 1];
  const seen = samples.map(t => {
    view.paint(t);
    return view.snapshot();
  });
  assert.equal(seen[0], seen[1]);
  assert.notEqual(seen[1], seen[2]);
  assert.equal(seen.at(-1), seen.at(-2));
  for (let i = samples.length - 1; i >= 0; i--) {
    view.paint(samples[i]);
    assert.equal(view.snapshot(), seen[i]);
  }
  view.destroy();
});

test('without motion, seeks use seated positions and the controls still work', () => {
  const view = rack('en', false);
  const initial = view.snapshot();
  view.paint(.055);
  assert.equal(view.snapshot(), initial);
  view.paint(.92);
  for (const pose of view.pins()) assert.match(pose, /^translate\(\d+ \d+\)$/);
  view.paint(1);
  view.press('send');
  view.paint(1);
  assert.equal(view.buttons.tick.disabled, false);
  view.destroy();
});

test('manual changes own just this progress; destroy releases clicks and ignores paints', () => {
  const view = rack('en');
  view.paint(.21);
  const automatic = view.snapshot();
  view.press('batch', '4', 'send');
  assert.equal(view.dom.next[0].textContent, '2 in → B');
  const manual = view.snapshot();
  view.paint(.21);
  view.paint(.21 + Number.EPSILON);
  assert.equal(view.snapshot(), manual);
  view.paint(.85);
  view.paint(.21);
  assert.equal(view.snapshot(), automatic);
  view.destroy();
  view.destroy();
  for (const node of view.dom.action) assert.equal(node.listeners.size, 0);
  view.press('batch', 'send');
  view.paint(1);
  assert.equal(view.snapshot(), automatic);
});

test('synchronous result delivery can reset and replay without paint or duplicate completion', () => {
  class CustomEvent {
    constructor(type, { detail, bubbles }) {
      this.type = type;
      this.detail = detail;
      this.bubbles = bubbles;
    }
  }
  const view = rack('en');
  const events = [];
  view.root.ownerDocument.defaultView = { CustomEvent };
  view.root.dispatchEvent = event => {
    events.push(event);
    if (events.length === 1) {
      // Re-enter the board while the original send is still delivering.
      view.press('reset');
      // This is the host's immediate post-event paint at the same progress.
      view.paint(0);
    }
  };
  const finish = expectedEvents => {
    let guard = 0;
    // Stop at the synchronous delivery. The listener may have reset the
    // board, so continuing from button state would start a second game.
    while (events.length < expectedEvents && (!view.buttons.send.disabled || !view.buttons.tick.disabled)) {
      view.press(view.buttons.send.disabled ? 'tick' : 'send');
      assert.ok(++guard < 40);
    }
    assert.equal(events.length, expectedEvents);
  };
  finish(1);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].detail, { plate: 1, beats: 5, ordinal: 0, count: 1 });
  assert.equal(view.beat(), 1);
  assert.equal(view.buttons.send.disabled, false);
  assert.equal(view.buttons.tick.disabled, true);
  view.paint(0);
  assert.equal(events.length, 1);
  assert.equal(view.beat(), 1);
  finish(2);
  assert.equal(events.length, 2);
  assert.deepEqual(events[1].detail, events[0].detail);
  view.paint(0);
  assert.equal(events.length, 2);
  view.destroy();
});

test('a synchronous hand-back to director survives the following paint and cannot emit', () => {
  class CustomEvent {
    constructor(type, { detail, bubbles }) {
      this.type = type;
      this.detail = detail;
      this.bubbles = bubbles;
    }
  }
  const view = rack('en');
  const events = [];
  view.root.ownerDocument.defaultView = { CustomEvent };
  view.root.dispatchEvent = event => {
    events.push(event);
    view.flags.add('directing');
    // The host hands back the current progress, not a new scroll position.
    view.paint(0);
  };
  view.flags.add('directing');
  view.paint(1);
  view.paint(0);
  assert.equal(events.length, 0);
  view.flags.delete('directing');
  let guard = 0;
  // Do not let a synchronous director paint determine whether this helper
  // starts another manual completion.
  while (events.length < 1 && (!view.buttons.send.disabled || !view.buttons.tick.disabled)) {
    view.press(view.buttons.send.disabled ? 'tick' : 'send');
    assert.ok(++guard < 40);
  }
  assert.equal(events.length, 1);
  assert.deepEqual(view.active(), ['serial', '2']);
  assert.equal(view.chapter(), 0);
  assert.equal(view.beat(), 1);
  assert.equal(view.buttons.send.disabled, false);
  const directorView = view.snapshot();
  view.paint(0);
  assert.equal(view.snapshot(), directorView);
  assert.equal(events.length, 1);
  view.destroy();
});

test('recording suppresses a hand completion until replay is explicitly made reader-owned', () => {
  class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init.detail;
      this.bubbles = init.bubbles;
    }
  }
  const view = rack('en');
  const events = [];
  view.root.ownerDocument.defaultView = { CustomEvent };
  view.root.dispatchEvent = event => events.push(event);
  view.flags.add('recording');
  let guard = 0;
  while (!view.buttons.send.disabled || !view.buttons.tick.disabled) {
    view.press(view.buttons.send.disabled ? 'tick' : 'send');
    assert.ok(++guard < 40);
  }
  assert.equal(events.length, 0);
  view.flags.delete('recording');
  view.press('reset');
  guard = 0;
  while (!view.buttons.send.disabled || !view.buttons.tick.disabled) {
    view.press(view.buttons.send.disabled ? 'tick' : 'send');
    assert.ok(++guard < 40);
  }
  assert.equal(events.length, 1);
  view.destroy();
});

test('two mounted boards keep hand results, replay, and reset state isolated', () => {
  class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init.detail;
      this.bubbles = init.bubbles;
    }
  }
  const left = rack('en');
  const right = rack('en');
  const leftEvents = [];
  const rightEvents = [];
  left.root.ownerDocument.defaultView = { CustomEvent };
  right.root.ownerDocument.defaultView = { CustomEvent };
  left.root.dispatchEvent = event => leftEvents.push(event);
  right.root.dispatchEvent = event => rightEvents.push(event);
  const rightInitial = right.snapshot();
  right.press('send', 'reset');
  assert.equal(right.snapshot(), rightInitial);
  const finish = view => {
    let guard = 0;
    while (!view.buttons.send.disabled || !view.buttons.tick.disabled) {
      view.press(view.buttons.send.disabled ? 'tick' : 'send');
      assert.ok(++guard < 40);
    }
  };
  finish(left);
  assert.equal(leftEvents.length, 1);
  assert.equal(rightEvents.length, 0);
  assert.equal(right.snapshot(), rightInitial);
  right.press('reset');
  assert.equal(leftEvents.length, 1);
  finish(right);
  assert.equal(leftEvents.length, 1);
  assert.equal(rightEvents.length, 1);
  assert.deepEqual(rightEvents[0].detail, leftEvents[0].detail);
  left.destroy();
  right.destroy();
});

test('recording reclaims an equal-position manual frame without publishing a result', () => {
  class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init.detail;
      this.bubbles = init.bubbles;
    }
  }
  const view = rack('en');
  const events = [];
  view.root.ownerDocument.defaultView = { CustomEvent };
  view.root.dispatchEvent = event => events.push(event);
  view.flags.add('recording');
  let guard = 0;
  while (!view.buttons.send.disabled || !view.buttons.tick.disabled) {
    view.press(view.buttons.send.disabled ? 'tick' : 'send');
    assert.ok(++guard < 40);
  }
  assert.equal(events.length, 0);
  assert.equal(view.beat(), 5);
  assert.equal(view.buttons.send.disabled, true);
  // Same progress, but now an explicit recording paint must reclaim the frame.
  view.paint(0);
  assert.equal(events.length, 0);
  assert.equal(view.beat(), 1);
  assert.equal(view.buttons.send.disabled, false);
  assert.equal(view.buttons.tick.disabled, true);
  assert.deepEqual(view.active(), ['serial', '2']);
  view.destroy();
});
