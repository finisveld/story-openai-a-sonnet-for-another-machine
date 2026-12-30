import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inkDeskFrame, mountInkDesk } from './ink-desk.mjs';

// No browser globals are installed. Use the same named parts as the static plate.
const source = readFileSync(new URL('../components/InkDesk.astro', import.meta.url), 'utf8');
const bindings = [...source.matchAll(/data-ink-part="(\w+)"\s+\{\.\.\.still\.(\w+)\}/g)];
// Read the actual object-to-stop wiring, not a second copy of the indices.
const shortcuts = [...source.matchAll(/<(?:rect|use)\b[^>]*data-ink-read="(\d+)"[^>]*>/g)].map(match => {
  const owner = bindings.filter(binding => binding.index < match.index).at(-1);
  return { part: owner[1], index: match[1], tag: match[0] };
});

function position(part) {
  const [x, y, angle, scale] = part.transform.match(/-?\d+(?:\.\d+)?/g).map(Number);
  return { x, y, angle, scale };
}

function bounds(part, w, h) {
  const { x, y, angle, scale } = position(part);
  const r = angle * Math.PI / 180;
  const c = Math.abs(Math.cos(r)) * scale / 2;
  const s = Math.abs(Math.sin(r)) * scale / 2;
  return { left: x - c * w - s * h, right: x + c * w + s * h,
    top: y - c * h - s * w, bottom: y + c * h + s * w };
}

test('Astro binds every animated part once, to its own finished pose', () => {
  const end = inkDeskFrame(1);
  assert.deepEqual(bindings.map(match => match[1]).sort(), Object.keys(end.parts).sort());
  for (const [, name, key] of bindings) assert.equal(name, key);
  assert.deepEqual(inkDeskFrame(0.96), end);
  assert.deepEqual(inkDeskFrame(1.01), end);
  assert.deepEqual(inkDeskFrame(-1), inkDeskFrame(0));
  assert.deepEqual(inkDeskFrame(0.01), inkDeskFrame(0));
});

test('ink precedes the first imprint; only B has reached the board at the second pause', () => {
  const pen = inkDeskFrame(0.08).parts;
  assert.equal(pen.line1['stroke-dashoffset'], 0);
  assert.ok(pen.line2['stroke-dashoffset'] > 0 && pen.line2['stroke-dashoffset'] < 1);
  assert.equal(pen.line3['stroke-dashoffset'], 1);
  assert.equal(pen.drafted.opacity, 0);

  const draft = inkDeskFrame(0.26).parts;
  const posted = inkDeskFrame(0.60).parts;
  assert.equal(draft.drafted.opacity, 1);
  assert.equal(draft.second.opacity, 0);
  assert.deepEqual(posted.original, draft.original);
  assert.ok(bounds(posted.original, 336, 220).top > 335);
  assert.equal(posted.drafted.opacity, 1);
  assert.equal(posted.published.opacity, 0);
  assert.equal(posted.firstPost.opacity, 1);
  assert.equal(posted.pinB.opacity, 1);
  assert.equal(posted.pinA.opacity, 0);
  assert.deepEqual(posted.second, inkDeskFrame(1).parts.second);
});

test('both sheets meet the same shoe on the correct impression, not just the same timer', () => {
  for (const [hit, paper, mark, dx, dy] of [
    [0.410, 'second', 'firstPost', 0, 46],
    [0.758, 'original', 'published', 85, 62],
  ]) {
    const before = inkDeskFrame(hit - 0.001).parts;
    const at = inkDeskFrame(hit).parts;
    const shoe = position(at.shoe);
    const page = position(at[paper]);
    assert.equal(page.angle, 0);
    assert.equal(page.scale, 1);
    assert.equal(page.x + dx, shoe.x);
    assert.equal(page.y + dy, shoe.y + 43);
    assert.equal(before[mark].opacity, 0);
    assert.equal(at[mark].opacity, 1);
    assert.notDeepEqual(before.wheel, at.wheel);
    assert.notDeepEqual(before.pinion, at.pinion);
  }
});

test('distinct, permanent impressions and non-overlapping pinned sheets inside the frame', () => {
  let previous = inkDeskFrame(0);
  const events = [];
  for (let i = 1; i <= 1000; i++) {
    const next = inkDeskFrame(i / 1000);
    for (const part of ['drafted', 'firstPost', 'pinB', 'published', 'pinA']) {
      const a = previous.parts[part].opacity;
      const b = next.parts[part].opacity;
      assert.ok(b >= a);
      if (a === 0 && b > 0) events.push(part);
    }
    const shoe = position(next.parts.shoe);
    assert.ok(Math.abs(Math.hypot(shoe.x - 855, shoe.y - 420) - Math.hypot(120, 25)) < 0.001);
    previous = next;
  }
  assert.deepEqual(events, ['drafted', 'firstPost', 'pinB', 'published', 'pinA']);
  const a = bounds(previous.parts.original, 336, 220);
  const b = bounds(previous.parts.second, 166, 164);
  assert.ok(a.left > 375 && a.right < b.left && b.right < 821);
  for (const sheet of [a, b]) assert.ok(sheet.top > 49 && sheet.bottom < 319);
});

class ElementDouble {
  attrs = new Map();
  listeners = new Set();
  getAttribute(key) { return this.attrs.get(key) ?? null; }
  closest(selector) {
    assert.equal(selector, '[opacity="0"]');
    for (let n = this; n; n = n.parentElement) {
      if (n.getAttribute('opacity') === '0') return n;
    }
    return null;
  }
  setAttribute(key, value) { this.attrs.set(key, String(value)); }
  removeAttribute(key) { this.attrs.delete(key); }
  toggleAttribute(key, on) { if (on) this.setAttribute(key, ''); else this.removeAttribute(key); }
  addEventListener(type, fn) { assert.equal(type, 'click'); this.listeners.add(fn); }
  removeEventListener(type, fn) { assert.equal(type, 'click'); this.listeners.delete(fn); }
  click() { for (const fn of this.listeners) fn({ currentTarget: this }); }
}

function fixture() {
  const root = new ElementDouble();
  const buttons = Array.from({ length: 3 }, () => new ElementDouble());
  const pages = Array.from({ length: 3 }, () => new ElementDouble());
  const parts = Object.fromEntries(bindings.map(([, name]) => {
    const node = new ElementDouble();
    node.setAttribute('data-ink-part', name);
    return [name, node];
  }));
  parts.firstPost.parentElement = parts.second;
  parts.drafted.parentElement = parts.published.parentElement = parts.original;
  const hits = Object.fromEntries(shortcuts.map(({ part, index }) => {
    const node = new ElementDouble();
    node.parentElement = parts[part];
    node.setAttribute('data-ink-read', index);
    return [part, node];
  }));
  const vars = new Map();
  const plate = { style: {
    setProperty: (name, value) => vars.set(name, value),
    removeProperty: name => vars.delete(name),
  } };
  root.querySelector = selector => selector === '[data-ink-plate]' ? plate : null;
  root.querySelectorAll = selector => ({
    '[data-ink-stop]': buttons, '[data-ink-page]': pages, '[data-ink-part]': Object.values(parts),
    '[data-ink-read]': Object.values(hits),
  })[selector];
  function check(t) {
    const frame = inkDeskFrame(t);
    for (const [name, node] of Object.entries(parts)) {
      for (const [attr, value] of Object.entries(frame.parts[name])) {
        assert.equal(node.getAttribute(attr), String(value), `${t}: ${name}.${attr}`);
      }
    }
    for (const [key, value] of Object.entries(frame.offsets)) assert.equal(vars.get(key), String(value));
    buttons.forEach((button, i) => {
      assert.equal(button.getAttribute('aria-pressed'), String(i === frame.page));
      assert.equal(button.attrs.has('data-imprinted'), frame.marks[i]);
      assert.equal(pages[i].getAttribute('aria-hidden'), String(i !== frame.page));
    });
  }
  return { root, buttons, pages, parts, hits, vars, check };
}

test('arbitrary seeks, reverse scrubbing and boundary repeats equal direct sampling', () => {
  const f = fixture();
  const desk = mountInkDesk(f.root);
  for (const t of [1, 0, 0, 0.152, 0.66, 0.399, 0.85, 1, 1, 0.758, 0.41, 0.41 - Number.EPSILON, 0.31, 0.075, 0, 1]) {
    desk.paint(t);
    f.check(t);
  }
  desk.destroy();
});

test('manual still survives repeated follow notifications and releases in either direction', () => {
  const f = fixture();
  const desk = mountInkDesk(f.root);
  f.buttons[1].click();
  desk.paint(0);
  desk.paint(0);
  f.check(0.60);
  desk.paint(0.005);
  f.check(0.005);
  desk.paint(0.75);
  f.buttons[0].click();
  desk.paint(0.75 + Number.EPSILON);
  f.check(0.26);
  f.buttons[2].click();
  desk.paint(0.75);
  f.check(1);
  desk.paint(0.749);
  f.check(0.749);
  desk.destroy();
});

test('the local nib and paper impressions seek to the same full frames as the register', () => {
  const f = fixture();
  const desk = mountInkDesk(f.root);
  assert.deepEqual(shortcuts.map(s => s.part).sort(), ['drafted', 'firstPost', 'published', 'quill']);
  for (const { tag, index, part } of shortcuts) {
    if (part === 'quill') assert.match(tag, /^<rect /);
    else assert.ok(tag.includes(`href={link('mark${index}')}`));
  }
  for (const [part, from, stop, rest] of [
    ['quill', 0.074, 0, 0.26], ['published', 0.89, 2, 1],
    ['firstPost', 1, 1, 0.60], ['drafted', 0.70, 0, 0.26], ['quill', 1, 0, 0.26],
  ]) {
    desk.paint(from);
    f.hits[part].click();
    f.check(rest);
    desk.paint(from);
    f.check(rest);
    desk.paint(from - 0.01);
    f.check(from - 0.01);
    f.buttons[stop].click();
    f.check(rest);
  }
  desk.destroy();
});

test('invisible ink ignores even directly dispatched clicks on reverse seeks and manual stills', () => {
  const f = fixture();
  const desk = mountInkDesk(f.root);
  desk.paint(1);
  for (const [part, t] of [
    ['published', 0.758 - Number.EPSILON], ['firstPost', 0.41 - Number.EPSILON],
    ['firstPost', 0.23], ['drafted', 0.162],
  ]) {
    desk.paint(t);
    assert.equal(f.parts[part].getAttribute('opacity'), '0');
    f.hits[part].click();
    f.check(t);
  }
  // The draft flag has flipped, but the fade still rounds to zero at the strike.
  assert.equal(f.buttons[0].attrs.has('data-imprinted'), true);
  desk.paint(1);
  f.buttons[1].click();
  f.hits.published.click();
  f.check(0.60);
  f.hits.quill.click();
  f.hits.firstPost.click();
  desk.paint(1);
  f.check(0.26);
  desk.destroy();
});

test('the first press on the automatic page freezes it; the second restores the exact host frame', () => {
  const f = fixture();
  const desk = mountInkDesk(f.root);
  for (const [t, index, rest] of [
    [0, 0, 0.26], [0.074, 0, 0.26], [0.173, 0, 0.26],
    [0.41 - Number.EPSILON, 1, 0.60], [0.527, 1, 0.60], [0.8925, 2, 1],
  ]) {
    desk.paint(t);
    assert.equal(f.buttons[index].getAttribute('aria-pressed'), 'true');
    f.buttons[index].click();
    desk.paint(t);
    desk.paint(t + Number.EPSILON);
    f.check(rest);
    f.buttons[index].click();
    f.check(t);
  }
  desk.destroy();
});

test('paper, nib and register toggle by stop, without stacking intermediate stills', () => {
  const f = fixture();
  const desk = mountInkDesk(f.root);
  const t = 0.8925;
  desk.paint(t);
  for (const [part, index, rest] of [
    ['quill', 0, 0.26], ['drafted', 0, 0.26], ['firstPost', 1, 0.60], ['published', 2, 1],
  ]) {
    f.buttons[index].click();
    f.check(rest);
    f.hits[part].click();
    f.check(t);
    f.hits[part].click();
    f.check(rest);
    f.buttons[index].click();
    f.check(t);
  }
  f.hits.firstPost.click();
  f.check(0.60);
  f.buttons[2].click();
  f.check(1);
  f.hits.quill.click();
  f.check(0.26);
  f.hits.firstPost.click(); // B existed at the host position but is now invisible.
  f.check(0.26);
  f.hits.drafted.click();
  f.check(t);
  desk.destroy();
});

test('a real seek cancels the selection and replaces its return position in either direction', () => {
  const f = fixture();
  const desk = mountInkDesk(f.root);
  desk.paint(0.8925);
  for (const t of [0.335, 0.527]) {
    f.buttons[1].click();
    f.check(0.60);
    desk.paint(t);
    f.check(t);
    f.buttons[1].click();
    f.check(0.60);
    f.hits.firstPost.click();
    f.check(t);
  }
  // The same B impression is now in flight; it moves to the board and back.
  f.hits.firstPost.click();
  f.check(0.60);
  f.hits.firstPost.click();
  f.check(0.527);
  desk.destroy();
});

test('without paint the full plate is home; a pending first paint seeds the return without interrupting', () => {
  const f = fixture();
  const desk = mountInkDesk(f.root);
  f.check(1);
  f.hits.firstPost.click();
  f.check(0.60);
  f.buttons[0].click();
  f.check(0.26);
  f.hits.quill.click();
  f.check(1);
  f.buttons[0].click();
  desk.paint(0);
  f.check(0.26);
  f.buttons[0].click();
  f.check(0);
  desk.destroy();
});

test('teardown restores a complete static plate, detaches clicks and retires stale paints', () => {
  const f = fixture();
  const first = mountInkDesk(f.root);
  first.paint(0.345);
  f.buttons[0].click();
  f.check(0.26);
  first.destroy();
  first.destroy();
  assert.equal(f.root.attrs.has('data-ink-live'), false);
  assert.equal(f.vars.size, 0);
  for (const node of [...f.pages, ...f.buttons]) {
    assert.equal(node.listeners.size, 0);
    assert.equal(node.attrs.size, 0);
  }
  for (const hit of Object.values(f.hits)) assert.equal(hit.listeners.size, 0);
  f.hits.quill.click();
  f.buttons[0].click();
  first.paint(0.05);
  assert.equal(f.parts.pinA.getAttribute('opacity'), '1');
  const second = mountInkDesk(f.root);
  for (const hit of Object.values(f.hits)) assert.equal(hit.listeners.size, 1);
  f.buttons[0].click();
  f.check(0.26);
  f.hits.drafted.click();
  f.check(1);
  second.paint(0.5);
  first.paint(1);
  f.check(0.5);
  second.destroy();
});
