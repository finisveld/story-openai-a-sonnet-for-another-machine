import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterGroups } from './fold-index.mjs';

test('chapter starts are inclusive and preserve reading order', () => {
  const ids = Object.freeze(['intro', 's10', 's2', 's1', 'notes']);
  const starts = Object.freeze(['intro', 's10', 'notes']);
  const { groups, indexOf } = chapterGroups(ids, starts);

  assert.deepEqual(groups, [['intro'], ['s10', 's2', 's1'], ['notes']]);
  assert.deepEqual(ids.map(indexOf), [0, 1, 1, 1, 2]);
  assert.equal(indexOf('missing'), -1);
});

test('nearest prefers self, then the latest predecessor, then the first successor', () => {
  const { nearest } = chapterGroups(['z', 'b', 'c', 'd', 'e', 'a'], ['z']);
  const visible = Object.freeze(['a', 'b', 'e', 'z', 'b', 'unknown']);

  assert.equal(nearest('b', visible), 'b');
  assert.equal(nearest('d', visible), 'b');
  assert.equal(nearest('d', ['e', 'z']), 'z');
  assert.equal(nearest('c', ['a', 'e', 'a']), 'e');
  assert.equal(nearest('z', ['a', 'b']), 'b');
  assert.equal(nearest('a', ['z', 'e']), 'e');
});

test('nearest never crosses a chapter boundary or guesses an unknown target', () => {
  const { nearest } = chapterGroups(['a', 'b', 'c', 'd'], ['a', 'b', 'd']);
  assert.equal(nearest('b', ['a', 'c', 'd']), 'c');
  assert.equal(nearest('c', ['a', 'd', 'missing']), null);
  assert.equal(nearest('d', ['c']), null);
  assert.equal(nearest('a', []), null);
  assert.equal(nearest('missing', ['missing', 'a']), null);
});

test('prototype names are ordinary IDs and unknown names are not inherited', () => {
  const ids = ['__proto__', 'constructor', 'toString', 'hasOwnProperty'];
  const { groups, indexOf, nearest } = chapterGroups(ids, ['__proto__', 'toString']);
  assert.deepEqual(groups, [['__proto__', 'constructor'], ['toString', 'hasOwnProperty']]);
  assert.deepEqual(ids.map(indexOf), [0, 0, 1, 1]);
  assert.equal(indexOf('valueOf'), -1);
  assert.equal(nearest('constructor', ['valueOf', '__proto__']), '__proto__');
  assert.equal(nearest('toString', ['constructor', 'hasOwnProperty']), 'hasOwnProperty');
});

test('the chapter snapshot survives edits while visibility is read on each call', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const starts = ['a', 'd'];
  const { groups, indexOf, nearest } = chapterGroups(ids, starts);
  ids.reverse();
  starts.length = 0;
  assert.deepEqual(groups, [['a', 'b', 'c'], ['d']]);

  groups[0].reverse();
  groups.pop();
  assert.equal(indexOf('d'), 1);
  const visible = ['a', 'c', 'd'];
  assert.equal(nearest('b', visible), 'a');
  visible.shift();
  assert.equal(nearest('b', visible), 'c');
});

test('empty book and single section', () => {
  const empty = chapterGroups([], []);
  assert.deepEqual(empty.groups, []);
  assert.equal(empty.indexOf('a'), -1);
  assert.equal(empty.nearest('a', ['a']), null);

  const single = chapterGroups(['a'], ['a']);
  assert.deepEqual(single.groups, [['a']]);
  assert.equal(single.indexOf('a'), 0);
  assert.equal(single.nearest('a', ['a', 'a']), 'a');
  assert.equal(single.nearest('a', []), null);
});

test('rejects duplicate sections and missing, unknown, repeated or unordered starts', () => {
  assert.throws(() => chapterGroups(['a', 'b', 'a'], ['a']), RangeError);
  assert.throws(() => chapterGroups([], ['a']), RangeError);
  for (const starts of [[], ['b'], ['a', 'x'], ['a', 'b', 'b'], ['a', 'c', 'b']]) {
    assert.throws(() => chapterGroups(['a', 'b', 'c'], starts), RangeError);
  }
});

test('validates every list, even after a visible match', () => {
  const { nearest } = chapterGroups(['a'], ['a']);
  for (const invalid of [undefined, null, 'a', {}, ['a', 2], ['a', ''], ['a', null], Array(1)]) {
    assert.throws(() => chapterGroups(invalid, ['a']), TypeError);
    assert.throws(() => chapterGroups(['a'], invalid), TypeError);
    assert.throws(() => nearest('a', invalid), TypeError);
  }
});

import { mountIndex } from './fold-index.mjs';

// Only the tree, attribute delivery and scroll geometry used by the register.
// Native Node EventTarget supplies currentTarget and real listener removal.
class ElementStub extends EventTarget {
  children = [];
  attributes = new Map();
  observers = new Map();
  parentNode = null;
  scrollTop = 0;
  clientHeight = 0;
  clientTop = 0;
  y = 0;

  constructor(doc, tag) {
    super();
    this.ownerDocument = doc;
    this.tag = tag;
  }

  appendChild(node) { return this.insertBefore(node, null); }
  insertBefore(node, before) {
    node.remove();
    const i = before === null ? this.children.length : this.children.indexOf(before);
    assert.notEqual(i, -1);
    this.children.splice(i, 0, node);
    node.parentNode = this;
    return node;
  }
  remove() {
    if (!this.parentNode) return;
    const siblings = this.parentNode.children;
    siblings.splice(siblings.indexOf(this), 1);
    this.parentNode = null;
  }
  querySelectorAll(selector) {
    return this.children.flatMap(node => {
      const match = selector === 'a[href^="#"]'
        ? node.tag === 'a' && node.getAttribute('href')?.startsWith('#')
        : node.tag === selector;
      return [...(match ? [node] : []), ...node.querySelectorAll(selector)];
    });
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  getAttribute(key) { return this.attributes.get(key) ?? null; }
  hasAttribute(key) { return this.attributes.has(key); }
  setAttribute(key, value) {
    this.attributes.set(key, String(value));
    this.changed(key);
  }
  removeAttribute(key) {
    if (this.attributes.delete(key)) this.changed(key);
  }
  toggleAttribute(key, on) {
    if (on) this.setAttribute(key, '');
    else this.removeAttribute(key);
  }
  changed(key) {
    for (let node = this; node; node = node.parentNode) {
      for (const [observer, options] of node.observers) {
        if (options.attributes && (node === this || options.subtree) && options.attributeFilter.includes(key)) {
          this.ownerDocument.pending.add(observer);
        }
      }
    }
  }
  getBoundingClientRect() {
    const nav = this.parentNode;
    const top = nav?.tag === 'nav' ? nav.y + nav.clientTop + this.y - nav.scrollTop : this.y;
    return { top, bottom: top + 24 };
  }
  fire(name) { this.dispatchEvent(new Event(name)); }
  focus(options) {
    assert.equal(options.preventScroll, true);
    this.ownerDocument.activeElement = this;
  }
}

function book() {
  const pending = new Set();
  class MutationObserver {
    targets = [];
    constructor(callback) { this.callback = callback; }
    observe(target, options) {
      this.targets.push(target);
      target.observers.set(this, options);
    }
    disconnect() {
      for (const target of this.targets) target.observers.delete(this);
      pending.delete(this);
    }
  }
  const doc = {
    defaultView: { MutationObserver }, pending,
    createElement(tag) { return new ElementStub(doc, tag); },
    flush() {
      const batch = [...pending];
      pending.clear();
      for (const observer of batch) observer.callback();
    },
  };
  const dialog = doc.createElement('dialog');
  const starts = ['__proto__', '松林', 'constructor', 'p.4', '100%', 'vi', 'vii', 'viii', 'ix'];
  const chapters = starts.map((id, i) => [id, i ? `Chapter ${i + 1}` : '序 · <春>']);
  dialog.id = 'register';
  dialog.dataset = { edition: 'long', chapters: JSON.stringify(chapters) };
  const title = dialog.appendChild(doc.createElement('h2'));
  const nav = dialog.appendChild(doc.createElement('nav'));
  const bookmark = dialog.appendChild(doc.createElement('button'));
  const first = [];
  const links = [];
  starts.forEach((start, i) => {
    first.push(links.length);
    const ids = i === 0 ? [start, 'b', 'c'] : [start, `end-${i}`];
    ids.forEach((id, j) => {
      const link = nav.appendChild(doc.createElement('a'));
      link.setAttribute('href', `#${i === 1 ? encodeURIComponent(id) : id}`);
      link.appendChild(doc.createElement('small')).textContent = String(links.length + 1);
      link.appendChild(doc.createElement('span')).textContent = id;
      link.y = 100 * i + 25 + 24 * j;
      links.push(link);
    });
  });
  function show() {
    dialog.setAttribute('open', '');
    nav.y = 147.5;
    nav.clientTop = 2;
    nav.clientHeight = 200;
    nav.scrollHeight = 875;
    nav.querySelectorAll('h3').forEach((heading, i) => { heading.y = i * 100; });
  }
  return { doc, dialog, nav, title, bookmark, chapters, first, links, show };
}

function sameNodes(actual, expected) {
  assert.equal(actual.length, expected.length);
  expected.forEach((node, i) => assert.equal(actual[i], node));
}

function marked(buttons, key) {
  return buttons.filter(button => button.hasAttribute(key)).map(button => button.textContent);
}

test('mount adds nine labelled jumps and full-row headings without replacing any link or control', () => {
  const { dialog, nav, title, bookmark, chapters, first, links } = book();
  const parts = links.map(link => [...link.children]);
  let clicked = 0;
  links[1].addEventListener('click', () => clicked++);
  const release = mountIndex(dialog);
  const root = nav.parentNode;
  const buttons = root.querySelectorAll('button');
  const headings = nav.querySelectorAll('h3');
  sameNodes(dialog.children, [title, root, bookmark]);
  sameNodes(dialog.querySelectorAll('a'), links);
  links.forEach((link, i) => sameNodes(link.children, parts[i]));
  assert.deepEqual(buttons.map(button => button.textContent), ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX']);
  assert.equal(headings.length, 9);
  headings.forEach((heading, i) => {
    assert.equal(nav.children[nav.children.indexOf(heading) + 1], links[first[i]]);
    assert.equal(heading.children[0].textContent, buttons[i].textContent);
    assert.equal(heading.children[1].textContent, chapters[i][1]);
    assert.equal(buttons[i].getAttribute('type'), 'button');
    assert.equal(buttons[i].getAttribute('aria-label'), `${buttons[i].textContent} · ${chapters[i][1]}`);
  });
  links[1].fire('click');
  assert.equal(clicked, 1);
  assert.deepEqual(marked(buttons, 'data-active'), ['I']);
  release();
});

test('host can open, set location, center a link, browse, clear and reopen the same register', () => {
  const { doc, dialog, nav, links, first, show } = book();
  const release = mountIndex(dialog);
  const buttons = nav.parentNode.querySelectorAll('button');
  const current = links[first[1] + 1];
  show();
  current.setAttribute('aria-current', 'location');
  nav.scrollTop = 49;
  doc.flush();
  nav.fire('scroll');
  assert.equal(nav.scrollTop, 49);
  assert.deepEqual(marked(buttons, 'data-current'), ['II']);
  assert.deepEqual(marked(buttons, 'data-active'), ['II']);

  nav.scrollTop = 385;
  nav.fire('scroll');
  assert.deepEqual(marked(buttons, 'data-active'), ['V']);
  assert.deepEqual(marked(buttons, 'data-current'), ['II']);
  assert.deepEqual(marked(buttons, 'aria-current'), []);
  assert.equal(current.getAttribute('aria-current'), 'location');
  current.removeAttribute('aria-current');
  doc.flush();
  assert.deepEqual(marked(buttons, 'data-current'), []);
  links[0].setAttribute('aria-current', 'location');
  doc.flush();
  assert.deepEqual(marked(buttons, 'data-current'), ['I']);
  buttons[5].fire('click');
  dialog.removeAttribute('open');
  show();
  doc.flush();
  assert.deepEqual(marked(buttons, 'data-active'), ['I']);
  release();
  assert.equal(links[0].getAttribute('aria-current'), 'location');
});

test('jumps use the inner scrollport, including border, nonzero offset and clamped final chapters', () => {
  const { dialog, nav, doc, links, show } = book();
  links[2].setAttribute('aria-current', 'location');
  const release = mountIndex(dialog);
  const buttons = nav.parentNode.querySelectorAll('button');
  assert.deepEqual(marked(buttons, 'data-current'), ['I']);
  show();
  doc.flush();
  dialog.scrollTop = 17;
  nav.scrollTop = 61;
  buttons[3].dispatchEvent(Object.assign(new Event('click'), { detail: 0 }));
  assert.equal(doc.activeElement, nav.querySelectorAll('h3')[3]);
  assert.equal(doc.activeElement.getAttribute('tabindex'), '-1');
  assert.equal(nav.scrollTop, 300);
  assert.equal(dialog.scrollTop, 17);
  assert.ok(dialog.hasAttribute('open'));
  buttons[7].fire('click');
  nav.fire('scroll');
  assert.equal(nav.scrollTop, 675);
  assert.deepEqual(marked(buttons, 'data-active'), ['VIII']);
  buttons[8].fire('click');
  assert.equal(nav.scrollTop, 675);
  assert.deepEqual(marked(buttons, 'data-active'), ['IX']);
  buttons[0].fire('click');
  assert.equal(nav.scrollTop, 0);
  nav.scrollTop = 675;
  nav.fire('scroll');
  assert.deepEqual(marked(buttons, 'data-active'), ['IX']);
  assert.deepEqual(marked(buttons, 'data-current'), ['I']);
  release();
});

test('release restores the exact tree, cancels pending work and cannot tear down a later mount', () => {
  const { dialog, nav, title, bookmark, links, doc, show } = book();
  const release = mountIndex(dialog);
  assert.equal(mountIndex(dialog), release);
  const buttons = nav.parentNode.querySelectorAll('button');
  assert.equal(buttons.length, 9);
  show();
  links[5].setAttribute('aria-current', 'location');
  assert.equal(doc.pending.size, 1);
  release();
  release();
  assert.equal(doc.pending.size, 0);
  assert.equal(nav.observers.size + dialog.observers.size, 0);
  sameNodes(dialog.children, [title, nav, bookmark]);
  sameNodes(nav.children, links);
  buttons[4].fire('click');
  assert.equal(nav.scrollTop, 0);
  nav.scrollTop = 675;
  nav.fire('scroll');
  assert.deepEqual(marked(buttons, 'data-active'), ['I']);
  const again = mountIndex(dialog);
  release();
  assert.equal(nav.querySelectorAll('h3').length, 9);
  again();
  sameNodes(nav.children, links);
});

test('list wrappers and two different owner documents keep independent trees and observers', () => {
  const { dialog, nav, links, first, doc } = book();
  const other = book();
  const list = nav.appendChild(doc.createElement('ol'));
  const items = links.map(link => {
    const item = list.appendChild(doc.createElement('li'));
    item.appendChild(link);
    return item;
  });
  const release = mountIndex(dialog);
  const releaseOther = mountIndex(other.dialog);
  sameNodes(nav.querySelectorAll('a'), links);
  nav.querySelectorAll('h3').forEach((heading, i) => {
    sameNodes(items[first[i]].children, [heading, links[first[i]]]);
  });
  links[first[3]].setAttribute('aria-current', 'location');
  doc.flush();
  assert.deepEqual(marked(nav.parentNode.querySelectorAll('button'), 'data-current'), ['IV']);
  assert.deepEqual(marked(other.nav.parentNode.querySelectorAll('button'), 'data-current'), []);
  release();
  sameNodes(nav.children, [list]);
  sameNodes(list.children, items);
  items.forEach((item, i) => sameNodes(item.children, [links[i]]));
  assert.equal(other.nav.querySelectorAll('h3').length, 9);
  releaseOther();
});

test('short, missing and malformed registers stay usable and may be retried', () => {
  mountIndex(null)();
  mountIndex({ id: 'register', dataset: { edition: 'short' } })();
  mountIndex({ id: 'other', dataset: { edition: 'long' } })();
  const { dialog, nav, links, chapters, title, bookmark } = book();
  const valid = dialog.dataset.chapters;
  const withFirst = pair => JSON.stringify([pair, ...chapters.slice(1)]);
  for (const data of [undefined, '{', 'null', '[]', JSON.stringify(chapters.slice(1)),
    withFirst(null), withFirst([1, 'One']), withFirst(['__proto__', ' ']), withFirst(['b', 'One']),
    JSON.stringify([...chapters.slice(0, 8), chapters[7]]), JSON.stringify([...chapters, ['x', 'X']])]) {
    dialog.dataset.chapters = data;
    const skip = mountIndex(dialog);
    sameNodes(dialog.children, [title, nav, bookmark]);
    sameNodes(nav.children, links);
    skip();
  }
  dialog.dataset.chapters = valid;
  nav.remove();
  mountIndex(dialog)();
  dialog.insertBefore(nav, bookmark);
  links[2].setAttribute('href', '#b');
  const skip = mountIndex(dialog);
  assert.equal(nav.parentNode, dialog);
  skip();
  links[2].setAttribute('href', '#c');
  const release = mountIndex(dialog);
  assert.equal(nav.querySelectorAll('h3').length, 9);
  release();
});

test('a queued callback from a released mount cannot change a newer mount or its scroll position', () => {
  const { doc, dialog, nav, links, first } = book();
  const releaseOld = mountIndex(dialog);
  const oldButtons = nav.parentNode.querySelectorAll('button');

  dialog.setAttribute('open', '');
  links[first[1]].setAttribute('aria-current', 'location');
  const queued = [...doc.pending][0];
  assert.ok(queued);
  const oldCallback = queued.callback;
  releaseOld();

  links[first[1]].removeAttribute('aria-current');
  links[first[7]].setAttribute('aria-current', 'location');
  nav.scrollTop = 413;
  const releaseNew = mountIndex(dialog);
  const newButtons = nav.parentNode.querySelectorAll('button');
  assert.deepEqual(marked(newButtons, 'data-current'), ['VIII']);
  assert.deepEqual(marked(newButtons, 'data-active'), ['VIII']);

  // Simulate a browser-delivered observer callback that was already queued by the old open.
  oldCallback();
  assert.equal(nav.scrollTop, 413);
  assert.deepEqual(marked(newButtons, 'data-current'), ['VIII']);
  assert.deepEqual(marked(newButtons, 'data-active'), ['VIII']);
  assert.deepEqual(marked(oldButtons, 'data-current'), ['VIII']);
  releaseNew();
});

test('pointer chapter selection changes local markers without taking host-managed focus, then follows reopen state', () => {
  const { doc, dialog, nav, links, first, show } = book();
  const release = mountIndex(dialog);
  const buttons = nav.parentNode.querySelectorAll('button');
  const hostFocus = links[2];
  doc.activeElement = hostFocus;
  const pointerClick = Object.assign(new Event('click'), { detail: 1 });

  buttons[6].dispatchEvent(pointerClick);
  assert.equal(doc.activeElement, hostFocus);
  assert.deepEqual(marked(buttons, 'data-active'), ['VII']);
  assert.deepEqual(marked(buttons, 'data-current'), []);

  links[first[6]].setAttribute('aria-current', 'location');
  dialog.setAttribute('open', '');
  dialog.removeAttribute('open');
  show();
  doc.flush();
  assert.equal(doc.activeElement, hostFocus);
  assert.deepEqual(marked(buttons, 'data-current'), ['VII']);
  assert.deepEqual(marked(buttons, 'data-active'), ['VII']);

  links[first[6]].removeAttribute('aria-current');
  links[first[4]].setAttribute('aria-current', 'location');
  dialog.removeAttribute('open');
  show();
  doc.flush();
  assert.deepEqual(marked(buttons, 'data-current'), ['V']);
  assert.deepEqual(marked(buttons, 'data-active'), ['V']);
  release();
});

test('release restores host data attributes and current location while removing only owned state', () => {
  const { dialog, nav, links, bookmark } = book();
  const hostAttributes = [
    [dialog, 'data-shell', 'kept'],
    [dialog, 'data-edition-note', 'long-read'],
    [nav, 'data-scroll-owner', 'host'],
    [nav, 'aria-label', 'Contents'],
    [links[3], 'data-section-kind', 'named'],
    [links[3], 'aria-current', 'location'],
    [bookmark, 'data-bookmark-state', 'saved'],
  ];
  hostAttributes.forEach(([node, name, value]) => node.setAttribute(name, value));
  const before = hostAttributes.map(([node, name]) => [node, name, node.getAttribute(name)]);
  const release = mountIndex(dialog);
  assert.equal(marked(nav.parentNode.querySelectorAll('button'), 'data-current').length, 1);
  release();

  before.forEach(([node, name, value]) => assert.equal(node.getAttribute(name), value));
  assert.equal(dialog.querySelectorAll('.fold-index').length, 0);
  assert.equal(nav.querySelectorAll('h3').length, 0);
  assert.equal(nav.parentNode, dialog);
  assert.equal(bookmark.parentNode, dialog);

  const remountRelease = mountIndex(dialog);
  const remountedButtons = nav.parentNode.querySelectorAll('button');
  assert.deepEqual(marked(remountedButtons, 'data-current'), ['II']);
  assert.deepEqual(marked(remountedButtons, 'data-active'), ['II']);
  remountRelease();
});

test('retains all 100 named links and bilingual chapter data through a full mount', () => {
  const { dialog, nav, doc, links, chapters, show } = book();
  const originalHrefs = links.map(link => link.getAttribute('href'));
  for (let i = links.length; i < 100; i++) {
    const link = nav.appendChild(doc.createElement('a'));
    link.setAttribute('href', `#section-${i}`);
    link.appendChild(doc.createElement('small')).textContent = String(i + 1);
    link.appendChild(doc.createElement('span')).textContent = i % 2 ? `Section ${i + 1}` : `小节 ${i + 1}`;
    links.push(link);
  }
  chapters.forEach((chapter, i) => {
    chapter[1] = i % 2 ? `Chapter ${i + 1} · 第${i + 1}章` : `第${i + 1}章 · Chapter ${i + 1}`;
  });
  dialog.dataset.chapters = JSON.stringify(chapters);
  const release = mountIndex(dialog);
  const headings = nav.querySelectorAll('h3');
  assert.equal(nav.querySelectorAll('a').length, 100);
  sameNodes(nav.querySelectorAll('a'), links);
  assert.equal(headings.length, 9);
  chapters.forEach(([, title], i) => assert.equal(headings[i].children[1].textContent, title));
  links.forEach((link, i) => {
    assert.equal(link.getAttribute('href'), i < 19 ? originalHrefs[i] : `#section-${i}`);
    assert.equal(link.children.length, 2);
  });

  show();
  links[99].setAttribute('aria-current', 'location');
  doc.flush();
  const buttons = nav.parentNode.querySelectorAll('button');
  assert.deepEqual(marked(buttons, 'data-current'), ['IX']);
  release();
  assert.equal(nav.querySelectorAll('a').length, 100);
  sameNodes(nav.querySelectorAll('a'), links);
  assert.equal(nav.querySelectorAll('h3').length, 0);
});

function registerInDocument(doc, prefix) {
  const dialog = doc.createElement('dialog');
  const nav = dialog.appendChild(doc.createElement('nav'));
  const links = [];
  const chapters = [];
  for (let chapter = 0; chapter < 9; chapter++) {
    const id = `${prefix}-chapter-${chapter}`;
    chapters.push([id, `${prefix} ${chapter + 1}`]);
    const link = nav.appendChild(doc.createElement('a'));
    link.setAttribute('href', `#${id}`);
    link.appendChild(doc.createElement('small')).textContent = String(chapter + 1);
    link.appendChild(doc.createElement('span')).textContent = id;
    links.push(link);
  }
  dialog.id = 'register';
  dialog.dataset = { edition: 'long', chapters: JSON.stringify(chapters) };
  return { dialog, nav, links };
}

test('mounts in the same document remain independent and release one without affecting the other', () => {
  const first = book();
  const second = registerInDocument(first.doc, 'second');
  const releaseFirst = mountIndex(first.dialog);
  const releaseSecond = mountIndex(second.dialog);
  const firstButtons = first.nav.parentNode.querySelectorAll('button');
  const secondButtons = second.nav.parentNode.querySelectorAll('button');

  first.links[first.first[5]].setAttribute('aria-current', 'location');
  first.doc.flush();
  assert.deepEqual(marked(firstButtons, 'data-current'), ['VI']);
  assert.deepEqual(marked(secondButtons, 'data-current'), []);

  second.links[7].setAttribute('aria-current', 'location');
  first.doc.flush();
  assert.deepEqual(marked(firstButtons, 'data-current'), ['VI']);
  assert.deepEqual(marked(secondButtons, 'data-current'), ['VIII']);

  releaseFirst();
  assert.equal(second.nav.querySelectorAll('h3').length, 9);
  second.links[8].removeAttribute('aria-current');
  second.links[2].setAttribute('aria-current', 'location');
  first.doc.flush();
  assert.deepEqual(marked(secondButtons, 'data-current'), ['III']);
  releaseSecond();
});
