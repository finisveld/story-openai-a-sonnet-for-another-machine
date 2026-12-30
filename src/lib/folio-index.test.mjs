import test from 'node:test';
import assert from 'node:assert/strict';
import { createFolioIndex, reachableStops } from './folio-index.mjs';

const book = createFolioIndex([
  { id: 'intro', top: 10.5 },
  { id: 'shot', top: 20.5, weight: 2 },
  { id: 'coda', top: 1020.5 },
  { id: 'end', top: 1040.5, weight: 100 },
]);

test('reading weight, not sticky travel, determines progress', () => {
  assert.deepEqual(book.locate(270.5), {
    id: 'shot', previous: 'intro', next: 'coda', fraction: 0.25, progress: 0.375,
  });
  assert.equal(book.at(0.375), 270.5);
  assert.equal(book.locate(15.5).progress, 0.125);
  assert.equal(book.locate(1030.5).progress, 0.875);
});

test('exact chapter tops belong to the incoming chapter in both directions', () => {
  for (const [id, previous, next, progress] of [
    ['intro', null, 'shot', 0],
    ['shot', 'intro', 'coda', 0.25],
    ['coda', 'shot', null, 0.75],
  ]) {
    const top = book.topOf(id);
    assert.equal(book.at(progress), top);
    assert.deepEqual(book.locate(top), { id, previous, next, fraction: 0, progress });
  }
  assert.equal(book.topOf('missing'), null);
});

test('clamp both directions; the end marker completes the last page', () => {
  assert.deepEqual(book.locate(-100), book.locate(10.5));
  assert.equal(book.at(-1), 10.5);
  assert.equal(book.at(1), 1040.5);
  assert.equal(book.at(2), 1040.5);
  assert.equal(book.topOf('end'), 1040.5);
  for (const y of [1040.5, 2000]) {
    assert.deepEqual(book.locate(y), {
      id: 'coda', previous: 'shot', next: null, fraction: 1, progress: 1,
    });
  }
});

test('zero-width chapters retain their tops but add no weight or navigation steps', () => {
  const index = createFolioIndex([
    { id: 'cover', top: 0, weight: 100 },
    { id: 'first', top: 0 },
    { id: 'hidden', top: 10, weight: 50 },
    { id: 'also-hidden', top: 10 },
    { id: 'second', top: 10, weight: 2 },
    { id: 'last', top: 20 },
    { id: 'end', top: 30 },
  ]);
  assert.equal(index.topOf('cover'), 0);
  assert.equal(index.topOf('hidden'), 10);
  assert.deepEqual(index.locate(0), {
    id: 'first', previous: null, next: 'second', fraction: 0, progress: 0,
  });
  assert.deepEqual(index.locate(10), {
    id: 'second', previous: 'first', next: 'last', fraction: 0, progress: 0.25,
  });
  assert.equal(index.locate(20).previous, 'second');
  assert.equal(index.at(0.5), 15);
});

test('a single subpixel section has no neighbors and no rounded coordinates', () => {
  const index = createFolioIndex([{ id: '__proto__', top: 0.125 }, { id: 'end', top: 0.25 }]);
  assert.equal(index.topOf('__proto__'), 0.125);
  assert.equal(index.topOf('constructor'), null);
  assert.equal(index.at(0.25), 0.15625);
  assert.deepEqual(index.locate(0.15625), {
    id: '__proto__', previous: null, next: null, fraction: 0.25, progress: 0.25,
  });
});

test('round trips across fractional weights and uneven subpixel measurements', () => {
  const index = createFolioIndex([
    { id: 'a', top: 1.1, weight: 0.5 },
    { id: 'b', top: 1.13, weight: 1.75 },
    { id: 'c', top: 7.2, weight: 0.25 },
    { id: 'end', top: 131.7 },
  ]);
  assert.equal(index.locate(1.13).progress, 0.2);
  assert.equal(index.locate(7.2).progress, 0.9);
  for (const y of [1.1, 1.105, 1.129, 1.13, 2.7, 7.2, 100, 131.7]) {
    assert.ok(Math.abs(index.at(index.locate(y).progress) - y) < 1e-10);
  }
  for (let i = 0; i <= 100; i++) {
    const p = i / 100;
    assert.ok(Math.abs(index.locate(index.at(p)).progress - p) < 1e-12);
  }
});

test('a rounded weight ratio still maps exactly to its chapter top', () => {
  const index = createFolioIndex([
    { id: 'a', top: 0, weight: 29 },
    { id: 'b', top: 1, weight: 71 },
    { id: 'end', top: 2 },
  ]);
  assert.equal(index.at(0.29), 1); // 0.29 * 100 is slightly less than 29.
  assert.equal(index.locate(index.at(0.29)).id, 'b');
});

test('rebuilding after reflow restores progress without changing the old snapshot', () => {
  const stops = [{ id: 'a', top: 0 }, { id: 'b', top: 20 }, { id: 'end', top: 100 }];
  const before = createFolioIndex(stops);
  const position = before.locate(60);
  stops[1].top = 80;
  stops[2].top = 200;
  const after = createFolioIndex(stops);
  assert.equal(after.at(position.progress), 140);
  assert.deepEqual(after.locate(140), position);
  assert.equal(before.topOf('b'), 20);
  assert.deepEqual(before.locate(60), position);
});

test('long-book queries do not revisit the measurement array', () => {
  const count = 4096;
  const stops = Array.from({ length: count + 1 }, (_, i) => ({ id: `s${i}`, top: i * 0.25 }));
  const { proxy, revoke } = Proxy.revocable(stops, {});
  const index = createFolioIndex(proxy);
  revoke();
  for (let i = count - 1; i >= 0; i--) {
    const y = index.at(i / count);
    assert.equal(y, index.topOf(`s${i}`));
    assert.equal(index.locate(y).id, `s${i}`);
  }
});

test('reject missing stops, holes, unordered tops and an unreachable last chapter', () => {
  const a = { id: 'a', top: 0 };
  const b = { id: 'b', top: 50 };
  const end = { id: 'end', top: 100 };
  assert.throws(() => createFolioIndex(null), TypeError);
  assert.throws(() => createFolioIndex([]), RangeError);
  assert.throws(() => createFolioIndex([a]), RangeError);
  assert.throws(() => createFolioIndex([a, , end]), TypeError);
  assert.throws(() => createFolioIndex([a, b, ,]), TypeError);
  assert.throws(() => createFolioIndex([a, undefined]), TypeError);
  assert.throws(() => createFolioIndex([b, a, end]), RangeError);
  assert.throws(() => createFolioIndex([
    { id: 'a', top: -Number.MAX_VALUE }, { id: 'end', top: Number.MAX_VALUE },
  ]), RangeError);
  for (const top of [49, 50]) {
    assert.throws(() => createFolioIndex([a, b, { ...end, top }]), RangeError);
  }
  for (const top of [undefined, NaN, Infinity, '100']) {
    assert.throws(() => createFolioIndex([a, { ...end, top }]), TypeError);
  }
});

test('ids are required and unique even for hidden chapters and the marker', () => {
  const a = { id: 'a', top: 0 };
  const end = { id: 'end', top: 100 };
  assert.throws(() => createFolioIndex([{ top: 0 }, end]), TypeError);
  assert.throws(() => createFolioIndex([a, { id: ' ', top: 1 }]), TypeError);
  assert.throws(() => createFolioIndex([a, a, end]), RangeError);
  assert.throws(() => createFolioIndex([a, { ...end, id: 'a' }]), RangeError);
});

test('reject invalid chapter weights and non-finite query values', () => {
  const end = { id: 'end', top: 10 };
  for (const weight of [0, -1, NaN, Infinity, null, '2']) {
    assert.throws(() => createFolioIndex([{ id: 'a', top: 0, weight }, end]), RangeError);
  }
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.throws(() => book.locate(value), TypeError);
    assert.throws(() => book.at(value), TypeError);
  }
});

test('large relative weights cannot silently overflow or erase a progress interval', () => {
  const a = { id: 'a', top: 0, weight: Number.MAX_VALUE };
  const b = { id: 'b', top: 1, weight: Number.MAX_VALUE };
  const end = { id: 'end', top: 2 };
  assert.equal(createFolioIndex([a, b, end]).locate(1).progress, 0.5);
  assert.throws(() => createFolioIndex([a, { ...b, weight: 1 }, end]), RangeError);
});

test('multiple short tail chapters share the last screen by position, not weight', () => {
  const projected = reachableStops([
    { id: 'intro', top: 0, weight: 2 },
    { id: 'early', top: 825.25 },
    { id: 'pivot', top: 1200 },
    { id: 'approach', top: 1500 },
    { id: 'edge', top: 1800 },
    { id: 'hidden', top: 2100, weight: 100 },
    { id: 'a', top: 2100, weight: 2 },
    { id: 'b', top: 2250 },
    { id: 'c', top: 2362.5 },
    { id: 'end', top: 2400 },
  ], 600);
  assert.deepEqual(projected.map(stop => stop.top), [
    0, 825.25, 1200, 1350, 1500, 1650, 1650, 1725, 1781.25, 1800,
  ]);

  const index = createFolioIndex(projected);
  assert.deepEqual(index.locate(1650), {
    id: 'a', previous: 'edge', next: 'b', fraction: 0, progress: 0.6,
  });
  for (const { id, top } of projected) {
    assert.equal(index.topOf(id), top);
    assert.equal(index.at(index.locate(top).progress), top);
  }
  for (let i = 0; i <= 100; i++) {
    const p = i / 100;
    assert.ok(Math.abs(index.locate(index.at(p)).progress - p) < 1e-12);
  }
});

test('exactly half a viewport of remaining scroll is enough to keep real tops', () => {
  const tops = last => reachableStops([
    { id: 'intro', top: 0 },
    { id: 'near', top: 1280 },
    { id: 'last', top: last },
    { id: 'end', top: 3072 },
  ], 1024).map(stop => stop.top);
  assert.deepEqual(tops(1408), [0, 1280, 1408, 2048]);
  assert.deepEqual(tops(1536), [0, 1280, 1536, 2048]);
  assert.deepEqual(tops(1536.5), [0, 1152, 1280.25, 2048]);
  assert.deepEqual(tops(2048), [0, 1152, 1536, 2048]);
});

test('a tall viewport can use less than one pixel without rounding chapters together', () => {
  const projected = reachableStops([
    { id: 'intro', top: 0 },
    { id: 'middle', top: 256 },
    { id: 'last', top: 768 },
    { id: 'end', top: 1024 },
  ], 1023.5);
  assert.deepEqual(projected.map(stop => stop.top), [0, 0.125, 0.375, 0.5]);
  const index = createFolioIndex(projected);
  assert.equal(index.at(2 / 3), 0.375);
  assert.equal(index.locate(0.4375).fraction, 0.5);
  assert.equal(index.locate(0.5).progress, 1);
});

test('portrait and landscape rebuilds restore progress without mutating measurements', () => {
  const measured = Object.freeze([
    { id: 'intro', top: 0 },
    { id: 'middle', top: 1600, weight: 2 },
    { id: 'last', top: 2400 },
    { id: 'end', top: 3200 },
  ].map(Object.freeze));
  const wide = reachableStops(measured, 400);
  const tall = reachableStops(measured, 1200);
  assert.deepEqual(wide.map(stop => stop.top), [0, 1600, 2400, 2800]);
  assert.deepEqual(tall.map(stop => stop.top), [0, 1200, 1600, 2000]);
  for (const layout of [wide, tall]) {
    assert.notEqual(layout, measured);
    layout.forEach((stop, i) => {
      assert.notEqual(stop, measured[i]);
      assert.deepEqual(stop, { ...measured[i], top: stop.top });
    });
  }
  const landscape = createFolioIndex(wide);
  const portrait = createFolioIndex(tall);
  const saved = landscape.locate(2600);
  assert.equal(portrait.at(saved.progress), 1800);
  assert.deepEqual(portrait.locate(1800), saved);
  assert.deepEqual(reachableStops(measured, 400), wide);
});

test('a document no taller than the viewport has no reversible scroll range', () => {
  const stops = [{ id: 'only', top: 0 }, { id: 'end', top: 500 }];
  assert.throws(() => reachableStops(stops, 500), RangeError);
  assert.throws(() => reachableStops(stops, 5000), RangeError);
});

test('projection rejects invalid viewports and malformed document measurements', () => {
  const a = { id: 'a', top: 0 };
  const end = { id: 'end', top: 1000 };
  for (const height of [NaN, Infinity, '500', undefined, null]) {
    assert.throws(() => reachableStops([a, end], height), TypeError);
  }
  for (const height of [0, -10]) {
    assert.throws(() => reachableStops([a, end], height), RangeError);
  }
  for (const stops of [
    null, [], [a], [a, , end], [a, { ...end, top: NaN }],
    [{ ...a, top: -1 }, end], [a, { ...a, top: 10 }, end],
    [{ ...a, weight: 0 }, end], [{ id: 'b', top: 100 }, a, end],
    [a, { id: 'last', top: 1000 }, end], [a, { id: 'last', top: 1100 }, end],
  ]) {
    assert.throws(() => reachableStops(stops, 500));
  }
});

test('projection refuses to collapse distinct coordinates at floating-point limits', () => {
  assert.throws(() => reachableStops([
    { id: 'a', top: 0 },
    { id: 'b', top: Number.MIN_VALUE },
    { id: 'c', top: 1.5 },
    { id: 'end', top: 2 },
  ], 1), RangeError);
});

test('continuous inverse keeps a subpixel tail distinct while integer landing quantizes it', () => {
  const projected = reachableStops([
    { id: 'opening', top: 0, weight: 0.25 },
    { id: 'body', top: 1000 },
    { id: 'tail-a', top: 4998.5 },
    { id: 'hidden', top: 4998.75 },
    { id: 'tail-b', top: 4998.75 },
    { id: 'tail-c', top: 4999 },
    { id: 'tail-d', top: 4999.25 },
    { id: 'end', top: 5000.75 },
  ], 4000);
  const index = createFolioIndex(projected);
  const max = projected.at(-1).top;
  const tailIds = ['tail-a', 'tail-b', 'tail-c', 'tail-d'];
  const continuous = tailIds.map(id => {
    const top = index.topOf(id);
    const located = index.locate(top);
    // Exact fractional coordinates assign the expected chapter; this is not
    // a chapter-search error even though integer scroll positions cannot hold it.
    assert.equal(located.id, id);
    assert.equal(index.at(located.progress), top);
    return top;
  });

  assert.ok(max > 1000 && max < 1001);
  assert.ok(Math.max(...continuous) - Math.min(...continuous) < 1);
  assert.equal(index.topOf('hidden'), index.topOf('tail-b'));
  assert.equal(index.locate(index.topOf('hidden')).id, 'tail-b');
  assert.equal(new Set(continuous).size, tailIds.length);

  // Model a nearest-integer browser landing, clamped to the CSS max scroll.
  const integerLanding = continuous.map(top => Math.min(max, Math.round(top)));
  assert.deepEqual(integerLanding, [1000, 1000, 1000, 1000]);
  assert.equal(new Set(integerLanding).size, 1);
  assert.deepEqual(integerLanding.map(y => index.locate(y).id), [
    'body', 'body', 'body', 'body',
  ]);
  assert.equal(index.locate(max).id, 'tail-d');
});

test('fractional tail projection is rebuilt from original measurements after resize', () => {
  const measured = [
    { id: 'opening', top: 0, weight: 0.25 },
    { id: 'body', top: 1000 },
    { id: 'tail-a', top: 4998.5 },
    { id: 'hidden', top: 4998.75 },
    { id: 'tail-b', top: 4998.75 },
    { id: 'tail-c', top: 4999 },
    { id: 'tail-d', top: 4999.25 },
    { id: 'end', top: 5000.75 },
  ];
  const original = measured.map(stop => ({ ...stop }));
  const wide = reachableStops(measured, 4000);
  const narrow = reachableStops(measured, 400);
  assert.deepEqual(measured, original);
  assert.equal(wide.at(-1).top, 1000.75);
  assert.equal(narrow.at(-1).top, 4600.75);
  assert.equal(narrow.find(stop => stop.id === 'body').top, 1000);
  assert.equal(narrow.find(stop => stop.id === 'hidden').top,
    narrow.find(stop => stop.id === 'tail-b').top);

  const index = createFolioIndex(narrow);
  const tailIds = ['tail-a', 'tail-b', 'tail-c', 'tail-d'];
  const tailTops = tailIds.map(id => index.topOf(id));
  assert.ok(Math.max(...tailTops) - Math.min(...tailTops) < 1);
  for (const id of tailIds) {
    const located = index.locate(index.topOf(id));
    assert.equal(located.id, id);
    assert.equal(index.at(located.progress), index.topOf(id));
  }
  assert.equal(index.locate(index.topOf('hidden')).id, 'tail-b');
});
