import test from 'node:test';
import assert from 'node:assert/strict';
import { mountReturnPost } from './return-post.mjs';
import { mountClassMotion } from './class-motion.mjs';

const names = ['bird', 'wing', 'facing', 'home', 'twin', 'reach'];

class ElementStub extends EventTarget {
  constructor(dataset = {}) {
    super();
    this.dataset = dataset;
  }
  attrs = new Map();
  style = { removeProperty(key) { delete this[key]; } };
  setAttribute(key, value) { this.attrs.set(key, String(value)); }
  getAttribute(key) { return this.attrs.get(key); }
  removeAttribute(key) { this.attrs.delete(key); }
}

// Just the HTML contract. Neither the illustration nor a DOM/animation clock is needed.
function fixture({ motion = false } = {}) {
  const root = new ElementStub({ motion: 'address' });
  const caption = new ElementStub();
  const tags = Array.from({ length: 3 }, () => new ElementStub());
  const notes = tags.map(() => new ElementStub());
  const picks = [2, 0, 1].map(i => new ElementStub({ rpPick: String(i) }));
  const parts = Object.fromEntries(names.map(rp => [rp, new ElementStub({ rp })]));
  const flags = new Set();
  const view = { scrollY: 100, reduced: false, matchMedia: () => ({ matches: view.reduced }) };
  root.ownerDocument = { defaultView: view, documentElement: { classList: { contains: flag => flags.has(flag) } } };
  root.querySelector = selector => ({ '.rp-caption': caption, ':scope > .class-stage': {} })[selector];
  root.querySelectorAll = selector => ({
    '.rp-tag': tags, '.rp-note': notes, '[data-rp]': Object.values(parts), '[data-rp-pick]': picks,
  })[selector];

  const animations = [];
  if (motion) {
    for (const [name, node] of Object.entries(parts)) {
      node.animate = (frames, duration) => {
        const animation = { name, frames, duration, currentTime: 0, cancel() { this.cancelled = true; } };
        animations.push(animation);
        return animation;
      };
    }
  }
  function activate(node) {
    // Mirror the driver's root capture before the click reaches its target.
    root.dispatchEvent(new Event('click'));
    node.dispatchEvent(new Event('click'));
  }
  const click = i => activate(tags[i]);
  const pick = i => activate(picks.find(p => p.dataset.rpPick === String(i)));
  function checkFocus(active) {
    tags.forEach((tag, i) => {
      assert.equal(tag.disabled, false);
      assert.equal(tag.getAttribute('aria-pressed'), String(i === active));
      assert.equal(notes[i].getAttribute('aria-hidden'), String(i !== active));
    });
  }
  function styles() {
    return Object.fromEntries(names.map(name => {
      const { removeProperty, ...css } = parts[name].style;
      return [name, css];
    }));
  }
  return { root, caption, tags, notes, parts, flags, view, animations, click, pick, checkFocus, styles };
}

function read(parts) {
  const [, x, y] = parts.bird.style.transform.match(/^translate\(([\d.]+)%, ([\d.]+)%\)$/);
  const [, angle] = parts.wing.style.transform.match(/^rotate\(([^)]+)deg\)$/);
  return {
    x: Number(x), y: Number(y), angle: Number(angle), facing: parts.facing.style.transform,
    home: Number(parts.home.style.opacity), twin: Number(parts.twin.style.opacity), reach: Number(parts.reach.style.opacity),
  };
}

function near(a, b) {
  assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
}

test('static mount and the three rests: folded wing, lit windows, turn only at the far bank', () => {
  const { root, parts, caption, checkFocus, styles } = fixture();
  const scene = mountReturnPost(root);
  const completed = styles();
  assert.equal(caption.getAttribute('data-ready'), '');
  checkFocus(2);
  for (const [t, focus, x, y, direction] of [
    [0, 0, 23, 53, 1], [.09, 0, 23, 53, 1], [.49, 1, 75, 41, 1],
    [.55, 1, 75, 41, 1], [.59, 1, 75, 41, -1], [.97, 2, 23, 53, -1], [1, 2, 23, 53, -1],
  ]) {
    scene.paint(t);
    checkFocus(focus);
    const p = read(parts);
    assert.deepEqual([p.x, p.y, p.angle, p.facing], [x, y, 0, `scaleX(${direction})`]);
    assert.ok(focus === 1 ? p.twin > p.home : p.home > p.twin);
  }
  assert.deepEqual(styles(), completed);
  scene.destroy();
});

test('out and back share horizontal progress, with a lower return arc and glints over water', () => {
  const { root, parts } = fixture();
  const scene = mountReturnPost(root);
  function at(t) {
    scene.paint(t);
    return read(parts);
  }
  const still = at(.09);
  for (const u of [.1, .25, .5, .75, .9]) {
    const out = at(.11 + .38 * u);
    const back = at(.59 + .38 * (1 - u));
    near(out.x, back.x);
    const chord = 53 - (out.x - 23) * 12 / 52;
    assert.ok(out.y < back.y && back.y < chord);
    assert.ok(out.reach > still.reach && back.reach > still.reach);
  }
  scene.destroy();
});

test('smooth travel and wing strokes reproduce exactly on reversal and random seeks', () => {
  const { root, parts } = fixture();
  const scene = mountReturnPost(root);
  const frames = [];
  let turns = 0;
  for (let i = 0; i <= 1000; i++) {
    scene.paint(i / 1000);
    const p = read(parts);
    const last = frames.at(-1);
    for (const light of [p.home, p.twin, p.reach]) assert.ok(light > 0 && light <= 1);
    if (last) {
      assert.ok(Math.abs(p.x - last.x) < .21 && Math.abs(p.y - last.y) < .3, `position at ${i}`);
      assert.ok(i <= 550 ? p.x >= last.x : p.x <= last.x);
      assert.ok(Math.abs(p.angle - last.angle) < 2, `wing at ${i}`);
      if (p.facing !== last.facing) {
        turns++;
        assert.deepEqual([p.x, p.y, last.angle, p.angle], [75, 41, 0, 0]);
      }
    }
    frames.push(p);
  }
  assert.equal(turns, 1);
  for (const leg of [frames.slice(110, 490), frames.slice(590, 970)]) {
    const angles = leg.map(p => p.angle);
    assert.ok(Math.min(...angles) < -5 && Math.max(...angles) > 12);
    assert.ok(angles.filter((a, i) => a < 0 && angles[i - 1] >= 0).length >= 2);
  }
  function replay(i) {
    scene.paint(i / 1000);
    assert.deepEqual(read(parts), frames[i]);
  }
  for (let i = 1000; i >= 0; i--) replay(i);
  for (const i of [721, 215, 570, 549, 890, 569, 114, 1, 1000]) replay(i);
  scene.destroy();
});

test('picture picks and paper tags map to the same stops without WAAPI; teardown restores the host', () => {
  const f = fixture();
  f.parts.wing.style.transform = 'rotate(2deg)';
  f.parts.home.style.opacity = '.7';
  const baseline = f.styles();
  const scene = mountReturnPost(f.root);
  const poses = [.09, .55, 1].map(t => { scene.paint(t); return f.styles(); });
  for (const activate of [f.pick, f.click]) {
    for (const i of [0, 1, 2, 1]) {
      activate(i);
      f.checkFocus(i);
      assert.deepEqual(f.styles(), poses[i]);
    }
  }
  scene.destroy();
  for (const i of [0, 1, 2]) {
    f.pick(i);
    f.click(i);
    assert.deepEqual(f.styles(), baseline);
    assert.ok(f.tags[i].disabled);
    assert.equal(f.tags[i].getAttribute('aria-pressed'), undefined);
    assert.equal(f.notes[i].getAttribute('aria-hidden'), undefined);
  }
  assert.equal(f.caption.getAttribute('data-ready'), undefined);
});

test('retargeting starts at the in-flight pose; the mirror flips discretely, paint and destroy cancel playback', () => {
  const f = fixture({ motion: true });
  const scene = mountReturnPost(f.root);
  const from = .09;
  const to = .55;
  const midway = from + (to - from) * .5;
  scene.paint(midway);
  const expected = f.styles();
  scene.paint(from);
  f.pick(1);
  f.checkFocus(1);
  const first = f.animations.splice(0);
  assert.equal(first.length, names.length);
  for (const a of first) a.currentTime = a.duration * .5;
  f.click(2);
  f.checkFocus(2);
  assert.ok(first.every(a => a.cancelled));
  const next = f.animations.splice(0);
  assert.equal(next.length, names.length);
  for (const { name, frames } of next) {
    assert.deepEqual(frames[0], expected[name]);
    assert.deepEqual(frames.at(-1), f.styles()[name]);
  }
  const flip = next.find(a => a.name === 'facing').frames;
  assert.equal(flip[1].transform, 'scaleX(1)');
  assert.equal(flip[2].transform, 'scaleX(-1)');
  near(flip[1].offset, flip[2].offset);
  near(midway + (1 - midway) * flip[1].offset, .57);
  scene.paint(1);
  assert.ok(next.every(a => a.cancelled));
  f.pick(0);
  const reverse = f.animations.splice(0);
  assert.equal(reverse.length, names.length);
  const mirror = reverse.find(a => a.name === 'facing').frames;
  assert.equal(mirror[1].transform, 'scaleX(-1)');
  assert.equal(mirror[2].transform, 'scaleX(1)');
  near(1 + (.09 - 1) * mirror[1].offset, .57);
  for (const a of reverse) a.currentTime = a.duration;
  f.click(0);
  assert.equal(f.animations.length, 0);
  f.pick(2);
  assert.equal(f.animations.length, names.length);
  scene.destroy();
  assert.ok(f.animations.every(a => a.cancelled));
});

test('reduced motion, recording and directing apply choices without starting a flight', () => {
  const f = fixture({ motion: true });
  const scene = mountReturnPost(f.root);
  f.view.reduced = true;
  f.pick(0);
  f.checkFocus(0);
  f.view.reduced = false;
  for (const flag of ['directing', 'recording']) {
    f.flags.add(flag);
    f.click(1);
    f.checkFocus(1);
    scene.paint(1);
    f.checkFocus(2);
    f.flags.delete(flag);
  }
  assert.equal(f.animations.length, 0);
  scene.destroy();
});

test('live holds preserve the selected address until motion resumes, while capture follows the score', () => {
  const f = fixture({ motion: true });
  const media = new ElementStub();
  media.matches = true;
  let seek;
  const detach = mountClassMotion([f.root], new Map([['address', mountReturnPost]]), (_root, _stage, cb) => {
    seek = progress => cb({ progress, travel: 1400 });
    return () => { seek = null; };
  }, media);
  seek(.09);
  f.pick(1);
  seek(.09);
  f.checkFocus(1);
  assert.ok(f.animations.some(a => !a.cancelled));
  ++f.view.scrollY;
  seek(.09);
  f.checkFocus(0);
  assert.ok(f.animations.every(a => a.cancelled));
  f.click(2);
  ++f.view.scrollY;
  seek(.55);
  f.checkFocus(1);
  for (const flag of ['directing', 'recording']) {
    f.pick(0);
    f.flags.add(flag);
    seek(.55);
    if(flag==='directing'){
      f.checkFocus(0);
      ++f.view.scrollY;
      seek(.56);
    }
    f.flags.delete(flag);
    f.checkFocus(1);
    assert.ok(f.animations.every(a => a.cancelled));
  }
  media.matches = false;
  media.dispatchEvent(new Event('change'));
  assert.equal(seek, null);
  f.checkFocus(2);
  f.click(0);
  f.checkFocus(0);
  detach();
  assert.ok(f.animations.every(a => a.cancelled));
});
