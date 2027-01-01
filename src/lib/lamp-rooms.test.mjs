import test from 'node:test';
import assert from 'node:assert/strict';
import { mountLampRooms, roomPlans } from './lamp-rooms.mjs';

// Deliberately no window, geometry APIs, clocks, or animation frame scheduler.
class Element extends EventTarget {
  constructor(attributes = {}) {
    super();
    this.attrs = { ...attributes };
    this.textContent = '';
    this.childrenBySelector = new Map();
    const props = new Map();
    this.style = {
      getPropertyValue: key => props.get(key) ?? '',
      setProperty: (key, value) => props.set(key, String(value)),
      removeProperty: key => props.delete(key),
    };
  }
  getAttribute(key) { return this.attrs[key] ?? null; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  removeAttribute(key) { delete this.attrs[key]; }
  querySelectorAll(selector) { return this.childrenBySelector.get(selector) ?? []; }
  add(selector, count, make = () => new Element()) {
    const items = Array.from({ length: count }, (_, i) => make(i));
    this.childrenBySelector.set(selector, items);
    return items;
  }
}

function plate(moving = true, aliases) {
  const root = new Element();
  const classes = new Set(moving ? ['moving'] : []);
  root.ownerDocument = { documentElement: { classList: { contains: name => classes.has(name) } } };
  const windows = root.add('[data-lr-window]', 17, i => new Element({ 'aria-pressed': String(i === 0) }));
  const copies = root.add('[data-lr-copy]', 3);
  const wheels = root.add('[data-lr-wheel]', 4, i => new Element({ 'data-lr-wheel': String(i*4+1) }));
  const names = root.add('[data-lr-name]', 17, i => new Element(i ? { hidden: '' } : {}));
  const sorts = names.map((name, i) => name.add('[data-lr-sort]', i % 2 ? 10 : 3));
  const [alias] = root.add('[data-lr-alias]', aliases ? 1 : 0, () => new Element({ hidden: '' }));
  aliases?.forEach((value, i) => {
    if (value !== '') names[i].setAttribute('data-lr-also', value);
  });
  const papers = roomPlans.map(({ key, papers }) => root.add(`[data-lr-paper="${key}"]`, 16,
    i => new Element({ transform: papers[i].rest })));
  function snapshot() {
    return {
      mounted: root.getAttribute('data-lr-mounted'),
      alias: alias ? { hidden: alias.getAttribute('hidden'), text: alias.textContent } : null,
      chapter: copies.map(c => c.getAttribute('aria-hidden')),
      wheels: wheels.map(w => w.getAttribute('transform')),
      light: windows.map(w => w.style.getPropertyValue('--lr-light')),
      selected: windows.map(w => w.getAttribute('aria-pressed')),
      hidden: names.map(n => n.getAttribute('hidden')),
      type: sorts.map(row => row.map(g => g.getAttribute('transform'))),
      mail: papers.map(side => side.map(p => [p.getAttribute('opacity'), p.getAttribute('transform')])),
    };
  }
  const printed = snapshot();
  const scene = mountLampRooms(root);
  return { classes, printed, root, snapshot, ...scene,
    click: n => windows[n].dispatchEvent(new Event('click')) };
}

function checkName(frame, index) {
  assert.deepEqual(frame.selected, Array.from({ length: 17 }, (_, i) => String(i === index)));
  assert.deepEqual(frame.hidden, Array.from({ length: 17 }, (_, i) => i === index ? null : ''));
}

test('two plates: 17 disjoint button rectangles, eight mirrored near-to-far pairs, 16 distinct pins', () => {
  assert.deepEqual(roomPlans.map(plan => plan.key), ['folio', 'leaf']);
  for (const { width, height, rooms, mid, papers, boardY } of roomPlans) {
    assert.equal(rooms.length, 17);
    assert.equal(rooms[0].x + rooms[0].w / 2, mid);
    const editorY = rooms[0].y + rooms[0].h / 2;
    let radius = 0;
    rooms.forEach(({ x, y, w, h }, i) => {
      assert.ok(x >= 0 && y >= 0 && x+w <= width && y+h <= height);
      for (const b of rooms.slice(0, i)) {
        assert.ok(x+w <= b.x || b.x+b.w <= x || y+h <= b.y || b.y+b.h <= y);
      }
      if (i === 0) return;
      if (i % 2) {
        assert.equal(x+w + rooms[i+1].x, width);
        assert.equal(rooms[i+1].y, y);
        const distance = Math.hypot(x+w/2-mid, y+h/2-editorY);
        assert.ok(distance >= radius);
        radius = distance;
      }
      const p = papers[i-1];
      assert.ok(x < p.x && p.x < x+w && y < p.y && p.y < y+h);
      assert.ok(Math.abs(p.toX-mid) + 23 <= 97 && Math.abs(p.toY-boardY) + 15 <= 65);
    });
    assert.equal(new Set(papers.map(p => `${p.toX}/${p.toY}`)).size, 16);
  }
});

test('the first room holds, then every window and its type appear in order', () => {
  const { paint, snapshot, destroy } = plate();
  const initial = snapshot();
  assert.deepEqual(initial.chapter, ['false', 'true', 'true']);
  assert.deepEqual(initial.light, ['0.5', ...Array(16).fill('0')]);
  checkName(initial, 0);
  for (const t of [-1, 0, 0.02]) {
    paint(t);
    assert.deepEqual(snapshot(), initial);
  }
  paint(0.05);
  assert.ok(+snapshot().light[0] > 0.5 && +snapshot().light[0] < 1);
  paint(0.11);
  assert.deepEqual(snapshot().light, ['1', ...Array(16).fill('0')]);
  paint(0.127);
  const first = snapshot();
  assert.ok(+first.light[1] > 0 && +first.light[1] < 1);
  assert.notEqual(first.type[1][0], first.type[1][9]);
  assert.match(first.wheels[0], /^rotate\([\d.]+\)$/);
  assert.deepEqual(first.wheels.slice(1), [null, null, null]);
  for (let i = 1; i <= 16; i++) {
    paint(0.149 + 0.034 * (i-1));
    const frame = snapshot();
    checkName(frame, i);
    assert.deepEqual(frame.chapter, ['true', 'false', 'true']);
    assert.deepEqual(frame.light, [...Array(i+1).fill('1'), ...Array(16-i).fill('0')]);
    assert.ok(frame.mail.flat().every(([opacity]) => opacity === '0'));
    assert.ok(frame.type.flat().every(value => value === null));
  }
  destroy();
});

test('both sets of flying sheets seek exactly, also backwards and across large jumps', () => {
  const { snapshot, paint, printed, destroy } = plate();
  const at = t => { paint(t); return snapshot(); };
  const frames = new Map([0, 0.127, 0.42, 0.68, 0.724, 0.83, 0.96, 1].map(t => [t, at(t)]));
  for (const t of [0.83, 0.127, 1, 0, 0.724, 0.68, 0.42, 0.96]) {
    assert.deepEqual(at(t), frames.get(t));
  }
  const flying = frames.get(0.83);
  assert.deepEqual(flying.chapter, ['true', 'true', 'false']);
  for (const sheet of flying.mail) {
    assert.ok(sheet.some(([a]) => a === '0'));
    assert.ok(sheet.some(([a, pose]) => a === '1' && !pose.includes('scale')));
    assert.ok(sheet.some(([a, pose]) => +a > 0 && pose.includes('scale')));
    assert.ok(sheet.every(([, pose]) => !/NaN|Infinity/.test(pose)));
  }
  const final = frames.get(1);
  assert.deepEqual(final, frames.get(0.96));
  assert.deepEqual(final, at(2));
  assert.deepEqual(final.light, Array(17).fill('1'));
  assert.deepEqual(final.mail, printed.mail.map(row => row.map(([, pose]) => ['1', pose])));
  destroy();
});

test('a reader can inspect a dark room until actual travel resumes in either direction', () => {
  const { paint, snapshot, click, destroy } = plate();
  for (const delta of [0.001, -0.001]) {
    paint(0.2);
    const auto = snapshot();
    click(16);
    paint(0.2);
    paint(0.2 + Number.EPSILON);
    const chosen = snapshot();
    checkName(chosen, 16);
    assert.equal(chosen.light[16], '1');
    assert.deepEqual(chosen.light.slice(0, 16), auto.light.slice(0, 16));
    click(14);
    checkName(snapshot(), 14);
    paint(0.2 + delta);
    checkName(snapshot(), 3);
    assert.equal(snapshot().light[14], '0');
    paint(0.2);
    assert.deepEqual(snapshot(), auto);
  }
  destroy();
});

function aliasFixture() {
  const values = Array(17).fill('');
  values[0] = '甲 · Alpha';
  values[1] = ' 乙 · Beta ';
  values[3] = '   ';
  values[16] = '丙 · Gamma';
  return values;
}

function checkAlias(frame, text = '') {
  assert.deepEqual(frame.alias, { hidden: text ? null : '', text });
}

test('only visits reveal text, including the editor; empty rooms restore the guide', () => {
  const scene = plate(true, aliasFixture());
  const { paint, snapshot, click } = scene;
  checkAlias(snapshot());
  click(0);
  checkAlias(snapshot(), '甲 · Alpha');
  for (const t of [0.14, 0.65, 1, 0.14]) {
    paint(t);
    checkAlias(snapshot());
  }
  checkName(snapshot(), 1);
  click(1);
  paint(0.14);
  paint(0.14 + Number.EPSILON);
  checkAlias(snapshot(), '乙 · Beta');
  click(16);
  checkName(snapshot(), 16);
  checkAlias(snapshot(), '丙 · Gamma');
  for (const i of [2, 3]) {
    click(0);
    click(i);
    checkName(snapshot(), i);
    checkAlias(snapshot());
  }
  for (const t of [0.141, 0.14]) {
    click(1);
    checkAlias(snapshot(), '乙 · Beta');
    paint(t);
    checkName(snapshot(), 1);
    checkAlias(snapshot());
  }
  scene.destroy();
});

test('a live inspection supplies the selected room as the continuation point', () => {
  const a = plate(true, aliasFixture());
  a.paint(.14);
  a.click(12);
  const selected = a.snapshot();
  a.classes.add('directing');
  a.paint(.14);
  assert.deepEqual(a.snapshot(), selected);
  const start = a.selectedProgress();
  a.paint(start);
  checkName(a.snapshot(), 12);
  a.paint(start + .034);
  checkName(a.snapshot(), 13);
  a.destroy();
});

test('offline capture reconstructs the authored frame independently of an inspection', () => {
  const a = plate(true, aliasFixture());
  const original = plate();
  for (const mode of ['recording']) {
    a.paint(0.14);
    original.paint(0.14);
    a.click(16);
    checkAlias(a.snapshot(), '丙 · Gamma');
    a.classes.add(mode);
    const auto = { ...original.snapshot(), alias: a.printed.alias };
    a.paint(0.14);
    assert.deepEqual(a.snapshot(), auto);
    a.click(0);
    assert.deepEqual(a.snapshot(), auto);
    a.classes.delete(mode);
    a.paint(0.14);
    assert.deepEqual(a.snapshot(), auto);
  }
  a.destroy();
  original.destroy();
});

test('static visits stay local, release all revealed text on destroy, and remount cleanly', () => {
  const a = plate(false, aliasFixture());
  const plain = plate(false);
  a.click(1);
  plain.click(1);
  a.paint(0.8);
  checkAlias(a.snapshot(), '乙 · Beta');
  assert.equal(plain.snapshot().alias, null);
  assert.deepEqual({ ...a.snapshot(), alias: null }, plain.snapshot());
  a.destroy();
  a.click(0);
  a.paint(0);
  assert.deepEqual(a.snapshot(), a.printed);
  const mounted = mountLampRooms(a.root);
  checkAlias(a.snapshot());
  a.click(0);
  checkAlias(a.snapshot(), '甲 · Alpha');
  mounted.destroy();
  assert.deepEqual(a.snapshot(), a.printed);
  plain.destroy();
});

test('motion opt-out, independent roots, cleanup and remount', () => {
  const a = plate(false);
  const b = plate();
  a.click(7);
  a.paint(0.4);
  checkName(a.snapshot(), 7);
  checkName(b.snapshot(), 0);
  assert.deepEqual(a.snapshot().chapter, [null, null, null]);
  assert.deepEqual(a.snapshot().mail, a.printed.mail);
  a.classes.add('moving');
  a.paint(0.127);
  checkName(a.snapshot(), 1);
  a.classes.delete('moving');
  a.paint(0.127);
  assert.deepEqual(a.snapshot(), { ...a.printed, mounted: '' });
  a.classes.add('moving');
  a.paint(0.724);
  a.destroy();
  a.destroy();
  a.click(9);
  a.paint(1);
  assert.deepEqual(a.snapshot(), a.printed);
  const again = mountLampRooms(a.root);
  assert.deepEqual(a.snapshot(), b.snapshot());
  again.destroy();
  b.destroy();
});
