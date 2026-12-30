import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { houseFrame, housePrefix, houseStill, mountHousePack, poseStyle } from './house-pack.mjs';

test('stable local fragment names; the component leaves CSS and mounting to the bundle', () => {
  assert.equal(housePrefix(), 'hp-main-');
  const first = housePrefix('卷 / 2');
  assert.match(first, /^hp-[A-Za-z0-9_-]+-$/);
  assert.notEqual(housePrefix(' '), housePrefix('_20_'));
  assert.notEqual(housePrefix(1), housePrefix(2));
  assert.equal(housePrefix('卷 / 2'), first);
  const source = readFileSync(new URL('../components/HousePack.astro', import.meta.url), 'utf8');
  assert.match(source, /housePrefix\(Astro\.props\.instance\)/);
  assert.doesNotMatch(source, /Math\.random|randomUUID|<script\b|<style\b|\.css['"]|mountHousePack\s*\(/i);
  assert.match(source, /data-hp-count=\{count\}>\{count\}/);
});

const trims = { wide: [600, 320], tall: [300, 500] };
const radians = degrees => degrees * Math.PI / 180;

function bounds(p) {
  const c = Math.abs(Math.cos(radians(p.angle)));
  const s = Math.abs(Math.sin(radians(p.angle)));
  const dx = 50 * p.width * c + 74 * p.scale * s;
  const dy = 50 * p.width * s + 74 * p.scale * c;
  return { left: p.x - dx, right: p.x + dx, top: p.y - dy, bottom: p.y + dy };
}

test('one pile at both ends, with a stable rest on each side', () => {
  const pile = houseFrame(0);
  for (const t of [0.01, 0.99, 1]) assert.deepEqual(houseFrame(t), pile);
  assert.equal(pile.ready, false);
  assert.equal(pile.cards.length, 52);
  assert.equal(new Set(pile.cards.map(poseStyle)).size, 52);
  assert.ok(pile.cards.every(card => !card.face));
  assert.ok(pile.groups.every(group => !group.caption));
});

test('all 52 selvedge diamonds can actually be counted during the open pause', () => {
  const frame = houseFrame(0.22);
  assert.deepEqual(frame, houseFrame(0.78));
  assert.ok(frame.ready);
  assert.equal(frame.ink, 1);
  assert.ok(frame.cards.every(card => !card.face));
  assert.deepEqual([0, 1, 2].map(g => frame.cards.filter(c => c.group === g).length), [26, 13, 13]);
  for (const trim of Object.keys(trims)) {
    const poses = frame.cards.map(card => card[trim]);
    poses.forEach((p, i) => {
      // The small lozenge in the right border is centred at (41, 0).
      const x = p.x + 41 * p.width * Math.cos(radians(p.angle));
      const y = p.y + 41 * p.width * Math.sin(radians(p.angle));
      for (const q of poses.slice(i + 1)) {
        // Project the mark into every subsequent (overprinting) block.
        const c = Math.cos(radians(q.angle));
        const s = Math.sin(radians(q.angle));
        const localX = ((x - q.x) * c + (y - q.y) * s) / q.width;
        const localY = ((y - q.y) * c - (x - q.x) * s) / q.scale;
        assert.ok(Math.abs(localX) > 53 || Math.abs(localY) > 77, `${trim}, leaf ${i}`);
      }
    });
  }
});

test('every leaf has exposed ink during a grouped seek, including the six edge-on turns', () => {
  const times = [0.2745, 0.3895, 0.4485, 0.5515, 0.6105, 0.7255];
  for (let step = 198; step <= 802; step++) times.push(step / 1000);
  for (const t of times) {
    const frame = houseFrame(t);
    assert.equal(frame.ink, 1);
    for (const trim of Object.keys(trims)) {
      const blocks = frame.cards.map(card => {
        const p = card[trim];
        const c = Math.cos(radians(p.angle));
        const s = Math.sin(radians(p.angle));
        assert.ok(p.width >= 0.139, `vanishing leaf on ${trim} at ${t}`);
        if (trim === 'tall') {
          // Leave 100 / 600 of the width clear for the three printed numbers.
          const b = bounds(p);
          assert.ok(b.bottom < -87.5 || b.left > -200, `number column at ${t}`);
        }
        // Probe the woven right edge, or the centre of an upturned card.
        const offset = card.face ? 0 : 41 * p.width;
        return { ...p, c, s, markX: p.x + offset * c, markY: p.y + offset * s };
      });
      for (let i = 0; i < blocks.length; i++) {
        const { markX, markY } = blocks[i];
        for (let j = i + 1; j < blocks.length; j++) {
          const q = blocks[j];
          const x = markX - q.x;
          const y = markY - q.y;
          // A clear point with margin outside every later rotated rectangle
          // cannot be hidden by their union. Include allowance for CSS rounding.
          const gapX = Math.abs(x * q.c + y * q.s) - 50 * q.width;
          const gapY = Math.abs(y * q.c - x * q.s) - 74 * q.scale;
          if (Math.max(gapX, gapY) < 1) assert.fail(`${trim} at ${t}: ${j} covers ${i}`);
        }
      }
    }
  }
});

test('each interlude turns just the last leaf of its own group, without cloning it', () => {
  const open = houseFrame(0.22);
  [houseStill, 0.5, 0.66].forEach((t, group) => {
    const frame = houseFrame(t);
    const index = [25, 38, 51][group];
    assert.equal(frame.cards.length, 52);
    assert.equal(frame.cards[index].group, group);
    assert.ok(frame.cards[index].face);
    assert.equal(frame.groups[group].caption, 1);
    assert.deepEqual(frame.groups.map(g => g.selected), [0, 1, 2].map(i => i === group));
    frame.cards.forEach((card, i) => {
      if (i !== index) assert.deepEqual(card, open.cards[i]);
    });
  });
});

test('rotated corners stay within both cuts throughout the track; captions have their own space', () => {
  for (let step = 0; step <= 1000; step++) {
    const frame = houseFrame(step / 1000);
    assert.ok(frame.cards.filter(c => c.face).length <= 1);
    for (const [trim, [w, h]] of Object.entries(trims)) {
      const seal = frame.seal[trim];
      assert.ok(Math.abs(seal.x) + 87 * seal.scale < w && Math.abs(seal.y) + 87 * seal.scale < h);
      for (const card of frame.cards) {
        const b = bounds(card[trim]);
        assert.ok(b.left > -w && b.right < w && b.top > -h && b.bottom < h,
          `${trim} corner outside at ${step}/1000`);
        if (card.face && frame.groups[card.group].caption > 0) {
          // .hp-aside begins 79% down the wide trim, 51% across the tall one.
          assert.ok(trim === 'wide' ? b.bottom < 185.6 : b.right < 6, `${trim} note at ${step}/1000`);
        }
      }
    }
  }
});

// Only the mount boundary needs a DOM. Deliberately provide no layout APIs.
function element() {
  const attrs = new Map();
  const clicks = new Set();
  return {
    clicks, disabled: true,
    getAttribute: key => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, String(value)),
    removeAttribute: key => attrs.delete(key),
    addEventListener(name, fn) { assert.equal(name, 'click'); clicks.add(fn); },
    removeEventListener(name, fn) { assert.equal(name, 'click'); clicks.delete(fn); },
    click() { if (!this.disabled) clicks.forEach(fn => fn()); },
  };
}

function mount(view, classes = ['moving']) {
  const modes = new Set(classes);
  const documentElement = { classList: { contains: name => modes.has(name) } };
  const cards = Array.from({ length: 52 }, element);
  const buttons = Array.from({ length: 3 }, element);
  const captions = Array.from({ length: 3 }, element);
  const seal = element();
  const selectors = { '[data-hp-card]': cards, '[data-hp-pick]': buttons, '[data-hp-caption]': captions };
  const vars = new Map();
  const root = {
    ...element(), ownerDocument: { defaultView: view, documentElement },
    style: { setProperty: (k, v) => vars.set(k, v), removeProperty: k => vars.delete(k) },
    querySelector: selector => selector === '[data-hp-seal]' ? seal : null,
    querySelectorAll: selector => selectors[selector],
  };
  const snapshot = () => ({
    cards: cards.map(node => [node.getAttribute('style'), node.getAttribute('data-hp-side')]),
    seal: seal.getAttribute('style'), ink: vars.get('--hp-ink'),
    buttons: buttons.map(node => [node.disabled, node.getAttribute('aria-pressed')]),
    notes: captions.map(node => node.getAttribute('style')),
  });
  return { root, modes, buttons, snapshot, ...mountHousePack(root) };
}

test('director: jump from a closed pack straight back to 26/13/13 without any intermediate paints', () => {
  const a = mount(undefined, ['directing']);
  a.paint(0.22);
  const grouped = a.snapshot();
  assert.equal(grouped.ink, '1.000');
  const open = houseFrame(0.22);
  const counts = [0, 0, 0];
  grouped.cards.forEach(([style, side], i) => {
    assert.equal(style, poseStyle(open.cards[i]));
    assert.notEqual(side, 'face');
    counts[open.cards[i].group]++;
  });
  assert.deepEqual(counts, [26, 13, 13]);
  assert.equal(new Set(grouped.cards.map(([style]) => style)).size, 52);
  for (const target of [0.78, 0.22]) {
    a.paint(1);
    assert.equal(a.snapshot().ink, '0.000');
    assert.deepEqual(a.snapshot().cards.map(([style]) => style), houseFrame(0).cards.map(poseStyle));
    a.paint(target);
    assert.deepEqual(a.snapshot(), grouped);
  }
  const times = [0, 0.142, 0.22, 0.2745, 0.34, 0.415, 0.5, 0.608, 0.66, 0.78, 0.91, 1];
  const forward = times.map(t => { a.paint(t); return a.snapshot(); });
  for (let i = times.length - 1; i >= 0; i--) {
    a.paint(times[i]);
    assert.deepEqual(a.snapshot(), forward[i]);
  }
  a.destroy();
});

test('only directing takes back the same frame, including a completed or pending hand turn', () => {
  const queue = new Map();
  const a = mount({
    requestAnimationFrame(fn) { queue.set(1, fn); return 1; },
    cancelAnimationFrame(key) { queue.delete(key); },
  });
  const canonical = mount(undefined, ['moving', 'directing']);
  a.paint(0.5);
  canonical.paint(0.5);
  a.buttons[0].click();
  a.paint(0.5);
  assert.equal(queue.size, 1);
  a.modes.add('directing');
  a.paint(0.5);
  assert.equal(queue.size, 0);
  assert.deepEqual(a.snapshot(), canonical.snapshot());
  a.buttons[2].click();
  assert.equal(queue.size, 0);
  assert.ok(a.buttons.every(button => button.disabled));
  a.modes.clear();
  a.paint(0.5);
  a.buttons[2].click();
  a.paint(0.5);
  assert.equal(queue.size, 0);
  assert.equal(a.snapshot().cards[51][1], 'face');
  a.modes.add('directing');
  a.paint(0.5);
  assert.deepEqual(a.snapshot(), canonical.snapshot());
  a.destroy();
  canonical.destroy();
});

test('manual override survives a repeated paint and rounding noise, then yields to scroll in either direction', () => {
  const a = mount();
  const b = mount();
  a.paint(0.5);
  const automatic = a.snapshot();
  a.buttons[2].click();
  const chosen = a.snapshot();
  assert.equal(chosen.buttons[2][1], 'true');
  assert.equal(chosen.cards[51][1], 'face');
  assert.equal(chosen.notes[2], 'opacity:1.000');
  a.paint(0.5);
  a.paint(0.5 + Number.EPSILON);
  assert.deepEqual(a.snapshot(), chosen);
  a.paint(0.501);
  assert.deepEqual(a.snapshot(), automatic);
  a.buttons[0].click();
  a.paint(0.5);
  assert.deepEqual(a.snapshot(), automatic);
  for (const t of [0.91, 0.413, 1, 0.165, 0, 0.413, 0.22]) {
    b.paint(1 - t);
    b.paint(t);
    a.paint(t);
    assert.deepEqual(a.snapshot(), b.snapshot());
  }
  a.paint(-1);
  assert.ok(a.buttons.every(b => b.disabled));
  const closed = a.snapshot();
  a.paint(2);
  assert.deepEqual(a.snapshot(), closed);
  assert.notDeepEqual(b.snapshot(), closed);
  a.destroy();
  b.destroy();
});

test('one hand-turn clock at a time; interrupted and destroyed instances release their work', () => {
  const queue = new Map();
  let id = 0;
  const a = mount({
    requestAnimationFrame(fn) { queue.set(++id, fn); return id; },
    cancelAnimationFrame(key) { queue.delete(key); },
  });
  function tick(time) {
    assert.equal(queue.size, 1);
    const [key, fn] = queue.entries().next().value;
    queue.delete(key);
    fn(time);
  }
  a.buttons[1].click();
  tick(0);
  tick(150);
  a.buttons[2].click();
  a.paint(houseStill);
  tick(175);
  tick(800);
  assert.equal(queue.size, 0);
  assert.equal(a.snapshot().buttons[2][1], 'true');
  a.buttons[0].click();
  a.paint(0.5);
  assert.equal(queue.size, 0);
  assert.equal(a.snapshot().buttons[1][1], 'true');
  a.buttons[2].click();
  tick(900);
  a.destroy();
  assert.equal(queue.size, 0);
  assert.equal(a.root.getAttribute('data-hp-live'), null);
  assert.ok(a.buttons.every(button => button.disabled && !button.clicks.size));
  const after = a.snapshot();
  assert.equal(after.ink, undefined);
  a.paint(0);
  a.destroy();
  assert.deepEqual(a.snapshot(), after);
});
