import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inkPostPrefix, inkRoutes, mountInkPost } from './ink-post.mjs';

// Just the DOM surface used by this scene. Deliberately no global window,
// layout, timers, or SVG path APIs: scrub is a function of the sample alone.
function node(children = {}) {
  const attrs = {};
  return {
    attrs,
    setAttribute(key, value) { attrs[key] = String(value); },
    removeAttribute(key) { delete attrs[key]; },
    querySelector(key) { return children[key]; },
    querySelectorAll(key) { return children[key]; },
  };
}

function fixture(reduce = false) {
  let serial = 0;
  const frames = new Map();
  const view = {
    requestAnimationFrame(fn) { frames.set(serial, fn); return serial++; },
    cancelAnimationFrame(id) { frames.delete(id); },
    matchMedia() { return { matches: reduce }; },
  };
  function advance(now) {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(fn => fn(now));
  }
  const stamps = [0, 1, 2].map(() => {
    const clicks = new Set();
    return {
      ...node(), clicks, disabled: true,
      addEventListener(name, fn) { assert.equal(name, 'click'); clicks.add(fn); },
      removeEventListener(name, fn) { assert.equal(name, 'click'); clicks.delete(fn); },
      click() { clicks.forEach(fn => fn()); },
    };
  });
  const orbit = node();
  const traces = inkRoutes.map(() => node());
  const tips = inkRoutes.map(() => node());
  const faces = inkRoutes.map(() => node());
  const inks = inkRoutes.map((_, i) => node({ '[data-ip-trace]': traces[i], '[data-ip-tip]': tips[i] }));
  const letters = inkRoutes.map((_, i) => node({ '[data-ip-address]': faces[i] }));
  const root = node({
    '[data-ip-stamp]': stamps,
    '[data-ip-orbit]': orbit,
    '[data-ip-ink]': inks,
    '[data-ip-letter]': letters,
  });
  const modes = new Set(['moving']);
  root.ownerDocument = {
    defaultView: view,
    documentElement: { classList: { contains: name => modes.has(name) } },
  };
  const vars = {};
  root.style = {
    setProperty(key, value) { vars[key] = String(value); },
    removeProperty(key) { delete vars[key]; },
  };
  const parts = [root, orbit, ...stamps, ...inks, ...traces, ...tips, ...letters, ...faces];
  const snapshot = () => JSON.stringify([vars, ...parts.map(el => el.attrs)]);
  return { root, orbit, stamps, letters, traces, faces, frames, advance, snapshot, modes };
}

test('SSR uses stable per-instance IDs and leaves style and mounting to the host', () => {
  const template = readFileSync(new URL('../components/InkPost.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(template, /<script\b|<style\b|<link\b|\bmountInkPost\b|\.css\b|Math\.random|randomUUID|Date\.now/i);
  assert.match(template, /inkPostPrefix\(instance\)/);
  assert.equal(inkPostPrefix(), 'ink-post-main');
  const keys = ['spread-1', '版 / 2', '/', '_2f_', 0, '🌿'];
  const first = keys.map(key => inkPostPrefix(key));
  assert.equal(new Set(first).size, keys.length);
  for (const id of first) assert.match(id, /^ink-post-[A-Za-z0-9_-]+$/);
  assert.deepEqual(keys.slice().reverse().map(key => inkPostPrefix(key)).reverse(), first);
  assert.equal(inkPostPrefix(), 'ink-post-main');
});

function selected(f, step) {
  assert.equal(f.root.attrs['data-ink-step'], String(step));
  assert.deepEqual(f.stamps.map(s => s.attrs['aria-pressed']), [0, 1, 2].map(i => String(i === step)));
}

function pose(letter) {
  return letter.attrs.transform.match(/-?\d+(?:\.\d+)?/g).map(Number);
}

test('seek, reverse, skip and saturate: every printed attribute returns to the same state', () => {
  const f = fixture();
  const scene = mountInkPost(f.root);
  const stops = [0, 0.12, 0.2999, 0.3, 0.42, 0.5999, 0.6, 0.73, 0.9, 0.982, 1];
  const samples = stops.map(t => {
    scene.paint(t);
    selected(f, t < 0.3 ? 0 : t < 0.6 ? 1 : 2);
    return f.snapshot();
  });
  assert.equal(samples.at(-1), samples.at(-2));
  scene.paint(2);
  scene.paint(NaN);
  assert.equal(f.snapshot(), samples.at(-1));
  for (const i of [9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 10, 2, 7, 0]) {
    scene.paint(stops[i]);
    assert.equal(f.snapshot(), samples[i]);
  }
  for (const i of [3, 6]) {
    scene.paint(stops[i] - Number.EPSILON);
    assert.equal(f.snapshot(), samples[i]);
    scene.paint(1);
    scene.paint(stops[i] + Number.EPSILON);
    assert.equal(f.snapshot(), samples[i]);
  }
  scene.paint(-1);
  assert.equal(f.snapshot(), samples[0]);
  assert.equal(f.frames.size, 0);
});

test('the reply swaps both dock coordinates; arbitrary cuts never leave a departing envelope behind', () => {
  const f = fixture();
  const scene = mountInkPost(f.root);
  const [out, back] = inkRoutes.map(({ d }) => d.match(/\d+/g).map(Number));
  assert.deepEqual(out.slice(0, 2), back.slice(-2));
  assert.deepEqual(out.slice(-2), back.slice(0, 2));
  assert.ok(out[0] > 500 && back[0] < 500);
  function at(t, visible) {
    scene.paint(t);
    f.letters.forEach((paper, i) => {
      const on = visible.includes(i);
      assert.equal(paper.attrs.visibility, on ? 'visible' : 'hidden', `lane ${i} at ${t}`);
      assert.equal(Number(paper.attrs.opacity) > 0, on, `opacity ${i} at ${t}`);
    });
    return visible.map(i => pose(f.letters[i]));
  }
  const [right] = at(0, [0]);
  const [left] = at(0.25, [0]);
  assert.deepEqual(right.slice(0, 2), out.slice(0, 2));
  assert.deepEqual(left.slice(0, 2), out.slice(-2));
  assert.deepEqual(at(0.3, [1]), [left]);
  assert.deepEqual(at(0.55, [1]), [right]);
  for (let pass = 0; pass < 3; pass++) {
    at(1, [2, 3]);
    at(0.2999, [0]);
    at(0.3, [1]);
    at(0.6, []);
    at(0.62, [2]);
    at(0.78, [2, 3]);
    at(0.43, [1]);
    at(0, [0]);
  }
});

test('right to left, reply, then two incoming letters and one closed orbit', () => {
  const f = fixture();
  const scene = mountInkPost(f.root);
  assert.equal(inkRoutes.length, 4);
  assert.ok(pose(f.letters[0])[0] > 600);
  assert.equal(f.faces[0].attrs.opacity, '0');
  scene.paint(0.15);
  assert.equal(f.faces[0].attrs.opacity, '1');
  scene.paint(0.25);
  assert.ok(pose(f.letters[0])[0] < 400);
  assert.equal(f.faces[0].attrs.opacity, '0');
  scene.paint(0.35);
  assert.ok(pose(f.letters[1])[0] < 400);
  scene.paint(0.55);
  assert.ok(pose(f.letters[1])[0] > 600);
  assert.equal(f.orbit.attrs['stroke-dashoffset'], '1');
  scene.paint(0.67);
  for (const paper of f.letters.slice(2)) assert.ok(pose(paper)[1] > 280);
  scene.paint(1);
  assert.deepEqual(f.letters.map(paper => paper.attrs.opacity), ['0', '0', '1', '1']);
  assert.deepEqual(f.traces.map(trace => trace.attrs['stroke-dashoffset']), ['0', '0', '0', '0']);
  assert.equal(f.orbit.attrs['stroke-dashoffset'], '0');
  for (const paper of f.letters.slice(2)) {
    const [x, y] = pose(paper);
    assert.ok(Math.abs(x - 500) < 220 && y < 165);
  }
});

test('the rotated paper stays on the plate, off the name blocks, and never flips its tangent', () => {
  const f = fixture();
  const scene = mountInkPost(f.root);
  const angles = [null, null, null, null];
  // The 320px layout reserves 124px for the third name. Protect even a
  // 22-character, three-line name at the mobile 13px minimum, plus bleed.
  const unit = 1000 / 320;
  const halfName = 124 / 2 * unit;
  const nameBottom = 281 + (3 * 13 * 1.06 + 2) * unit;
  for (let k = 0; k <= 1000; k++) {
    scene.paint(k / 1000);
    f.letters.forEach((paper, i) => {
      const [x, y, angle, sx, sy] = pose(paper);
      const where = `lane ${i} at ${k}/1000`;
      if (angles[i] !== null) assert.ok(Math.abs(angle - angles[i]) < 4, where);
      angles[i] = angle;
      assert.ok(sx > 0 && sy > 0, where);
      const c = Math.abs(Math.cos(angle * Math.PI / 180));
      const s = Math.abs(Math.sin(angle * Math.PI / 180));
      // Half-extents of the bounding box of the 180 × 114 sheet, with bleed.
      const dx = 91 * sx * c + 58 * sy * s;
      const dy = 91 * sx * s + 58 * sy * c;
      assert.ok(x - dx > 0 && x + dx < 1000 && y - dy > 0 && y + dy < 830, where);
      assert.ok(y + dy < 692 || (x - dx > 383 && x + dx < 617), where);
      assert.ok(y + dy < 281 || y - dy > nameBottom || Math.abs(x - 500) > dx + halfName, where);
    });
  }
});

test('equal host samples preserve manual replay and its resting point; a new sample takes over', () => {
  const f = fixture();
  const scene = mountInkPost(f.root);
  scene.paint(0.17);
  f.stamps[2].click();
  selected(f, 2);
  scene.paint(0.17);
  assert.equal(f.frames.size, 1);
  f.advance(100);
  f.advance(1800);
  assert.equal(f.letters[2].attrs.opacity, '1');
  f.advance(3600);
  const delivered = f.snapshot();
  scene.paint(0.17);
  assert.equal(f.snapshot(), delivered);
  assert.equal(f.frames.size, 0);
  f.stamps[0].click();
  f.stamps[1].click();
  assert.equal(f.frames.size, 1);
  selected(f, 1);
  scene.paint(0.16);
  selected(f, 0);
  assert.equal(f.frames.size, 0);
  scene.paint(1);
  assert.equal(f.snapshot(), delivered);
});

test('director takes over at the same t and reverse seeks match independent cold mounts', () => {
  const f = fixture();
  const scene = mountInkPost(f.root);
  scene.paint(0.125);
  const first = f.snapshot();
  f.stamps[2].click();
  f.advance(100);
  f.advance(1600);
  const [dequeued] = f.frames.values();
  scene.paint(0.125);
  selected(f, 2); // moving alone must never override manual selection
  f.modes.add('directing');
  scene.paint(0.125);
  assert.equal(f.frames.size, 0);
  assert.equal(f.snapshot(), first);
  dequeued(3200);
  f.stamps[1].click();
  assert.equal(f.snapshot(), first);
  assert.equal(f.frames.size, 0);
  for (const t of [1, 0.97, 0.73, 0.6, 0.55, 0.3, 0.2999, 0, 0.84, 0.36, 0.36, 1]) {
    const cold = fixture();
    const ref = mountInkPost(cold.root);
    ref.paint(t);
    scene.paint(t);
    assert.equal(f.snapshot(), cold.snapshot(), `seek ${t}`);
    ref.destroy();
  }
  f.modes.delete('directing');
  f.stamps[1].click();
  assert.equal(f.frames.size, 1);
  scene.destroy();
});

test('without moving, review is still selectable; directing is independent of motion permission', () => {
  const f = fixture();
  f.modes.clear();
  const scene = mountInkPost(f.root);
  scene.paint(0.45);
  const reading = f.snapshot();
  f.stamps[2].click();
  scene.paint(0.45);
  selected(f, 2);
  assert.equal(f.frames.size, 0);
  f.modes.add('directing');
  scene.paint(0.45);
  assert.equal(f.snapshot(), reading);
});

test('reduced motion selects the sealed resting frame, even before the first host sample', () => {
  const f = fixture(true);
  const scene = mountInkPost(f.root);
  f.stamps[1].click();
  scene.paint(0);
  selected(f, 1);
  assert.equal(f.frames.size, 0);
  const manual = f.snapshot();
  scene.paint(0.55);
  assert.equal(f.snapshot(), manual);
});

test('destroy cancels handle zero, restores print, and does not touch another plate or a remount', () => {
  const a = fixture();
  const b = fixture();
  const print = a.snapshot();
  const first = mountInkPost(a.root);
  const other = mountInkPost(b.root);
  a.stamps[1].click();
  other.paint(1);
  assert.ok(a.frames.has(0));
  first.destroy();
  first.destroy();
  first.paint(0.4);
  a.advance(900);
  assert.equal(a.frames.size, 0);
  assert.ok(a.stamps.every(s => s.clicks.size === 0 && s.disabled));
  assert.equal(a.snapshot(), print);
  selected(b, 2);
  const second = mountInkPost(a.root);
  assert.ok(a.stamps.every(s => s.clicks.size === 1 && !s.disabled));
  first.destroy();
  selected(a, 0);
  second.destroy();
  other.destroy();
});

test('separate roots keep local replays and RAF handles independent', () => {
  const a = fixture();
  const b = fixture();
  const first = mountInkPost(a.root);
  const second = mountInkPost(b.root);
  const aInitial = a.snapshot();

  a.stamps[0].click();
  b.stamps[1].click();
  assert.equal(a.frames.size, 1);
  assert.equal(b.frames.size, 1);
  assert.notEqual(a.frames.get(0), b.frames.get(0));

  const bWhileA = b.snapshot();
  // The first RAF sample establishes replay time; the second advances it.
  a.advance(0);
  a.advance(900);
  assert.notEqual(a.snapshot(), aInitial);
  assert.equal(b.snapshot(), bWhileA);
  assert.equal(b.frames.size, 1);

  const aWhileB = a.snapshot();
  b.advance(0);
  b.advance(900);
  assert.notEqual(b.snapshot(), bWhileA);
  assert.equal(a.snapshot(), aWhileB);
  assert.equal(a.frames.size, 1);

  first.destroy();
  second.destroy();
});

test('one global directing class takes over both replays and rejects both cancelled callbacks', () => {
  const a = fixture();
  const b = fixture();
  const globalModes = new Set(['moving']);
  const globalHtml = { classList: { contains: name => globalModes.has(name) } };
  // mountInkPost captures documentElement once, so share the same stand-in
  // before mounting just as the real roots share one documentElement.
  a.root.ownerDocument.documentElement = globalHtml;
  b.root.ownerDocument.documentElement = globalHtml;
  const first = mountInkPost(a.root);
  const second = mountInkPost(b.root);

  a.stamps[0].click();
  b.stamps[2].click();
  a.advance(16);
  b.advance(16);
  const staleA = [...a.frames.values()][0];
  const staleB = [...b.frames.values()][0];
  assert.equal(a.frames.size, 1);
  assert.equal(b.frames.size, 1);

  globalModes.add('directing');
  first.paint(0.18);
  second.paint(0.72);
  const directedA = a.snapshot();
  const directedB = b.snapshot();
  assert.equal(a.frames.size, 0);
  assert.equal(b.frames.size, 0);

  // A browser can retain a callback that was dequeued before cancellation;
  // deliberately redeliver both callbacks after takeover.
  staleA(1e9);
  staleB(1e9);
  assert.equal(a.snapshot(), directedA);
  assert.equal(b.snapshot(), directedB);
  first.paint(0.18);
  second.paint(0.72);
  assert.equal(a.snapshot(), directedA);
  assert.equal(b.snapshot(), directedB);

  first.destroy();
  second.destroy();
});

test('a stale callback from teardown cannot mutate a remounted root or its new replay', () => {
  const f = fixture();
  const oldScene = mountInkPost(f.root);
  f.stamps[2].click();
  f.advance(24);
  const stale = [...f.frames.values()][0];
  assert.equal(f.frames.size, 1);

  oldScene.destroy();
  oldScene.destroy();
  assert.equal(f.frames.size, 0);
  const fresh = mountInkPost(f.root);
  assert.equal(f.stamps[0].clicks.size, 1);
  f.stamps[0].click();
  const beforeStale = f.snapshot();
  const freshFrame = [...f.frames.values()][0];
  stale(1e9);
  assert.equal(f.snapshot(), beforeStale);
  assert.equal([...f.frames.values()][0], freshFrame);

  f.advance(1200);
  const afterFreshFrame = f.snapshot();
  stale(2e9);
  assert.equal(f.snapshot(), afterFreshFrame);
  fresh.destroy();
  stale(3e9);
  assert.equal(f.frames.size, 0);
});
