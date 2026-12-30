import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPreferences } from './preferences.mjs';

const mouse = { pointerType: 'mouse' };

function fakeClock() {
  let now = 0, id = 0;
  const tasks = new Map();
  return {
    setTimeout(fn, ms) {
      tasks.set(id, { fn, at: now + ms });
      return id++;
    },
    clearTimeout(key) { tasks.delete(key); },
    get pending() { return tasks.size; },
    tick(ms) {
      const end = now + ms;
      while (tasks.size) {
        const [key, task] = [...tasks].sort((a, b) => a[1].at - b[1].at)[0];
        if (task.at > end) break;
        tasks.delete(key);
        now = task.at;
        task.fn();
      }
      now = end;
    },
  };
}

// One document per test. Dispatch through ancestors, including capture listeners,
// but don't bubble boundary events or synthesize browser defaults like Tab.
function fixture(branchCount = 0) {
  const clock = fakeClock();
  const listeners = new Set();
  function node(parent, tagName = 'DIV') {
    let hidden;
    return {
      parent, tagName,
      ownerDocument: parent?.ownerDocument ?? parent,
      get hidden() { return hidden; },
      set hidden(value) {
        hidden = value;
        // A hidden subtree can synchronously lose focus with no relatedTarget.
        if (value && this.contains(doc.activeElement)) focus(null);
      },
      setAttribute(name, value) { this[name] = String(value); },
      contains(other) {
        for (let p = other; p; p = p.parent) if (p === this) return true;
        return false;
      },
      focus() { focus(this); },
      addEventListener(type, fn, capture = false) {
        listeners.add({ target: this, type, fn, capture });
      },
      removeEventListener(type, fn, capture = false) {
        for (const l of listeners) {
          if (l.target === this && l.type === type && l.fn === fn && l.capture === capture) {
            listeners.delete(l);
          }
        }
      },
      emit(type, init = {}) {
        const event = {
          type, target: this, relatedTarget: null, defaultPrevented: false, ...init,
          preventDefault() { this.defaultPrevented = true; },
        };
        const path = [];
        for (let p = this; p; p = p.parent) path.push(p);
        function dispatch(target, capture) {
          for (const l of listeners) {
            if (l.target === target && l.type === type && l.capture === capture) l.fn(event);
          }
        }
        for (const target of [...path].reverse()) dispatch(target, true);
        for (const target of path) {
          dispatch(target, false);
          if (type === 'pointerenter' || type === 'pointerleave') break;
        }
        return event;
      },
    };
  }

  const doc = node();
  doc.defaultView = clock;
  const outside = node(doc);
  doc.activeElement = outside;
  function focus(next) {
    const old = doc.activeElement;
    if (old === next) return;
    doc.activeElement = null;
    old?.emit('focusout', { relatedTarget: next });
    doc.activeElement = next;
    next?.emit('focusin', { relatedTarget: old });
  }

  function tabTo(next, shiftKey = false) {
    const event = doc.activeElement.emit('keydown', { key: 'Tab', shiftKey });
    assert.equal(event.defaultPrevented, false);
    next.focus();
    assert.equal(doc.activeElement, next);
  }

  function mount() {
    const root = node(doc), button = node(root, 'BUTTON'), panel = node(root);
    const field = node(node(panel)), other = node(panel, 'BUTTON');
    const branches = Array.from({ length: branchCount }, () => {
      const trigger = node(panel, 'BUTTON'), icon = node(trigger), menu = node(panel);
      const first = node(node(menu), 'A'), last = node(menu, 'A');
      trigger.nextElementSibling = menu;
      menu.querySelector = selector => selector === 'a[href]' ? first : null;
      return { trigger, icon, menu, first, last };
    });
    function check(open) {
      assert.equal(panel.hidden, !open);
      assert.equal(button['aria-expanded'], String(open));
    }
    function checkBranch(expected = null) {
      for (const item of branches) {
        assert.equal(item.menu.hidden, item !== expected);
        assert.equal(item.trigger['aria-expanded'], String(item === expected));
      }
    }
    const api = branchCount
      ? mountPreferences(root, button, panel, branches.map(item => item.trigger))
      : mountPreferences(root, button, panel);
    return { root, button, panel, field, other, check, branches, checkBranch, ...api };
  }
  return { doc, outside, focus, tabTo, clock, listeners, mount, ...mount() };
}

function press(target, pointerType = 'mouse') {
  target.emit('pointerdown', { pointerType });
  target.emit('pointerup', { pointerType });
  target.emit('click', { pointerType });
}

test('mouse preview survives the gap in both directions; only the last leave expires', () => {
  const { root, button, panel, clock, check, doc, outside } = fixture();
  check(false);
  root.emit('pointerenter', mouse);
  button.emit('pointerenter', mouse);
  check(true);
  button.emit('pointerleave', mouse);
  root.emit('pointerleave', mouse);
  clock.tick(150);
  panel.emit('pointerenter', mouse);
  clock.tick(300);
  check(true);
  panel.emit('pointerleave', mouse);
  clock.tick(180);
  button.emit('pointerenter', mouse);
  clock.tick(300);
  check(true);
  button.emit('pointerleave', mouse);
  clock.tick(199);
  check(true);
  clock.tick(1);
  check(false);
  assert.equal(doc.activeElement, outside);
});

test('click pins instead of toggling a preview; dismissal requires a new mouse visit', () => {
  const { button, panel, clock, check } = fixture();
  button.emit('pointerenter', mouse);
  check(true);
  press(button);
  button.emit('pointerleave', mouse);
  clock.tick(500);
  check(true);
  button.emit('pointerenter', mouse);
  press(button);
  check(false);
  button.emit('pointerenter', mouse);
  check(false);
  button.emit('pointerleave', mouse);
  button.emit('pointerenter', mouse);
  check(true);
  panel.emit('pointerleave', mouse);
  button.emit('click', { detail: 0 });
  clock.tick(500);
  check(true);
});

test('pen and touch can activate but their boundaries cannot start, end or prolong hover', () => {
  for (const pointerType of ['pen', 'touch']) {
    const { button, panel, clock, check } = fixture();
    button.emit('pointerenter', { pointerType });
    check(false);
    press(button, pointerType);
    check(true);
    press(button, pointerType);
    check(false);
    button.emit('pointerenter', mouse);
    button.emit('pointerleave', { pointerType });
    clock.tick(300);
    check(true);
    button.emit('pointerleave', mouse);
    panel.emit('pointerenter', { pointerType });
    clock.tick(200);
    check(false);
  }
});

test('panel focus wins the leave race, even across descendants; button focus alone does not', () => {
  const { button, panel, field, other, clock, check } = fixture();
  button.emit('pointerenter', mouse);
  button.emit('pointerleave', mouse);
  clock.tick(190);
  field.focus();
  clock.tick(200);
  check(true);
  other.focus();
  panel.emit('pointerenter', mouse);
  panel.emit('pointerleave', mouse);
  clock.tick(300);
  check(true);
  button.focus();
  clock.tick(200);
  check(false);
});

test('native keyboard click leaves Tab and scrolling alone; Escape restores only local focus', () => {
  const { button, field, doc, outside, check } = fixture();
  button.focus();
  button.emit('click', { detail: 0 });
  check(true);
  assert.equal(doc.activeElement, button);
  assert.equal(button.emit('keydown', { key: 'Tab' }).defaultPrevented, false);
  field.focus();
  assert.equal(field.emit('wheel', { deltaY: 40 }).defaultPrevented, false);
  assert.equal(field.emit('keydown', { key: 'PageDown' }).defaultPrevented, false);
  check(true);
  field.emit('keydown', { key: 'Escape' });
  check(false);
  assert.equal(doc.activeElement, button);
  button.emit('click');
  button.emit('keydown', { key: 'Escape' });
  check(false);
  assert.equal(doc.activeElement, button);
  outside.focus();
  button.emit('pointerenter', mouse);
  check(true);
  assert.equal(outside.emit('keydown', { key: 'Escape' }).defaultPrevented, false);
  check(false);
  assert.equal(doc.activeElement, outside);
});

test('focus outside dismisses; a null destination waits for focus to settle', () => {
  const { button, field, other, outside, focus, clock, check } = fixture();
  button.emit('click');
  field.focus();
  focus(null);
  other.focus();
  clock.tick(0);
  check(true);
  outside.focus();
  check(false);
  button.emit('click');
  field.focus();
  focus(null);
  clock.tick(0);
  check(false);
  button.emit('pointerenter', mouse);
  check(true);
  outside.focus(); // No focusout from this instance.
  check(false);
});

test('an internal press may blur a field long before click, including on the toggle', () => {
  const { button, field, other, focus, clock, check } = fixture();
  button.emit('click');
  for (const target of [other, button]) {
    field.focus();
    target.emit('pointerdown', mouse);
    focus(null);
    clock.tick(400);
    check(true);
    target.emit('pointerup', mouse);
    target.emit('click');
    check(target !== button);
  }
});

test('outside pointerdown never consumes a click or leaves a stale blur, in either order', () => {
  for (const blurFirst of [true, false]) {
    const { button, field, outside, focus, clock, check, doc } = fixture();
    button.emit('click');
    field.focus();
    if (blurFirst) focus(null);
    assert.equal(outside.emit('pointerdown', mouse).defaultPrevented, false);
    check(false);
    if (!blurFirst) focus(null);
    outside.focus();
    outside.emit('pointerup', mouse);
    outside.addEventListener('click', () => button.emit('click'));
    assert.equal(outside.emit('click').defaultPrevented, false);
    clock.tick(500);
    check(true);
    assert.equal(doc.activeElement, outside);
  }
});

test('close is explicit about focus; destroy clears pending work and all listeners', () => {
  const { button, doc, outside, check, clock, focus, listeners, close, destroy } = fixture();
  button.emit('click');
  close();
  check(false);
  assert.equal(doc.activeElement, outside);
  button.emit('click');
  close(true);
  check(false);
  assert.equal(doc.activeElement, button);
  button.emit('pointerenter', mouse);
  button.emit('pointerleave', mouse);
  focus(null);
  assert.ok(clock.pending > 0);
  destroy();
  destroy();
  assert.equal(clock.pending, 0);
  assert.equal(listeners.size, 0);
  button.emit('pointerenter', mouse);
  button.emit('click');
  clock.tick(500);
  check(false);
});

test('instances share a document but not timers, mouse state or teardown', () => {
  const a = fixture();
  const b = a.mount();
  a.button.emit('pointerenter', mouse);
  a.button.emit('pointerleave', mouse);
  b.button.emit('pointerenter', mouse);
  a.clock.tick(200);
  a.check(false);
  b.check(true);
  a.button.emit('click');
  press(b.button);
  a.check(false);
  b.check(true);
  a.destroy();
  b.field.focus();
  b.field.emit('keydown', { key: 'Escape' });
  b.check(false);
  assert.equal(a.doc.activeElement, b.button);
  b.destroy();
  assert.equal(a.listeners.size, 0);
});

test('both previews survive a gap; the submenu has its own leave deadline', () => {
  const { root, panel, branches: [lang], check, checkBranch, clock } = fixture(2);
  checkBranch();
  root.emit('pointerenter', mouse);
  panel.emit('pointerenter', mouse);
  lang.trigger.emit('pointerenter', mouse);
  checkBranch(lang);
  for (const [from, to] of [[lang.trigger, lang.menu], [lang.menu, lang.trigger]]) {
    from.emit('pointerleave', mouse);
    panel.emit('pointerleave', mouse);
    root.emit('pointerleave', mouse);
    clock.tick(180);
    check(true);
    checkBranch(lang);
    root.emit('pointerenter', mouse);
    panel.emit('pointerenter', mouse);
    to.emit('pointerenter', mouse);
    clock.tick(300);
    check(true);
    checkBranch(lang);
  }
  lang.trigger.emit('pointerleave', { ...mouse, relatedTarget: panel });
  clock.tick(199);
  checkBranch(lang);
  clock.tick(1);
  checkBranch();
  check(true);
});

test('switching rows cancels stale leave; a plain sibling dismisses only a preview', () => {
  const { button, branches: [lang, version], other, clock, checkBranch } = fixture(2);
  button.emit('click');
  lang.trigger.emit('pointerenter', mouse);
  lang.trigger.emit('pointerleave', mouse);
  clock.tick(160);
  version.trigger.emit('pointerenter', mouse);
  clock.tick(300);
  checkBranch(version);
  version.trigger.emit('pointerleave', { ...mouse, relatedTarget: other });
  other.emit('pointerenter', mouse);
  checkBranch();
  lang.trigger.emit('pointerenter', mouse);
  press(lang.icon);
  lang.trigger.emit('pointerleave', mouse);
  other.emit('pointerenter', mouse);
  clock.tick(500);
  checkBranch(lang);
  lang.trigger.emit('pointerenter', mouse);
  press(lang.trigger);
  lang.trigger.emit('pointerenter', mouse);
  checkBranch();
  lang.trigger.emit('pointerleave', mouse);
  lang.trigger.emit('pointerenter', mouse);
  checkBranch(lang);
});

test('passing another trigger cannot replace a click pin; an explicit click can', () => {
  const { button, branches: [lang, version], doc, clock, checkBranch } = fixture(2);
  press(button);
  lang.trigger.emit('pointerenter', mouse);
  lang.trigger.focus();
  press(lang.trigger);
  lang.trigger.emit('pointerleave', { ...mouse, relatedTarget: version.trigger });
  version.trigger.emit('pointerenter', mouse);
  checkBranch(lang);
  clock.tick(300);
  checkBranch(lang);
  assert.equal(doc.activeElement, lang.trigger);

  // Even when the browser doesn't transfer focus, the click must switch pins.
  press(version.icon);
  checkBranch(version);
  version.trigger.emit('pointerleave', mouse);
  lang.trigger.emit('pointerenter', mouse);
  clock.tick(300);
  checkBranch(version);
  lang.trigger.emit('keydown', { key: 'ArrowLeft' });
  checkBranch(lang);
  assert.equal(doc.activeElement, lang.first);
});

test('touch and pen boundaries do nothing; each native click toggles exactly once', () => {
  for (const pointerType of ['touch', 'pen']) {
    const { button, branches: [lang, version], check, checkBranch, clock } = fixture(2);
    press(button, pointerType);
    function tap({ trigger }, before, after) {
      trigger.emit('pointerenter', { pointerType });
      trigger.emit('pointerdown', { pointerType });
      trigger.emit('pointerup', { pointerType });
      trigger.emit('pointerleave', { pointerType });
      checkBranch(before); // Touch/pen boundaries alone never switch menus.
      trigger.focus();
      // Focus can leave the old branch before the new trigger's native click.
      checkBranch(before?.trigger === trigger ? before : null);
      trigger.emit('click', { pointerType });
      clock.tick(300);
      check(true);
      checkBranch(after);
    }
    tap(lang, null, lang);
    tap(lang, lang, null);
    lang.trigger.emit('pointerenter', mouse);
    tap(lang, lang, lang);
    lang.trigger.emit('pointerleave', mouse);
    clock.tick(300);
    checkBranch(lang);
    tap(version, lang, version);
    tap(version, version, null);
  }
});

test('left opens the focused entry over a different preview; right and Escape return one level', () => {
  const { button, branches: [lang, version], doc, check, checkBranch, clock } = fixture(2);
  button.focus();
  button.emit('click', { detail: 0 });
  lang.trigger.emit('pointerenter', mouse);
  lang.trigger.emit('pointerleave', mouse);
  version.trigger.focus();
  assert.ok(version.trigger.emit('keydown', { key: 'ArrowLeft' }).defaultPrevented);
  clock.tick(400);
  checkBranch(version);
  assert.equal(doc.activeElement, version.first);
  version.last.focus();
  assert.ok(version.last.emit('keydown', { key: 'ArrowRight' }).defaultPrevented);
  checkBranch();
  check(true);
  assert.equal(doc.activeElement, version.trigger);
  version.trigger.emit('click', { detail: 0 });
  version.trigger.emit('keydown', { key: 'ArrowLeft' });
  assert.equal(doc.activeElement, version.first);
  assert.ok(version.first.emit('keydown', { key: 'Escape' }).defaultPrevented);
  checkBranch();
  check(true);
  assert.equal(doc.activeElement, version.trigger);
  assert.ok(version.trigger.emit('keydown', { key: 'Escape' }).defaultPrevented);
  check(false);
  assert.equal(doc.activeElement, button);
});

test('Tab to a sibling closes only the old branch; Escape now returns to the gear', () => {
  const { button, branches: [lang, version], other, doc, tabTo, check, checkBranch } = fixture(2);
  press(button);
  lang.trigger.focus();
  lang.trigger.emit('keydown', { key: 'ArrowLeft' });
  assert.equal(doc.activeElement, lang.first);
  tabTo(lang.last);
  checkBranch(lang);
  tabTo(version.trigger);
  checkBranch();
  check(true);
  tabTo(other);
  checkBranch();
  check(true);
  other.emit('keydown', { key: 'Escape' });
  check(false);
  assert.equal(doc.activeElement, button);
});

test('Shift+Tab and link presses stay within a branch; focus on a plain row ends it', () => {
  const { button, branches: [lang], other, tabTo, clock, focus, check, checkBranch } = fixture(2);
  press(button);
  lang.trigger.focus();
  lang.trigger.emit('keydown', { key: 'ArrowLeft' });
  tabTo(lang.trigger, true);
  clock.tick(300);
  checkBranch(lang);

  assert.equal(lang.last.emit('pointerdown', mouse).defaultPrevented, false);
  focus(null);
  clock.tick(300);
  checkBranch(lang);
  lang.last.focus();
  lang.last.emit('pointerup', mouse);
  assert.equal(lang.last.emit('click', mouse).defaultPrevented, false);
  checkBranch(lang);
  tabTo(lang.first, true);
  tabTo(lang.trigger, true);
  checkBranch(lang);
  other.focus();
  checkBranch();
  check(true);
});

test('a hover does not claim document keys or focus, and links keep native activation', () => {
  const { button, branches: [lang], outside, other, doc, checkBranch, check } = fixture(2);
  button.emit('pointerenter', mouse);
  lang.trigger.emit('pointerenter', mouse);
  for (const target of [outside, other, button]) {
    for (const key of ['ArrowLeft', 'ArrowRight']) {
      assert.equal(target.emit('keydown', { key }).defaultPrevented, false);
    }
  }
  checkBranch(lang);
  assert.equal(outside.emit('keydown', { key: 'Escape' }).defaultPrevented, false);
  checkBranch();
  check(true);
  assert.equal(doc.activeElement, outside);
  lang.trigger.emit('click');
  lang.first.focus();
  for (const key of ['Enter', 'Tab', 'ArrowLeft']) {
    assert.equal(lang.first.emit('keydown', { key }).defaultPrevented, false);
  }
  assert.equal(lang.first.emit('keydown', { key: 'ArrowRight', altKey: true }).defaultPrevented, false);
  assert.equal(lang.first.emit('pointerdown', mouse).defaultPrevented, false);
  lang.first.emit('pointerup', mouse);
  assert.equal(lang.first.emit('click', mouse).defaultPrevented, false);
  checkBranch(lang);
});

test('focused links survive mouse leave and an internal blur; real focus loss clears both levels', () => {
  const { button, branches: [lang], outside, focus, clock, check, checkBranch } = fixture(2);
  button.emit('pointerenter', mouse);
  lang.trigger.emit('pointerenter', mouse);
  lang.trigger.emit('pointerleave', mouse);
  button.emit('pointerleave', mouse);
  clock.tick(180);
  lang.first.focus();
  clock.tick(300);
  focus(null);
  lang.last.focus();
  clock.tick(300);
  check(true);
  checkBranch(lang);
  outside.focus();
  check(false);
  checkBranch();
  button.emit('click');
  lang.trigger.emit('click');
  lang.first.focus();
  focus(null);
  clock.tick(0);
  check(false);
  checkBranch();
});

test('an internal activation survives blur both before click and while hiding the old link', () => {
  const { root, button, branches: [lang, version], clock, focus, check, checkBranch } = fixture(2);
  button.emit('pointerenter', mouse);
  button.emit('pointerleave', mouse);
  lang.trigger.emit('pointerenter', mouse);
  clock.tick(300);
  checkBranch(lang);
  press(lang.trigger);
  root.emit('pointerleave', mouse);
  clock.tick(300);
  check(true);
  checkBranch(lang);

  lang.trigger.focus();
  lang.trigger.emit('keydown', { key: 'ArrowLeft' });
  version.trigger.emit('pointerenter', mouse);
  checkBranch(lang); // Hover can't hide the keyboard user's focused link.
  press(version.trigger, 'touch'); // No focus transfer until the old link is hidden.
  clock.tick(0);
  check(true);
  checkBranch(version);
  version.first.focus();
  version.trigger.emit('pointerdown', mouse);
  focus(null);
  clock.tick(400);
  checkBranch(version);
  version.trigger.emit('pointerup', mouse);
  version.trigger.emit('click', mouse);
  clock.tick(0);
  check(true);
  checkBranch();
});

test('outside press, gear toggle and host close reset pinned branches synchronously', () => {
  const { button, branches: [lang], outside, doc, close, check, checkBranch, clock } = fixture(2);
  const actions = [
    () => outside.emit('pointerdown', mouse), () => button.emit('click'), close, () => close(true),
  ];
  for (const dismiss of actions) {
    button.emit('click');
    checkBranch();
    lang.trigger.emit('click');
    lang.first.focus();
    checkBranch(lang);
    dismiss();
    check(false);
    checkBranch();
    assert.equal(clock.pending, 0);
    lang.trigger.emit('click');
    checkBranch();
  }
  assert.equal(doc.activeElement, button);
});

test('destroy cancels branch work and removes only this instance’s handlers', () => {
  const a = fixture(2), b = a.mount();
  const [lang] = a.branches, [, version] = b.branches;
  a.button.emit('click');
  lang.trigger.emit('pointerenter', mouse);
  lang.trigger.emit('pointerleave', mouse);
  b.button.emit('click');
  version.trigger.emit('click');
  assert.ok(a.clock.pending > 0);
  a.destroy();
  assert.equal(a.clock.pending, 0);
  a.button.emit('click');
  lang.trigger.emit('pointerenter', mouse);
  lang.trigger.emit('click');
  a.clock.tick(500);
  a.check(false);
  a.checkBranch();
  b.check(true);
  b.checkBranch(version);
  version.trigger.focus();
  version.trigger.emit('keydown', { key: 'ArrowLeft' });
  assert.equal(a.doc.activeElement, version.first);
  b.destroy();
  b.check(false);
  b.checkBranch();
  assert.equal(a.listeners.size, 0);
  assert.equal(a.clock.pending, 0);
});
