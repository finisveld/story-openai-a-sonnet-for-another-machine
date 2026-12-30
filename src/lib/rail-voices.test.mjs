import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountRailVoices } from './rail-voices.mjs';

const template = readFileSync(new URL('../components/RailVoices.astro', import.meta.url), 'utf8');

// No global document, window, animation clock or layout engine.
function element() {
  const properties = new Map();
  const attrs = new Map();
  const clicks = new Set();
  return {
    attrs, properties, clicks,
    style: {
      setProperty: (name, value) => properties.set(name, value),
      removeProperty: name => properties.delete(name)
    },
    setAttribute: (name, value) => attrs.set(name, value),
    removeAttribute: name => attrs.delete(name),
    addEventListener(type, listener) {
      assert.equal(type, 'click');
      clicks.add(listener);
    },
    removeEventListener(type, listener) {
      assert.equal(type, 'click');
      clicks.delete(listener);
    },
    click() { clicks.forEach(listener => listener()); }
  };
}

function desk(reduced = true, baselines) {
  const buttons = Array.from({ length: 3 }, element);
  const notes = Array.from({ length: 3 }, element);
  const sheets = Array.from({ length: 9 }, (_, i) => {
    const slider = element();
    return {
      ...element(), slider,
      dataset: { rvSheet: (baselines?.[i] ?? [63 + i, 147 - i, 203 + i]).join(' ') },
      querySelector(selector) {
        assert.equal(selector, '.rv-slider');
        return slider;
      }
    };
  });
  const flags = new Set(['moving']);
  const frames = new Map();
  let next = 0;
  const root = {
    ...element(),
    querySelectorAll: selector => ({
      '[data-rv-choice]': buttons,
      '[data-rv-note]': notes,
      '[data-rv-sheet]': sheets
    })[selector],
    ownerDocument: {
      documentElement: { classList: { contains: name => flags.has(name) } },
      defaultView: {
        innerWidth: 390, innerHeight: 844,
        matchMedia: () => ({ matches: reduced }),
        requestAnimationFrame(callback) {
          frames.set(next, callback);
          return next++;
        },
        cancelAnimationFrame: handle => frames.delete(handle)
      }
    }
  };
  function tick(now) {
    assert.equal(frames.size, 1);
    const [callback] = frames.values();
    frames.clear();
    callback(now);
  }
  function reader() {
    const i = buttons.findIndex(button => button.attrs.get('aria-pressed') === 'true');
    assert.notEqual(i, -1);
    buttons.forEach((button, j) => {
      assert.equal(button.attrs.get('aria-pressed'), String(i === j));
      assert.equal(notes[j].attrs.get('aria-hidden'), String(i !== j));
    });
    return i;
  }
  function picture() {
    return {
      reader: reader(),
      colour: root.properties.get('--rv-dye'),
      inks: buttons.map((_, i) => Number(root.properties.get(`--rv-ink-${i}`))),
      lights: sheets.map(({ slider }) => Number(slider.properties.get('--rv-light'))),
      lines: sheets.map(({ slider }) => parseFloat(slider.properties.get('--rv-y')))
    };
  }
  return {
    root, buttons, sheets, notes, flags, view: root.ownerDocument.defaultView,
    frames, tick, reader, picture, ...mountRailVoices(root)
  };
}

test('template leaves CSS and mounting to the bundle and uses only local, prefixed artwork', () => {
  assert.doesNotMatch(template, /<script\b|<style\b|import\s+[^;]*\.css|mountRailVoices|https?:\/\//i);
  assert.doesNotMatch(template, /randomUUID|Math\.random|Date\.now|\sid=(?!\{id\()/);
  assert.match(template, /instance\s*=\s*'main'/);
  const ids = new Set(Array.from(template.matchAll(/id=\{id\('([^']+)'\)/g), m => m[1]));
  assert.ok(ids.has('paper'));
  for (const [, name] of template.matchAll(/(?:ref|paint)\('([^']+)'\)/g)) {
    assert.ok(ids.has(name), `missing local definition for ${name}`);
  }
  const css = readFileSync(new URL('../rail-voices.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /@import|\b(?:animation|transition)\s*:(?!\s*none;)/);
});

test('all three registrations use the nine real folios in exactly the same order', () => {
  const baselines = Array.from(template.matchAll(/\blines:\s*(\[[\d,\s]+\])/g), m => JSON.parse(m[1]));
  assert.equal(baselines.length, 9);
  const byReader = [
    [105, 147, 63, 147, 91, 203, 119, 175, 147],
    [161, 63, 119, 91, 147, 77, 203, 231, 231],
    [63, 105, 161, 63, 63, 147, 161, 147, 91]
  ];
  const d = desk(true, baselines);
  const order = d.sheets.slice();
  d.paint(.437);
  const lights = d.picture().lights;
  for (const reader of [2, 0, 1, 0, 2]) {
    d.buttons[reader].click();
    assert.deepEqual(d.picture().lines, byReader[reader]);
    assert.deepEqual(d.picture().lights, lights);
    d.sheets.forEach((sheet, i) => {
      assert.equal(sheet, order[i]);
      assert.equal(sheet.properties.size, 0);
      assert.equal(sheet.attrs.size, 0);
      assert.deepEqual([...sheet.slider.properties.keys()].sort(), ['--rv-light', '--rv-y']);
    });
  }
  d.destroy();
});

test('three readings, including a real halfway registration, survive jumps and reversal', () => {
  const d = desk();
  const start = d.picture();
  assert.equal(start.reader, 0);
  assert.equal(start.colour, 'rgb(23,47,38)');
  assert.deepEqual(start.lines, [63, 64, 65, 66, 67, 68, 69, 70, 71]);
  const samples = [0, .08, .31, 1 / 3, .344, .5, .656, 2 / 3, .682, .98, 1];
  const poses = samples.map(t => {
    d.paint(t);
    return d.picture();
  });
  assert.deepEqual(poses[3].inks, [.5, .5, 0]);
  assert.deepEqual(poses[3].lines, Array(9).fill(105));
  assert.equal(poses[5].reader, 1);
  assert.equal(poses[5].colour, 'rgb(173,64,38)');
  assert.deepEqual(poses[7].inks, [0, .5, .5]);
  const end = poses.at(-1);
  assert.equal(end.reader, 2);
  assert.deepEqual(end.lines, [203, 204, 205, 206, 207, 208, 209, 210, 211]);
  assert.deepEqual(end.lights, start.lights);
  assert.equal(end.lights[8], 1);
  for (const t of [1, 1.1, NaN, undefined]) {
    d.paint(t);
    assert.deepEqual(d.picture(), end);
  }
  for (let i = samples.length - 1; i >= 0; i--) {
    d.paint(samples[i]);
    assert.deepEqual(d.picture(), poses[i]);
  }
  d.paint(-.1);
  assert.deepEqual(d.picture(), start);
  d.destroy();
});

test('each pass reaches every folio; light is shared only by two neighbours', () => {
  const d = desk();
  for (let act = 0; act < 3; act++) {
    const seen = new Set();
    for (let step = 0; step < 36; step++) {
      d.paint((act * 36 + step) / 108);
      const { lights } = d.picture();
      assert.ok(Math.abs(lights.reduce((a, b) => a + b) - 1) < .0002);
      assert.equal(lights.filter(n => n > 0).length, step % 4 ? 2 : 1);
      if (!(step % 4)) seen.add(lights.indexOf(1));
    }
    assert.equal(seen.size, 9);
    assert.ok(!seen.has(-1));
  }
  d.destroy();
});

test('repaints retain a tap, travel hands back in either direction, even near an end', () => {
  const d = desk();
  d.paint(.5);
  d.buttons[2].click();
  const tapped = d.picture();
  assert.equal(tapped.reader, 2);
  assert.deepEqual(tapped.inks, [0, 0, 1]);
  assert.equal(d.frames.size, 0, 'reduced motion switches immediately');
  d.paint(.5);
  assert.deepEqual(d.picture(), tapped);
  d.paint(.5 + Number.EPSILON);
  assert.equal(d.reader(), 2);
  d.paint(.5 + 1 / 18000);
  assert.deepEqual(d.picture().inks, [0, 1, 0], 'even a one-pixel seek is absolute');
  d.paint(.55);
  assert.equal(d.reader(), 1);
  d.paint(.5);
  assert.equal(d.reader(), 1, 'a released override is not replayed');
  d.buttons[0].click();
  d.paint(.44);
  assert.equal(d.reader(), 1);
  for (const [near, end, expected] of [[.997, 1, 2], [.002, 0, 0]]) {
    d.paint(near);
    d.buttons[1].click();
    d.paint(near);
    assert.equal(d.reader(), 1);
    d.paint(end);
    assert.equal(d.reader(), expected);
    d.buttons[1].click();
    d.paint(end);
    assert.equal(d.reader(), 1);
  }
  d.destroy();
});

test('retarget in flight from the visible ink, never via an unrelated reader', () => {
  const d = desk(false);
  d.buttons[2].click();
  assert.equal(d.reader(), 2);
  d.tick(100);
  d.tick(415);
  d.paint(0);
  assert.deepEqual(d.picture().inks, [.5, 0, .5]);
  const lines = d.picture().lines;
  d.buttons[1].click();
  assert.equal(d.reader(), 1);
  assert.deepEqual(d.picture().lines, lines);
  d.tick(420);
  d.tick(1050);
  assert.deepEqual(d.picture().inks, [0, 1, 0]);
  assert.equal(d.frames.size, 0);
  d.buttons[0].click();
  d.paint(.9);
  assert.equal(d.frames.size, 0, 'long jump cancels a pending slide');
  assert.equal(d.reader(), 2);
  d.destroy();
});

test('moving permits a tap animation; directing supersedes it even at unchanged progress', () => {
  const d = desk(false);
  d.flags.delete('moving');
  d.paint(.327);
  const absolute = d.picture();
  d.buttons[2].click();
  assert.equal(d.frames.size, 0);
  assert.deepEqual(d.picture().inks, [0, 0, 1]);
  d.flags.add('moving');
  d.paint(.327);
  assert.equal(d.reader(), 2);
  d.buttons[1].click();
  d.tick(0);
  d.tick(315);
  assert.deepEqual(d.picture().inks, [0, .5, .5]);
  const [late] = d.frames.values();
  d.flags.add('directing');
  d.paint(.327);
  assert.deepEqual(d.picture(), absolute);
  assert.equal(d.frames.size, 0);
  late(630);
  d.buttons[2].click();
  assert.deepEqual(d.picture(), absolute);
  d.flags.delete('directing');
  d.paint(.327);
  assert.deepEqual(d.picture(), absolute, 'old manual pose cannot reappear');
  d.destroy();
});

test('director and reverse one-pixel seeks match a clean first render without ticking a clock', () => {
  const d = desk(false);
  for (const t of [1, .991, .69, 2 / 3, .64, .37, 1 / 3, .315, .003, 0]) {
    const fresh = desk(false);
    fresh.paint(t);
    d.paint(t === 1 ? t - 1 / 18000 : t + 1 / 18000);
    d.buttons[1].click();
    d.paint(t);
    assert.deepEqual(d.picture(), fresh.picture());
    assert.equal(d.frames.size, 0);
    d.flags.add('directing');
    d.paint(1 - t);
    d.paint(t);
    d.paint(t);
    assert.deepEqual(d.picture(), fresh.picture());
    assert.equal(d.frames.size, 0);
    d.flags.delete('directing');
    fresh.destroy();
  }
  d.destroy();
});

test('portrait/landscape remeasurement keeps the tapped reader, not a stale travel offset', () => {
  const d = desk(false);
  d.paint(.12);
  d.buttons[2].click();
  d.tick(0);
  Object.assign(d.view, { innerWidth: 844, innerHeight: 390 });
  d.paint(.54);
  assert.equal(d.reader(), 2);
  d.tick(630);
  assert.deepEqual(d.picture().inks, [0, 0, 1]);
  Object.assign(d.view, { innerWidth: 390, innerHeight: 844 });
  d.paint(.09);
  const portrait = d.picture();
  assert.equal(portrait.reader, 2);
  d.paint(.09);
  assert.deepEqual(d.picture(), portrait);
  d.paint(.09 - 1 / 18000);
  assert.equal(d.reader(), 0);
  d.buttons[2].click();
  d.flags.add('directing');
  Object.assign(d.view, { innerWidth: 844, innerHeight: 390 });
  d.paint(.45);
  assert.equal(d.reader(), 1, 'recording ignores a manual selection even during rotation');
  assert.equal(d.frames.size, 0);
  d.destroy();
});

test('destroy cancels even handle zero, restores the static index and permits remount', () => {
  const d = desk(false);
  const other = desk();
  d.root.style.setProperty('--host', 'keep');
  assert.ok(d.root.attrs.has('data-rv-live'));
  d.buttons.forEach(button => assert.equal(button.disabled, false));
  d.buttons[2].click();
  assert.ok(d.frames.has(0));
  assert.equal(other.reader(), 0);
  d.destroy();
  d.destroy();
  d.paint(.9);
  d.buttons[1].click();
  assert.equal(d.frames.size, 0);
  assert.equal(d.root.attrs.has('data-rv-live'), false);
  assert.deepEqual([...d.root.properties], [['--host', 'keep']]);
  d.sheets.forEach(sheet => {
    assert.equal(sheet.properties.size, 0);
    assert.equal(sheet.slider.properties.size, 0);
  });
  d.buttons.forEach((button, i) => {
    assert.equal(button.clicks.size, 0);
    assert.equal(button.disabled, true);
    assert.equal(button.attrs.has('aria-pressed'), false);
    assert.equal(d.notes[i].attrs.has('aria-hidden'), false);
  });
  const mounted = mountRailVoices(d.root);
  mounted.paint(.5);
  assert.equal(d.reader(), 1);
  d.buttons.forEach(button => assert.equal(button.clicks.size, 1));
  assert.equal(other.reader(), 0);
  mounted.destroy();
  other.destroy();
});
