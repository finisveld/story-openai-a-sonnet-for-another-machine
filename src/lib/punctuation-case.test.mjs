import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mountClassMotion } from './class-motion.mjs';
import { mountPunctuationCase } from './punctuation-case.mjs';

// Keep the real event and driver contracts, but don't need a layout engine to
// inspect the fractions supplied to CSS. Setting a native radio clears its peers.
class Element extends EventTarget {
  attrs = new Map();
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  removeAttribute(k) { this.attrs.delete(k); }
}

function fixture() {
  const root = new Element();
  const frame = new Element();
  const composition = new Element();
  const props = new Map();
  composition.style = {
    setProperty: (k, v) => props.set(k, Number(v)),
    removeProperty: k => props.delete(k),
  };
  let checked = 2;
  const buttons = [0, 1, 2].map(() => new Element());
  const choices = buttons.map((_, i) => Object.defineProperty(new Element(), 'checked', {
    get() { return checked === i; },
    set(value) { if (value) checked = i; },
  }));
  const signs = [new Element(), new Element()];
  const nodes = {
    '.pc-frame': frame, '.pc-composition': composition, ':scope > .class-stage': new Element(),
    '.pc-choice': choices, 'button.pc-step': buttons, '[data-pc-sign]': signs,
  };
  root.querySelector = root.querySelectorAll = key => nodes[key];
  root.dataset = { motion: 'signatures' };
  const tokens = new Set();
  const classList = {
    add: token => { tokens.add(token); },
    remove: token => { tokens.delete(token); },
    contains: token => tokens.has(token),
  };
  root.ownerDocument = { defaultView: { scrollY: 0 }, documentElement: { classList } };
  const dispatchClick = (target, init) => {
    root.dispatchEvent(new Event('click')); // capture in class-motion
    target.dispatchEvent(Object.assign(new Event('click'), init));
  };
  const click = (i, init) => dispatchClick(buttons[i], init);
  const clickSign = (i, init) => dispatchClick(signs[i], init);
  const selected = () => {
    assert.deepEqual(buttons.map(b => b.getAttribute('aria-pressed')), choices.map(c => String(c.checked)));
    return checked;
  };
  const state = () => Object.fromEntries([...props].map(([key, v]) => [key.slice('--pc-'.length), v]));
  return { root, frame, composition, choices, click, clickSign, selected, state };
}

test('template contract: one measuring surface, local SVG references and a CSS consumer for each channel', async () => {
  const read = file => readFile(new URL(file, import.meta.url), 'utf8');
  const template = await read('../components/PunctuationCase.astro');
  const css = await read('../punctuation-case.css');
  assert.match(template, /<div class="class-trip" data-motion="signatures" data-travel="31500">\s*<figure class="class-stage"/);
  assert.match(template, /<\/figure>\s*<\/div>\s*$/);
  assert.equal(template.match(/<figure\b/g)?.length, 1);
  assert.match(template, /<button\b[^>]*class="pc-step"/);
  assert.match(template, /<span\b[^>]*'pc-sort'[^>]*data-pc-sign=\{last \? 'true' : undefined\}[^>]*>[\s\S]*?class="pc-letter"[\s\S]*?class="pc-seal"/);
  assert.match(css, /\[data-pc-ready\] \[data-pc-sign\]\s*\{\s*pointer-events: auto/);
  assert.match(css, /\[data-pc-sign\] > \*\s*\{\s*pointer-events: none/);
  assert.match(css, /\.pc-seal,\s*[^{}]*\[data-pc-sign\]::before\s*\{[^}]*transform:/);
  assert.match(css, /\[data-pc-sign\]::before\s*\{[^}]*pointer-events: auto;[^}]*scale:[^;]*var\(--pc-stamp\)/);
  assert.match(css, /\[data-pc-hand="touch"\] \.pc-sort\[data-pc-sign\]\s*\{\s*transition: none/);
  assert.match(template, /<input\b[^>]*class="pc-choice"[^>]*type="radio"/);
  const ids = [...template.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, ref] of template.matchAll(/(?:href="#|url\(#)([\w-]+)/g)) assert.ok(ids.includes(ref), ref);
  const f = fixture();
  const scene = mountPunctuationCase(f.root);
  scene.paint(.35);
  for (const channel of Object.keys(f.state())) {
    assert.ok(css.includes(`--pc-${channel}:`), `missing static ${channel}`);
    assert.ok(css.includes(`var(--pc-${channel})`), `unused ${channel}`);
  }
  scene.destroy();
});

test('three rests: no marks at the stable partition, both stamps fully pressed at the end', () => {
  const f = fixture();
  const scene = mountPunctuationCase(f.root);
  const seek = t => { scene.paint(t); return f.state(); };
  assert.equal(f.selected(), 2);
  const first = seek(0);
  assert.equal(f.selected(), 0);
  assert.deepEqual(first, { lift: 0, pack: 0, pass: 0, merge: 0, pinch: 0, clear: 0, fly: 0, open: 0, ink: 0, stamp: 0, stop: 0 });
  assert.deepEqual(seek(.06), first);
  const middle = seek(.5);
  assert.equal(f.selected(), 1);
  assert.deepEqual(middle, { ...first, lift: 1, pack: 1, pass: 1, merge: 1, stop: 1 });
  assert.deepEqual(seek(.47), middle);
  assert.deepEqual(seek(.54), middle);
  const end = seek(1);
  assert.equal(f.selected(), 2);
  assert.deepEqual(end, { ...middle, clear: 1, fly: 1, open: 1, ink: 1, stamp: 1, stop: 2 });
  assert.deepEqual(seek(.95), end);
  scene.destroy();
});

test('scrubbing is continuous and reversible; narrow lanes pass before expanding; seal follows flight', () => {
  const f = fixture();
  const scene = mountPunctuationCase(f.root);
  const samples = [];
  for (let i = 0; i <= 1000; i++) {
    scene.paint(i / 1000);
    const pose = f.state();
    const previous = samples.at(-1);
    for (const [name, value] of Object.entries(pose)) {
      assert.ok(value >= 0 && value <= (name === 'stop' ? 2 : 1), name);
      if (previous) {
        assert.ok(Math.abs(previous[name] - value) < .021, name);
        if (name !== 'pinch') assert.ok(previous[name] <= value, name);
      }
    }
    assert.equal(f.selected(), Math.round(pose.stop));
    if (pose.merge > 0) assert.equal(pose.pass, 1);
    if (pose.merge > 0 && pose.merge <= .5) assert.equal(pose.pinch, 1);
    if (pose.fly > 0) assert.equal(pose.merge, 1);
    if (pose.ink > 0) {
      assert.equal(pose.clear, 1);
      assert.equal(f.selected(), 2);
    }
    if (pose.stamp > 0) assert.equal(pose.fly, 1);
    samples.push(pose);
  }
  for (const i of [309, 998, 997, 42, 792, 791, 300, 0, 900, 841, 534, 301]) {
    scene.paint(i / 1000);
    assert.deepEqual(f.state(), samples[i]);
  }
  scene.destroy();
});

test('manual stops use the checked pose; painting the same t cancels manual motion; destroy detaches', () => {
  const f = fixture();
  const scene = mountPunctuationCase(f.root);
  scene.paint(.81);
  const before = f.state();
  f.click(0);
  assert.equal(f.selected(), 0);
  assert.deepEqual(f.state(), {});
  assert.equal(f.composition.getAttribute('data-pc-hand'), '');
  f.choices[1].checked = true;
  f.choices[1].dispatchEvent(new Event('change'));
  assert.equal(f.selected(), 1);
  scene.paint(.81);
  assert.equal(f.composition.getAttribute('data-pc-hand'), null);
  assert.deepEqual(f.state(), before);
  assert.equal(f.selected(), 2);
  scene.destroy();
  f.click(0);
  assert.equal(f.selected(), 2);
  assert.equal(f.frame.getAttribute('data-pc-ready'), null);
  assert.deepEqual(f.state(), {});
});

test('both moving signatures follow the live stop, share ruler state and release on destroy', () => {
  const f = fixture();
  const scene = mountPunctuationCase(f.root);
  scene.paint(0);
  f.clickSign(0);
  assert.equal(f.selected(), 1); // opening line must not skip the partition
  assert.equal(f.composition.getAttribute('data-pc-hand'), '');
  assert.deepEqual(f.state(), {});
  f.clickSign(1);
  assert.equal(f.selected(), 2);
  f.clickSign(0);
  assert.equal(f.selected(), 1);
  f.click(2);
  f.clickSign(1);
  assert.equal(f.selected(), 1);

  scene.paint(.91);
  const flight = f.state();
  assert.equal(f.selected(), 2);
  assert.ok(flight.stamp > 0 && flight.stamp < 1);
  f.clickSign(0);
  assert.equal(f.selected(), 1);
  assert.deepEqual(f.state(), {});
  scene.paint(.91);
  assert.deepEqual(f.state(), flight);
  assert.equal(f.composition.getAttribute('data-pc-hand'), null);
  scene.paint(.5);
  f.clickSign(0);
  assert.equal(f.selected(), 2);

  scene.destroy();
  for (const i of [0, 1]) {
    f.clickSign(i);
    assert.equal(f.selected(), 2);
    assert.equal(f.composition.getAttribute('data-pc-hand'), null);
  }
});

function drive(f) {
  const media = Object.assign(new EventTarget(), { matches: true });
  let follow;
  const detach = mountClassMotion([f.root], new Map([['signatures', mountPunctuationCase]]),
    (_, stage, callback) => {
      assert.equal(stage, f.root.querySelector(':scope > .class-stage'));
      follow = progress => callback({ progress, travel: 31500 });
      return () => { follow = null; };
    }, media);
  return { media, detach, get follow() { return follow; } };
}

test('touch at .35: three ruler stops then both signatures without waiting for transitions', () => {
  const f = fixture();
  const driver = drive(f);
  const { follow } = driver;
  const touch = { pointerType: 'touch' };
  const hand = () => f.composition.getAttribute('data-pc-hand');
  try {
    follow(.35);
    const moving = f.state();
    assert.equal(f.selected(), 1);
    const [first] = f.root.querySelectorAll('[data-pc-sign]');
    for (const type of ['pointerdown', 'pointermove', 'pointercancel']) {
      first.dispatchEvent(Object.assign(new Event(type), touch));
    }
    assert.equal(hand(), null);
    assert.deepEqual(f.state(), moving);

    for (const i of [0, 1, 2]) {
      f.click(i, touch);
      follow(.35);
      assert.equal(hand(), 'touch');
      assert.equal(f.selected(), i);
    }
    for (const i of [0, 1]) {
      f.clickSign(i, touch);
      follow(.35);
      assert.equal(hand(), 'touch');
      assert.equal(f.selected(), i + 1);
      assert.deepEqual(f.state(), {});
    }
    f.root.ownerDocument.documentElement.classList.add('directing');
    follow(.35);
    assert.equal(hand(), 'touch');
    assert.equal(f.selected(), 2);
    assert.deepEqual(f.state(), {});
    f.root.ownerDocument.defaultView.scrollY++;
    follow(.35);
    assert.equal(hand(), null);
    assert.equal(f.selected(), 1);
    assert.deepEqual(f.state(), moving);
    f.root.ownerDocument.documentElement.classList.remove('directing');
    f.clickSign(1, { sourceCapabilities: { firesTouchEvents: true } });
    assert.equal(hand(), 'touch');
    f.clickSign(0, { pointerType: 'mouse' });
    assert.equal(hand(), '');
    assert.equal(f.selected(), 1);
    f.root.ownerDocument.defaultView.scrollY++;
    follow(.9);
    assert.equal(hand(), null);
    assert.equal(f.selected(), 2);
    assert.ok(f.state().stamp > 0 && f.state().stamp < 1);
  } finally {
    driver.detach();
  }
  assert.equal(driver.follow, null);
});

test('class-motion: layout feedback preserves choice, actual scroll and recording reclaim it, static stays live', () => {
  const f = fixture();
  const driver = drive(f);
  const { media, detach, follow } = driver;
  follow(.5);
  f.click(0);
  follow(.505);
  assert.equal(f.selected(), 0);
  f.root.ownerDocument.defaultView.scrollY++;
  follow(.5);
  assert.equal(f.selected(), 1);
  f.clickSign(0); // the same-progress remount must leave exactly one handler
  assert.equal(f.selected(), 2);
  follow(.52);
  assert.equal(f.selected(), 2);
  f.root.ownerDocument.defaultView.scrollY++;
  follow(.4);
  assert.equal(f.selected(), 1);
  assert.ok(f.state().pack > 0 && f.state().pack < 1);
  assert.equal(f.composition.getAttribute('data-pc-hand'), null);

  f.clickSign(1);
  assert.equal(f.selected(), 2);
  const flags = f.root.ownerDocument.documentElement.classList;
  flags.add('recording');
  follow(.135); // same scrollY, controlled seek
  assert.equal(f.selected(), 0);
  assert.ok(f.state().lift > 0 && f.state().lift < 1);
  flags.remove('recording');
  f.click(2);
  follow(.135);
  assert.equal(f.selected(), 2);

  media.matches = false;
  media.dispatchEvent(new Event('change'));
  assert.equal(driver.follow, null);
  assert.equal(f.state().stamp, 1);
  f.clickSign(1);
  assert.equal(f.selected(), 1);
  f.click(2);
  assert.equal(f.selected(), 2);
  detach();
  f.clickSign(0);
  assert.equal(f.selected(), 2);
  f.click(1);
  assert.equal(f.selected(), 2);
  assert.equal(f.frame.getAttribute('data-pc-ready'), null);
  assert.equal(f.composition.getAttribute('data-pc-hand'), null);
  assert.deepEqual(f.state(), {});
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  assert.equal(driver.follow, null);
});
