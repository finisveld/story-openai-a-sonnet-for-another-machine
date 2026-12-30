import test from 'node:test';
import assert from 'node:assert/strict';
import { mountSeedRibbons } from './seed-ribbons.mjs';
import { mountClassMotion } from './class-motion.mjs';

// Small DOM surface for the two public mounts. Snapshot only observable writes,
// not any private playhead or selection state.
function fixture() {
  let focused;
  function node(children = {}) {
    const vars = {}, attrs = {}, listeners = new Map();
    return {
      vars, attrs, disabled: false, hidden: false,
      style: {
        setProperty(k, v) { vars[k] = v; },
        removeProperty(k) { delete vars[k]; },
      },
      setAttribute(k, v) { attrs[k] = v; },
      removeAttribute(k) { delete attrs[k]; },
      querySelector: k => children[k],
      querySelectorAll: k => children[k],
      addEventListener(k, fn) { listeners.set(k, fn); },
      removeEventListener(k, fn) { if (listeners.get(k) === fn) listeners.delete(k); },
      emit(k, event) { listeners.get(k)?.(event); },
      focus(options) { assert.equal(options.preventScroll, true); focused = this; },
    };
  }
  const seeds = [], runs = [], notes = [];
  const strips = [0, 1, 2].map(i => {
    seeds[i] = node();
    seeds[i].attrs['aria-pressed'] = 'false';
    notes[i] = node();
    notes[i].hidden = true;
    runs[i] = Array.from({ length: 16 }, () => node());
    return node({ '.sr-seed': seeds[i], '.sr-cell': runs[i] });
  });
  const sight = node();
  const machine = node({ '.sr-strip': strips, '.sr-sight': sight, '.sr-note': notes });
  const root = node({ '.sr-machine': machine, ':scope > .class-stage': node() });
  const flags = new Set();
  root.dataset = { motion: 'ribbons' };
  root.ownerDocument = {
    defaultView: { scrollY: 0 }, documentElement: { classList: { contains: k => flags.has(k) } },
  };
  function click(button) {
    const event = { type: 'click', currentTarget: root, target: { closest: selector => selector === 'button' ? button : null } };
    root.emit('click', event);
    machine.emit('click', event);
  }
  function key(target, key) {
    focused = null;
    machine.emit('keydown', { target, key, preventDefault() {} });
    return focused;
  }
  function selected() {
    const pressed = seeds.map(b => b.attrs['aria-pressed'] === 'true');
    assert.ok(pressed.filter(Boolean).length <= 1);
    assert.deepEqual(pressed, notes.map(n => !n.hidden));
    return pressed.indexOf(true);
  }
  function snapshot() {
    return [machine, sight, ...strips, ...seeds, ...notes, ...runs.flat()].map(n =>
      [{ ...n.vars }, { ...n.attrs }, n.disabled, n.hidden]);
  }
  return { root, flags, runs, strips, seeds, machine, sight, click, key, selected, snapshot };
}

test('all 16 synchronized strikes finish by 56%, without revealing any ending early', () => {
  const f = fixture();
  const scene = mountSeedRibbons(f.root);
  const counts = new Set();
  let angle = 0;
  for (let tick = 0; tick <= 560; tick++) {
    scene.paint(tick / 1000);
    const count = f.runs[0].filter(cell => !cell.disabled).length;
    counts.add(count);
    assert.equal(f.selected(), -1);
    assert.equal(f.machine.vars['--sr-focus'], '0');
    assert.ok(f.strips.every(strip => strip.vars['--sr-weight'] === '0'));
    for (const run of f.runs) {
      run.forEach((cell, i) => {
        assert.equal(cell.disabled, i >= count);
        assert.deepEqual(cell.vars, f.runs[0][i].vars);
        if (i < count - 1) assert.equal(cell.vars['--sr-ink'] ?? '1', '1');
      });
    }
    const next = parseFloat(f.machine.vars['--sr-turn']);
    assert.ok(next >= angle);
    angle = next;
  }
  assert.deepEqual([...counts], Array.from({ length: 17 }, (_, i) => i));
  assert.equal(angle, 240);
  assert.equal(f.sight.vars['--sr-lit'], '0');
  assert.ok(f.runs.flat().every(c => !c.disabled && (c.vars['--sr-ink'] ?? '1') === '1'));
});

test('each note, tag and marked-ink wash share one absolute envelope; final view is neutral', () => {
  const f = fixture();
  const scene = mountSeedRibbons(f.root);
  scene.paint(.56);
  const overview = f.snapshot();
  for (const [i, start] of [.56, .68, .8].entries()) {
    let hold;
    for (const [offset, weight] of [[.006, .5], [.016, 1], [.06, 1], [.104, 1], [.114, .5]]) {
      scene.paint(start + offset);
      assert.equal(f.selected(), i);
      assert.equal(+f.machine.vars['--sr-focus'], weight);
      assert.deepEqual(f.strips.map(strip => +strip.vars['--sr-weight']), [0, 1, 2].map(j => i === j ? weight : 0));
      assert.ok(f.runs.flat().every(c => !c.disabled && (c.vars['--sr-ink'] ?? '1') === '1'));
      if (weight === 1) {
        hold ??= f.snapshot();
        assert.deepEqual(f.snapshot(), hold);
      }
    }
  }
  for (const t of [.92, .95, 1]) {
    scene.paint(t);
    assert.equal(f.selected(), -1);
    assert.deepEqual(f.snapshot(), overview);
  }
});

test('fractional impressions, reverse seeks and repeated poses match a fresh mount', () => {
  const f = fixture();
  const scene = mountSeedRibbons(f.root);
  const midStrike = .035 * 9.325;
  for (const t of [.288, .3, .56, .566, .7, .91, 1, midStrike, .01, .74, .74, .686, 0, midStrike]) {
    scene.paint(t);
    const direct = fixture();
    mountSeedRibbons(direct.root).paint(t);
    assert.deepEqual(f.snapshot(), direct.snapshot());
  }
  assert.equal(f.runs[2][9].vars['--sr-ink'], '0.5');
  assert.equal(f.sight.vars['--sr-y'], '900%');
});

test('paper focus, row comparison and keyboard movement respect the printed boundary', () => {
  const f = fixture();
  const original = f.snapshot();
  const scene = mountSeedRibbons(f.root);
  scene.paint(.2625); // seven complete cycles plus the eighth impression
  const automatic = f.snapshot();
  f.click(f.seeds[2]);
  assert.equal(f.selected(), 2);
  assert.equal(f.key(f.runs[0][0], 'End'), f.runs[0][7]);
  assert.equal(f.key(f.runs[0][7], 'ArrowRight'), f.runs[1][7]);
  assert.equal(f.key(f.runs[1][7], 'ArrowDown'), null);
  f.click(f.runs[1][3]);
  f.click(f.seeds[0]);
  f.click(f.runs[2][12]);
  assert.equal(f.selected(), 0);
  for (const run of f.runs) {
    assert.deepEqual(run.filter(c => c.attrs['aria-current'] === 'true'), [run[3]]);
  }
  assert.equal(f.sight.vars['--sr-y'], '300%');
  scene.paint(.2625);
  assert.deepEqual(f.snapshot(), automatic);
  f.click(f.runs[0][4]);
  scene.destroy();
  f.click(f.seeds[0]);
  assert.deepEqual(f.snapshot(), original);
});

test('manual notes are immediate even on blank paper; marked positions stay independent of comparison', () => {
  const f = fixture();
  // The template annotates cells, never substrings. Model the same three
  // groups and inspect the weight and enabled state that CSS consumes.
  const groups = [[7, 8, 9, 10, 11, 12, 13, 14, 15], [2, 3, 4, 5, 6, 7], [13, 14]];
  groups.forEach((positions, col) => {
    for (const j of positions) f.runs[col][j].attrs['data-highlight'] = 'true';
  });
  const visibleMarks = () => f.runs.map((run, col) => run.flatMap((cell, j) =>
    cell.attrs['data-highlight'] && !cell.disabled && +f.strips[col].vars['--sr-weight'] ? [j] : []));
  const scene = mountSeedRibbons(f.root);
  scene.paint(0);
  f.click(f.seeds[0]);
  assert.equal(f.selected(), 0);
  assert.equal(f.machine.vars['--sr-focus'], '1');
  assert.deepEqual(visibleMarks(), [[], [], []]);
  scene.paint(.3);
  assert.equal(f.selected(), -1);
  f.click(f.seeds[0]);
  assert.deepEqual(visibleMarks(), [[7, 8], [], []]);
  scene.paint(.62);
  assert.deepEqual(visibleMarks(), [groups[0], [], []]);
  scene.paint(.74);
  assert.deepEqual(visibleMarks(), [[], groups[1], []]);
  scene.paint(.86);
  assert.deepEqual(visibleMarks(), [[], [], groups[2]]);
  scene.paint(1);
  assert.deepEqual(visibleMarks(), [[], [], []]);
  f.click(f.seeds[2]);
  f.click(f.runs[2][13]);
  assert.ok(f.runs.every(run => run[13].attrs['aria-current'] === 'true'));
  assert.deepEqual(visibleMarks(), [[], [], groups[2]]);
  f.key(f.runs[2][13], 'Escape');
  assert.ok(f.runs.every(run => !run[13].attrs['aria-current']));
  assert.equal(f.sight.vars['--sr-lit'], '0');
  assert.equal(f.selected(), 2);
  assert.deepEqual(visibleMarks(), [[], [], groups[2]]);
});

test('public driver keeps manual edits until scroll; recording can reclaim the same frame', () => {
  const f = fixture();
  let follow;
  const dispose = mountClassMotion([f.root], new Map([['ribbons', mountSeedRibbons]]),
    (root, stage, callback) => { follow = callback; return () => {}; }, { matches: true });
  const seek = progress => follow({ progress, travel: 45500 });
  seek(.4);
  f.click(f.seeds[0]);
  f.click(f.runs[0][2]);
  seek(.401);
  assert.equal(f.selected(), 0);
  f.root.ownerDocument.defaultView.scrollY++;
  seek(.41);
  assert.equal(f.selected(), -1);
  seek(.74);
  assert.equal(f.selected(), 1);
  const pose = f.snapshot();
  f.click(f.seeds[2]);
  f.flags.add('recording');
  seek(.74);
  assert.deepEqual(f.snapshot(), pose);
  dispose();
});
