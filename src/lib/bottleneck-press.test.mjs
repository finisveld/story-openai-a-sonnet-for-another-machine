import test from 'node:test';
import assert from 'node:assert/strict';
import { mountBottleneckPress, pressCue, pressRuns } from './bottleneck-press.mjs';

test('both tracks share a 12-beat ruler; / is a stall, . is unused tape', () => {
  function tape(spans) {
    let text = '';
    for (const { start, end, letter } of spans) {
      assert.equal(start, text.length);
      assert.ok(end > start);
      text += (letter || '/').repeat(end - start);
    }
    return text.padEnd(12, '.');
  }
  assert.deepEqual(pressRuns.map(r => [r.slots, r.beats, ...r.lanes.map(tape)]), [
    [1, 12, 'A//B//C//D..', '/AA/BB/CC/DD'],
    [2, 9, 'AB/C/D......', '/AABBCCDD...'],
    [4, 9, 'ABCD........', '/AABBCCDD...']
  ]);
});

test('a slot is reserved throughout the write; two slots attain the writer lower bound', () => {
  for (const { blocks, slots, beats } of pressRuns) {
    assert.equal(blocks.length, 4);
    for (const [i, b] of blocks.entries()) {
      assert.ok(b.write >= b.read + 1);
      assert.equal(b.end, b.write + 2);
      assert.equal(b.write, Math.max(b.read + 1, blocks[i - 1]?.end ?? 0));
    }
    for (let t = 0; t < beats; t++) {
      const inUse = blocks.filter(b => b.read <= t && t < b.end);
      assert.ok(inUse.length <= slots);
      assert.equal(new Set(inUse.map(b => b.slot)).size, inUse.length);
      assert.ok(inUse.filter(b => b.read === t).length <= 1);
      assert.ok(inUse.filter(b => b.write <= t).length <= 1);
      if (t < blocks.at(-1).read && !inUse.some(b => b.read === t)) {
        assert.equal(inUse.length, slots, 'reader must not stall with a free socket');
      }
    }
    assert.equal(blocks.at(-1).end, beats);
    if (slots >= 2) assert.equal(beats, 1 + 2 * blocks.length);
  }
});

test('all passes use a common clock, with complete proofs at the cuts and both endpoints', () => {
  for (const [index, start] of [2, 17, 29].entries()) {
    const { beats } = pressRuns[index];
    for (let beat = 0; beat <= beats; beat += 0.5) {
      assert.deepEqual(pressCue((start + beat) / 40), { index, beat, rewind: 0 });
    }
    assert.deepEqual(pressCue((start + beats + 1) / 40), { index, beat: beats, rewind: 0 });
    assert.equal(pressCue((start - 0.5) / 40).rewind, 0.5);
  }
  assert.deepEqual(pressCue(0), { index: 0, beat: 12, rewind: 0 });
  assert.deepEqual(pressCue(1), { index: 2, beat: 9, rewind: 0 });
  assert.deepEqual(pressCue(0.4), { index: 1, beat: 9, rewind: 0 });
  assert.deepEqual(pressCue(0.7), { index: 2, beat: 9, rewind: 0 });
});

// A small, synchronous, root-local DOM. No document/window globals, timing or
// layout APIs: a seek has to finish the entire drawing before it returns.
function fixture(moving = true) {
  function node(attrs = {}) {
    const clicks = new Set();
    return {
      attrs, clicks, textContent: '',
      getAttribute: name => attrs[name] ?? null,
      setAttribute(name, value) { attrs[name] = String(value); },
      addEventListener(name, fn) { assert.equal(name, 'click'); clicks.add(fn); },
      removeEventListener(name, fn) { assert.equal(name, 'click'); clicks.delete(fn); },
      click() { for (const fn of clicks) fn({ currentTarget: this }); }
    };
  }
  const list = n => Array.from({ length: n }, () => node());
  const cases = pressRuns.map((_, i) => node({ 'data-bp-case': String(i) }));
  const sockets = pressRuns.map(r => list(r.slots).map(cell => {
    const label = node();
    cell.querySelector = name => { assert.equal(name, 'text'); return label; };
    return cell;
  }));
  const parts = {
    pick: list(3), cycle: list(2), case: cases, wheel: list(2), drum: list(2), read: list(4), write: list(4),
    rack: sockets.map(cells => ({ querySelectorAll(selector) {
      assert.equal(selector, '[data-bp-cell]');
      return cells;
    } }))
  };
  const properties = {};
  const field = { style: { setProperty(k, v) { properties[k] = v; } } };
  const root = {
    ownerDocument: { documentElement: { classList: { contains: name => moving && name === 'moving' } } },
    querySelector(name) { assert.equal(name, '[data-bp-field]'); return field; },
    querySelectorAll(selector) { return parts[selector.slice(9, -1)]; }
  };
  function snapshot() {
    const values = (group, attr) => parts[group].map(el => el.getAttribute(attr));
    return {
      pressed: values('pick', 'aria-pressed'), hidden: values('case', 'aria-hidden'),
      read: values('read', 'height').map(Number), write: values('write', 'height').map(Number),
      wheels: values('wheel', 'transform'), drums: values('drum', 'transform'),
      loads: sockets.map(cells => cells.map(c => c.querySelector('text').textContent + c.getAttribute('data-load'))),
      ...properties
    };
  }
  return { root, buttons: parts.pick, rollers: parts.cycle, snapshot, scene: mountBottleneckPress(root) };
}

test('at beat 1½ two inks turn independently; at beat 3 socket A passes directly to C', () => {
  const { scene, snapshot } = fixture();
  scene.paint(18.5 / 40);
  const shot = snapshot();
  assert.deepEqual(shot.hidden, ['true', 'false', 'true']);
  assert.deepEqual(shot.read, [160, 80, 0, 0]);
  assert.deepEqual(shot.write, [40, 0, 0, 0]);
  assert.deepEqual(shot.wheels, ['rotate(135)', 'rotate(22.5)']);
  assert.deepEqual(shot.drums, ['translate(0 28)', 'translate(0 14)']);
  assert.deepEqual(shot.loads[1], ['Awrite', 'Bread']);
  assert.equal(shot['--bp-at'], '12.5%');
  scene.paint(20 / 40);
  assert.deepEqual(snapshot().loads[1], ['Cread', 'Bwrite']);
  scene.paint(32.5 / 40);
  assert.deepEqual(snapshot().loads[2], ['', 'Bwrite', 'Cread', 'Dread']);
  scene.destroy();
});

test('direct seeks, reverse playback and repeated endpoints reproduce identical frames', () => {
  const { scene, snapshot } = fixture();
  const opening = snapshot();
  const times = [0, 1.5, 6.25, 14, 16, 18, 21.25, 28, 28.25, 30, 36.75, 40].map(n => n / 40);
  const shots = times.map(t => { scene.paint(t); return snapshot(); });
  assert.deepEqual(shots[0], opening);
  for (let i = times.length - 1; i >= 0; i--) {
    scene.paint(times[i]);
    scene.paint(times[i]);
    assert.deepEqual(snapshot(), shots[i]);
  }
  scene.paint(1.25);
  assert.deepEqual(snapshot(), shots.at(-1));
  scene.paint(-1);
  assert.deepEqual(snapshot(), opening);
  scene.destroy();
});

test('a manual proof survives a same-place refresh but not a subsequent scroll', () => {
  const { buttons, scene, snapshot } = fixture();
  scene.paint(0.5);
  buttons[2].click();
  const manual = snapshot();
  assert.deepEqual(manual.pressed, ['false', 'false', 'true']);
  assert.deepEqual(manual.write, [160, 160, 160, 160]);
  scene.paint(0.5);
  scene.paint(0.5 + Number.EPSILON);
  assert.deepEqual(snapshot(), manual);
  scene.paint(0.499);
  assert.deepEqual(snapshot().pressed, ['false', 'true', 'false']);
  buttons[0].click();
  scene.paint(0.51);
  assert.deepEqual(snapshot().pressed, ['false', 'true', 'false']);
  scene.destroy();
});

test('either roller advances the same proofs as the buttons, including 4 → 1 in still mode', () => {
  const { buttons, rollers, scene, snapshot } = fixture(false);
  const [one, two, four] = buttons.map(button => {
    button.click();
    return snapshot();
  });
  rollers[1].click();
  assert.deepEqual(snapshot(), one);
  rollers[0].click();
  assert.deepEqual(snapshot(), two);
  rollers[1].click();
  scene.paint(0);
  assert.deepEqual(snapshot(), four);
  buttons[0].click();
  rollers[1].click();
  assert.deepEqual(snapshot(), two);
  scene.destroy();
});

test('roller steps from the displayed scroll frame; repaint holds and reverse seeking resumes', () => {
  const { rollers, scene, snapshot } = fixture();
  const opening = snapshot();
  scene.paint(18.5 / 40);
  assert.deepEqual(snapshot().pressed, ['false', 'true', 'false']);
  assert.ok(rollers.every(r => r.getAttribute('transform') === null));
  rollers[0].click();
  const selected = snapshot();
  assert.deepEqual(selected.pressed, ['false', 'false', 'true']);
  scene.paint(18.5 / 40 + Number.EPSILON);
  assert.deepEqual(snapshot(), selected);
  scene.paint(0.4);
  assert.deepEqual(snapshot().pressed, ['false', 'true', 'false']);
  scene.paint(32.5 / 40);
  rollers[1].click();
  assert.deepEqual(snapshot(), opening);
  scene.destroy();
});

test('still mode keeps the reader’s choice; teardown is idempotent and remount is clean', () => {
  const { root, buttons, rollers, scene, snapshot } = fixture(false);
  const initial = snapshot();
  buttons[1].click();
  scene.paint(0.1);
  scene.paint(1);
  assert.deepEqual(snapshot().pressed, ['false', 'true', 'false']);
  scene.destroy();
  scene.destroy();
  assert.ok(buttons.every(b => b.disabled && b.clicks.size === 0));
  assert.ok(rollers.every(r => r.getAttribute('pointer-events') === 'none' && r.clicks.size === 0));
  scene.paint(0.7);
  buttons[2].click();
  rollers[0].click();
  assert.deepEqual(snapshot(), initial);
  const again = mountBottleneckPress(root);
  assert.ok(buttons.every(b => !b.disabled && b.clicks.size === 1));
  assert.ok(rollers.every(r => r.getAttribute('pointer-events') === 'fill' && r.clicks.size === 1));
  rollers[0].click();
  assert.deepEqual(snapshot().pressed, ['false', 'true', 'false']);
  again.destroy();
});
