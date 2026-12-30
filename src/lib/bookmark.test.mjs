import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bookmark, resume, reloadPlace, createReadingMark, settleReadingPosition,
  encodePlace, decodePlace, createResumeWriter,
} from './bookmark.mjs';

const sections = Object.freeze([
  Object.freeze({ id: 'a', top: 10.25 }),
  Object.freeze({ id: 'b', top: 90.25 }),
  Object.freeze({ id: 'end', top: 150.75 }),
]);
const halfway = Object.freeze({ id: 'b', fraction: 0.5 });

function memoryStorage() {
  return {
    items: new Map(),
    getItem(key) { return this.items.get(key) ?? null; },
    setItem(key, value) { this.items.set(key, value); },
    removeItem(key) { this.items.delete(key); },
  };
}

test("Scrolling back to a chapter start selects it, and positions before the first chapter have no bookmark", () => {
  assert.deepEqual(bookmark(sections, 120.5), halfway);
  assert.deepEqual(bookmark(sections, 90.25), { id: 'b', fraction: 0 });
  assert.deepEqual(bookmark(sections, 90.125), { id: 'a', fraction: 79.875 / 80 });
  assert.deepEqual(bookmark(sections, 10.25), { id: 'a', fraction: 0 });
  assert.equal(bookmark(sections, 10), null);
  assert.equal(resume(sections, { id: 'a', fraction: 1 }), 90.25);
});

test("A single chapter uses the end sentinel and clamps overshoot to its final boundary", () => {
  const single = sections.slice(1);
  assert.deepEqual(bookmark(single, 120.5), halfway);
  for (const y of [150.75, 999]) {
    const saved = bookmark(single, y);
    assert.deepEqual(saved, { id: 'b', fraction: 1 });
    assert.equal(resume(single, saved), 150.75);
  }
  assert.equal(resume(single, { id: 'end', fraction: 0 }), null);
});

test("Subpixel heights, zero coordinates and fractional ratios retain precision", () => {
  const tiny = [{ id: '__proto__', top: 0 }, { id: 'end', top: 0.25 }];
  assert.equal(resume(tiny, bookmark(tiny, 0)), 0);
  assert.deepEqual(bookmark(tiny, 0.0625), { id: '__proto__', fraction: 0.25 });
  assert.equal(resume(tiny, bookmark(tiny, 0.0625)), 0.0625);
  const y = 97.123456;
  assert.ok(Math.abs(resume(sections, bookmark(sections, y)) - y) < 1e-10);
});

test("After reflow or chapter changes, restore by chapter ID at its new position", () => {
  const saved = bookmark(sections, 120.5);
  const changed = [
    { id: 'intro', top: 0 }, { id: 'b', top: 37.25 },
    { id: 'new', top: 237.75 }, { id: 'end', top: 900 },
  ];
  assert.equal(resume(changed, saved), 137.5);
  assert.equal(resume(changed, bookmark(sections, 150.75)), 237.75);
  assert.equal(resume(changed, bookmark(sections, 30)), null);
});

test("Reject incomplete or unordered chapter tables, duplicate IDs and invalid coordinates", () => {
  const [a, b, end] = sections;
  for (const invalid of [
    null, {}, 'abc', [], [a], [a, , end], [null, b, end], [Object.create(a), b, end],
    [b, a, end], [a, b, { ...end, top: b.top }], [{ ...a, id: 'b' }, b, end],
    [a, b, { ...end, id: 'a' }], [a, b, { top: 150 }], [{ ...a, id: '  ' }, b, end],
    ...[NaN, Infinity, -Infinity, '10', null, 1n].map(top => [{ ...a, top }, b, end]),
  ]) {
    assert.equal(bookmark(invalid, 120.5), null);
    assert.equal(resume(invalid, halfway), null);
  }
  for (const y of [undefined, null, NaN, Infinity, -Infinity, '90', true, 90n, Symbol()]) {
    assert.equal(bookmark(sections, y), null);
  }
});

test("Persist only version, ID and ratio across sessions, allow backward progress and clear only the requested key", () => {
  const storage = memoryStorage();
  storage.setItem('other', 'keep');
  const first = createReadingMark(storage, 'page');
  assert.equal(first.read(), null);
  const input = { ...halfway, y: 120.5, toJSON() { throw new Error('not bookmark data'); } };
  input.circular = input;
  assert.equal(first.save(input), true);
  assert.deepEqual(JSON.parse(storage.getItem('page')), { v: 1, id: 'b', fraction: 0.5 });
  const second = createReadingMark(storage, 'page');
  assert.deepEqual(second.read(), halfway);
  assert.equal(second.save(bookmark(sections, 10.25)), true);
  assert.deepEqual(first.read(), { id: 'a', fraction: 0 });
  assert.equal(first.clear(), true);
  assert.equal(second.read(), null);
  assert.equal(second.clear(), true);
  assert.equal(storage.getItem('other'), 'keep');
});

test("Invalid bookmarks leave position and storage unchanged without invoking getters or coercion", () => {
  const reader = createReadingMark(memoryStorage(), 'page');
  assert.equal(reader.save(halfway), true);
  let calls = 0;
  const accessor = { get id() { calls++; return 'b'; }, fraction: 0 };
  const coercible = { valueOf() { calls++; return 0.5; } };
  const proxy = Proxy.revocable({}, {});
  proxy.revoke();
  for (const saved of [
    null, undefined, 'b', {}, { id: 'b' }, Object.assign([], halfway), Object.create(halfway),
    accessor, proxy.proxy, ...['', ' ', 1, null].map(id => ({ id, fraction: 0 })),
    ...[-0.1, 1.1, NaN, Infinity, '0.5', null, false, 0n, Symbol(), coercible]
      .map(fraction => ({ id: 'b', fraction })),
  ]) {
    assert.equal(resume(sections, saved), null);
    assert.equal(reader.save(saved), false);
  }
  assert.equal(calls, 0);
  assert.deepEqual(reader.read(), halfway);
});

test("Invalid JSON, unexpected results and unknown versions read as null without changing storage", () => {
  const storage = memoryStorage();
  const reader = createReadingMark(storage, 'page');
  const valid = JSON.stringify({ v: 1, ...halfway });
  for (const raw of [
    '', '{', 'null', '42', '[]', '"text"', { toString: () => valid }, 42, true,
    JSON.stringify(halfway), JSON.stringify({ v: 2, ...halfway }),
    JSON.stringify({ v: '1', ...halfway }), '{"v":1,"id":"b","fraction":1e400}',
    '{"v":1,"id":"b","fraction":2}', '{"v":1,"id":"b","fraction":"0"}',
    '{"v":1,"id":"","fraction":0}', '{"v":1,"id":"b"}',
  ]) {
    storage.setItem('page', raw);
    assert.equal(reader.read(), null);
    assert.equal(storage.getItem('page'), raw);
  }
  storage.setItem('page', JSON.stringify({ v: 1, ...halfway, extra: 'drop' }));
  assert.deepEqual(reader.read(), halfway);
});

test("Construction and invalid keys skip storage access, and unavailable methods fail safely", () => {
  let accesses = 0;
  const denied = new Proxy({}, { get() { accesses++; throw new Error('disabled'); } });
  const reader = createReadingMark(denied, 'page');
  for (const key of [undefined, null, '', '  ', 0, Symbol()]) {
    const invalid = createReadingMark(denied, key);
    assert.equal(invalid.read(), null);
    assert.equal(invalid.save(halfway), false);
    assert.equal(invalid.clear(), false);
  }
  assert.equal(accesses, 0);
  for (const unavailable of [reader, createReadingMark(null, 'page'), createReadingMark({}, 'page')]) {
    assert.equal(unavailable.read(), null);
    assert.equal(unavailable.save(halfway), false);
    assert.equal(unavailable.clear(), false);
  }
  assert.equal(accesses, 3);
});

test("Quota failures preserve the old value and read or clear errors stay contained", () => {
  const storage = memoryStorage();
  const reader = createReadingMark(storage, 'page');
  assert.equal(reader.save(halfway), true);
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.equal(reader.save({ id: 'a', fraction: 1 }), false);
  assert.deepEqual(reader.read(), halfway);
  storage.removeItem = () => { throw new Error('SecurityError'); };
  assert.equal(reader.clear(), false);
  assert.deepEqual(reader.read(), halfway);
  storage.getItem = () => { throw new Error('SecurityError'); };
  assert.equal(reader.read(), null);
});

test("Visual progress selects the trailing endpoint at 0.5 in either direction regardless of scroll distance", () => {
  const settle = (y, progress) => settleReadingPosition(y, [{ start: 0, end: 100, progress }]);
  assert.equal(settle(18, 1), 100);
  assert.equal(settle(82, 0), 0);
  assert.equal(settle(99, 0.5 - Number.EPSILON), 0);
  assert.equal(settle(1, 0.5), 100);
  assert.equal(settle(99, 0.5), 100);
});

test("Adjacent intervals share a still without chained jumps despite reordering or subpixel gaps", () => {
  const gates = Object.freeze([
    Object.freeze({ start: 10.5, end: 10.75, progress: 1 }),
    Object.freeze({ start: 11, end: 12, progress: 0 }),
    Object.freeze({ start: 10.25, end: 10.5, progress: 1 }),
  ]);
  assert.equal(settleReadingPosition(10.375, gates), 10.5);
  assert.equal(settleReadingPosition(10.625, gates), 10.75);
  assert.equal(settleReadingPosition(11.999, gates), 11);
  for (const y of [-0, 10.24999999, 10.25, 10.5, 10.75, 10.87654321, 11, 12, 12.00000001]) {
    assert.equal(settleReadingPosition(y, gates), y);
  }
});

test("Invalid geometry or overlapping transitions preserve the original position", () => {
  const gate = { start: 10, end: 30, progress: 1 };
  for (const other of [
    { start: 40, end: 40 }, { start: 40, end: 35 }, { start: '0', end: 5 },
    { start: NaN, end: 5 }, { start: 40, end: Infinity },
    { start: -Number.MAX_VALUE, end: Number.MAX_VALUE },
    { start: 5, end: 15 }, { start: 25, end: 35 }, { start: 15, end: 25 }, gate,
  ]) {
    const neighbor = { progress: 0, ...other };
    assert.equal(settleReadingPosition(20, [gate, neighbor]), 20);
    assert.equal(settleReadingPosition(20, [neighbor, gate]), 20);
  }
});

test("Invalid coordinates return null and malformed transitions trigger no getters, coercion or endpoint guesses", () => {
  const gate = { start: 0, end: 100, progress: 1 };
  for (const y of [undefined, null, '18', NaN, Infinity, -Infinity, 18n, Symbol()]) {
    assert.equal(settleReadingPosition(y, [gate]), null);
  }
  let calls = 0;
  const accessor = { ...gate, get progress() { calls++; return 1; } };
  const coercible = { valueOf() { calls++; return 1; } };
  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  const denied = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('denied'); } });
  for (const gates of [
    undefined, null, 1, gate, [], [null], [gate, ,], [Object.create(gate)],
    [accessor], [denied], revoked.proxy, [{ start: 0, end: 100 }],
  ]) {
    assert.equal(settleReadingPosition(18, gates), 18);
  }
  for (const progress of [-0.01, 1.01, NaN, Infinity, null, '1', true, 1n, Symbol(), coercible]) {
    assert.equal(settleReadingPosition(18, [{ ...gate, progress }]), 18);
  }
  // Only the active gate needs a visual progress sample.
  assert.equal(settleReadingPosition(18, [gate, { start: 100, end: 120, progress: NaN }]), 100);
  assert.equal(calls, 0);
});

test("Chained transitions survive reflow, jumps and reverse travel to body and end positions", () => {
  const wide = { intro: 0, road: 100.25, lake: 300.25, hill: 600.25, exit: 1000.25, end: 1200.25 };
  const tall = { intro: 0, inset: 180, road: 360.5, lake: 610.5, hill: 960.5, exit: 1160.5, end: 1560.5 };
  const table = layout => Object.entries(layout).map(([id, top]) => ({ id, top }));
  const reader = createReadingMark(memoryStorage(), 'film');

  function check(from, to, y, [first, second, last], expected, target) {
    const gates = [
      { start: from.road, end: from.lake, progress: first },
      { start: from.lake, end: from.hill, progress: second },
      { start: from.exit, end: from.end, progress: last },
    ];
    const saved = bookmark(table(from), settleReadingPosition(y, gates));
    assert.equal(reader.save(saved), true);
    assert.deepEqual(reader.read(), expected);
    assert.equal(resume(table(to), reader.read()), target);
  }

  // Autoplay has finished at 18% scroll. Jump to the final transition, then reverse.
  check(wide, tall, 136.25, [1, 0, 0], { id: 'lake', fraction: 0 }, tall.lake);
  check(wide, tall, 1036.25, [1, 1, 0.5], { id: 'exit', fraction: 1 }, tall.end);
  check(tall, wide, 1500.5, [1, 1, 0], { id: 'exit', fraction: 0 }, wide.exit);
  check(tall, wide, 897.5, [1, 0.49, 0], { id: 'lake', fraction: 0 }, wide.lake);
  check(tall, wide, 565.5, [0, 0, 0], { id: 'road', fraction: 0 }, wide.road);
  check(wide, tall, wide.lake, [0, 1, 0], { id: 'lake', fraction: 0 }, tall.lake);
  check(wide, tall, 310.25, [1, 0.5, 0], { id: 'hill', fraction: 0 }, tall.hill);
  check(wide, tall, 700.25, [1, 1, 0], { id: 'hill', fraction: 0.25 }, 1010.5);
});

test("Legacy bookmarks generate links and explicit chapter anchors override saved progress without rewriting it", () => {
  const storage = memoryStorage();
  const raw = '{"v":1,"id":"b","fraction":0.123456}';
  storage.setItem('story', raw);
  const reader = createReadingMark(storage, 'story');
  const ids = Object.freeze(['a', 'b']);
  const link = encodePlace(reader.read());
  assert.equal(link, '#b~1235');
  assert.deepEqual(decodePlace(link, ids), { id: 'b', fraction: 0.1235 });
  for (const anchor of ['b', '#b']) {
    const mark = decodePlace(anchor, ids);
    assert.deepEqual(mark, { id: 'b', fraction: 0 });
    assert.equal(resume(sections, mark), 90.25);
  }
  assert.equal(decodePlace('#b~1235', ['a']), null);
  assert.equal(storage.getItem('story'), raw);
  assert.equal(reader.save({ id: '原章', fraction: 0.5 }), true);
  assert.deepEqual(reader.read(), { id: '原章', fraction: 0.5 });
  assert.equal(encodePlace(reader.read()), null);
});

test("Language and font changes preserve the anchor in both directions as chapter heights change", () => {
  const source = [{ id: 'scene-2', top: 50.25 }, { id: 'end', top: 250.25 }];
  const translated = [
    { id: 'intro', top: 0 }, { id: 'scene-2', top: 160.5 },
    { id: 'notes', top: 720.5 }, { id: 'end', top: 840.5 },
  ];
  const link = encodePlace(bookmark(source, 125.25));
  assert.equal(link, '#scene-2~3750');
  const mark = decodePlace(link, ['intro', 'scene-2', 'notes']);
  const y = resume(translated, mark);
  assert.equal(y, 370.5);
  const back = encodePlace(bookmark(translated, y));
  assert.equal(resume(source, decodePlace(back, ['scene-2'])), 125.25);
});

test("Ratios round to 0.0001, zero keeps the native anchor and chapter and document ends round-trip", () => {
  const ids = ['a', 'b'];
  for (const fraction of [0, -0, 0.000049]) {
    assert.equal(encodePlace({ id: 'a', fraction }), '#a');
  }
  assert.equal(encodePlace({ id: 'a', fraction: 0.00005 }), '#a~1');
  assert.deepEqual(decodePlace('a~1', ids), { id: 'a', fraction: 0.0001 });
  assert.equal(encodePlace({ id: 'a', fraction: 0.99999 }), '#a~10000');
  const chapterEnd = encodePlace({ id: 'a', fraction: 1 });
  assert.equal(chapterEnd, '#a~10000');
  assert.equal(resume(sections, decodePlace(chapterEnd, ids)), 90.25);
  assert.equal(encodePlace(bookmark(sections, 90.25)), '#b');
  const last = encodePlace(bookmark(sections, 150.75));
  assert.equal(last, '#b~10000');
  assert.equal(resume(sections, decodePlace(last, ids)), 150.75);
  assert.equal(decodePlace('#end', ids), null);
});

test("Allowlisted anchors must still meet length limits and use hyphenated lowercase ASCII groups", () => {
  const longest = 'a'.repeat(64);
  const mark = Object.freeze({ id: longest, fraction: 1 });
  assert.equal(encodePlace(mark), `#${longest}~10000`);
  assert.deepEqual(decodePlace(`#${longest}~10000`, [longest]), mark);
  for (const id of [
    '', 'A', 'a_b', '-a', 'a-', 'a--b', 'a.b', 'a/b', 'a b', 'a\n', 'ａ', '甲',
    '%61', 'a#b', 'a~b', 'a\0', 'a'.repeat(65), 'a'.repeat(10_000),
  ]) {
    assert.equal(encodePlace({ id, fraction: 0.5 }), null);
    assert.equal(decodePlace(`#${id}`, [id]), null);
  }
});

test("Extra delimiters, noncanonical integers and out-of-range progress never fall back to chapter start", () => {
  for (const fragment of [
    '', '#', '##a', '/story#a', '#~1', 'a#', '#a~', 'a~~1', 'a~1~', '#a~1~2',
    '#a~0', '#a~00', '#a~01', 'a~00001', 'a~-1', 'a~+1', 'a~1.0', 'a~1e2',
    'a~0x10', 'a~ 1', 'a~1\n', 'a~１', 'a~NaN', 'a~10001', 'a~99999', 'a~100000',
    `#a~${'1'.repeat(10_000)}`,
  ]) {
    assert.equal(decodePlace(fragment, ['a']), null);
  }
});

test("Invalid bookmarks, fragments and mixed arrays return null without getters or coercion", () => {
  let calls = 0;
  const unexpected = { toString() { calls++; return 'a'; } };
  const accessor = { get id() { calls++; return 'a'; }, fraction: 0 };
  const ids = Object.defineProperty([], 0, { get() { calls++; return 'a'; } });
  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  for (const value of [null, undefined, false, 0, 1n, Symbol(), unexpected, revoked.proxy]) {
    assert.equal(encodePlace(value), null);
    assert.equal(decodePlace(value, ['a']), null);
    assert.equal(decodePlace('#a', value), null);
  }
  for (const saved of [
    accessor, { id: 'a' }, Object.create(halfway), { id: unexpected, fraction: 0 },
    ...[-0.01, 1.01, NaN, Infinity, '0', false, null, 1n].map(fraction => ({ id: 'a', fraction })),
  ]) {
    assert.equal(encodePlace(saved), null);
  }
  for (const allowed of ['a', [], new Set(['a']), ['ab'], ['a', 1], [, 'a'], [unexpected], ids]) {
    assert.equal(decodePlace('#a', allowed), null);
  }
  assert.equal(calls, 0);
});

test("Refresh with an empty fragment restores zero, subpixel and end positions using the new layout", () => {
  const layout = [{ id: 'a', top: 0 }, { id: 'b', top: 40.5 }, { id: 'end', top: 140.75 }];
  const saved = bookmark(sections, 120.5);
  for (const hash of ['', '#']) {
    const input = Object.freeze({ navigationType: 'reload', hash, sections: layout, saved });
    assert.equal(reloadPlace(input), 90.625);
    assert.equal(reloadPlace({ ...input, saved: { id: 'a', fraction: 0 } }), 0);
    assert.equal(reloadPlace({ ...input, saved: { id: 'b', fraction: 1 } }), 140.75);
  }
});

test("Navigation, history traversal or a nonempty fragment bypasses refresh state without parsing it", () => {
  let reads = 0;
  const saved = new Proxy(halfway, {
    getOwnPropertyDescriptor(target, key) {
      reads++;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  for (const navigationType of ['navigate', 'back_forward', 'prerender', 'RELOAD', 'reload ', '', 1, null, undefined]) {
    assert.equal(reloadPlace({ navigationType, hash: '', sections, saved }), null);
  }
  for (const hash of [
    '#a', '#a~25', '#missing', '#a~~1', '#:~:text=lake', '##', '#%20', '# ', 'a', ' ',
    undefined, null, false, 0, Symbol(), { toString: () => '' },
  ]) {
    assert.equal(reloadPlace({ navigationType: 'reload', hash, sections, saved }), null);
  }
  assert.equal(reads, 0);
});

test("Unreadable refresh options, missing chapters, corrupt state or invalid geometry prevent restoration", () => {
  const input = { navigationType: 'reload', hash: '', sections, saved: halfway };
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  let calls = 0;
  for (const invalid of [
    undefined, null, {}, Object.create(input), revoked.proxy,
    { ...input, get hash() { calls++; return ''; } },
    { ...input, sections: [] }, { ...input, sections: [sections[1], sections[0]] },
    { ...input, saved: null }, { ...input, saved: { id: 'gone', fraction: 0 } },
    { ...input, saved: { id: 'end', fraction: 0 } }, { ...input, saved: { id: 'b', fraction: 2 } },
  ]) {
    assert.equal(reloadPlace(invalid), null);
  }
  assert.equal(calls, 0);
});

// One fixed-delay writer per clock. Keep cancelled callbacks for race tests.
function manualClock() {
  let now = 0;
  const jobs = [];
  return {
    jobs,
    schedule(run, delay) {
      const handle = jobs.length; // The first handle is zero.
      jobs.push({ run, due: now + delay, active: true });
      return handle;
    },
    cancel(handle) { jobs[handle].active = false; },
    advance(ms) {
      const end = now + ms;
      for (const job of jobs) {
        if (!job.active || job.due > end) continue;
        now = job.due;
        job.active = false;
        job.run();
      }
      now = end;
    },
  };
}

test("Refresh state is isolated by language and edition and leaves explicit bookmarks untouched", () => {
  const session = memoryStorage();
  const explicit = createReadingMark(memoryStorage(), 'bookmark:moon-bay');
  assert.equal(explicit.save(halfway), true);
  const slot = (lang, edition) => createReadingMark(session, `reload:moon-bay:${lang}:${edition}`);
  const restore = (lang, edition, hash = '') => reloadPlace({
    navigationType: 'reload', hash, sections, saved: slot(lang, edition).read(),
  });
  const variants = [['zh', 'short', 10.25], ['en', 'short', 90.25], ['zh', 'long', 150.75]];
  for (const [lang, edition, y] of variants) {
    assert.equal(restore(lang, edition), null);
    const clock = manualClock();
    const writer = createResumeWriter({ ...clock, write: slot(lang, edition).save });
    writer.offer(bookmark(sections, y));
    clock.advance(650);
    writer.dispose();
  }
  assert.equal(restore('zh', 'long', '#a~2500'), null);
  for (const [lang, edition, y] of variants) assert.equal(restore(lang, edition), y);
  assert.equal(restore('en', 'long'), null);
  assert.deepEqual(explicit.read(), halfway);
});

test("pagehide saves the latest sample and the same writer survives BFCache restoration", () => {
  const slot = createReadingMark(memoryStorage(), 'reload:moon-bay:en:long');
  const clock = manualClock();
  const writer = createResumeWriter({ ...clock, write: slot.save });
  writer.offer(halfway);
  clock.advance(50);
  writer.offer(bookmark(sections, 90.25));
  assert.equal(writer.flush(), true);
  assert.deepEqual(slot.read(), { id: 'b', fraction: 0 });

  // Persisted pageshow keeps the browser's position, not a new reloadPlace result.
  writer.offer(bookmark(sections, 10.25));
  clock.advance(650);
  assert.deepEqual(slot.read(), { id: 'a', fraction: 0 });
  writer.dispose();
});

test("Continuous scrolling writes only the latest sample every 650 ms and idle periods never poll", () => {
  const clock = manualClock();
  const writes = [];
  const writer = createResumeWriter({ ...clock, write(mark) { writes.push(mark); } });
  assert.equal(clock.jobs.length, 0);
  for (let batch = 0; batch < 3; batch++) {
    for (let i = 0; i < 65; i++) {
      if (i) clock.advance(10);
      writer.offer({ id: 'a', fraction: (batch * 65 + i) / 200 });
    }
    clock.advance(9);
    assert.equal(clock.jobs.length, batch + 1);
    assert.equal(writes.length, batch);
    clock.advance(1);
    assert.equal(writes.length, batch + 1);
    assert.deepEqual(writes[batch], { id: 'a', fraction: (batch * 65 + 64) / 200 });
  }
  clock.advance(5000);
  assert.equal(clock.jobs.length, 3);
  assert.equal(writes.length, 3);
});

test("pagehide flushes immediately and stale callbacks cannot write the next batch early", () => {
  const clock = manualClock();
  const writes = [];
  const { offer, flush } = createResumeWriter({ ...clock, delay: 20, write: mark => writes.push(mark) });
  assert.equal(flush(), false);
  offer(bookmark(sections, 10.25));
  clock.advance(5);
  offer(bookmark(sections, 120.5));
  assert.equal(flush(), true);
  assert.equal(clock.jobs[0].active, false);
  assert.equal(flush(), false);
  assert.deepEqual(writes, [halfway]);

  const end = bookmark(sections, 150.75);
  offer(end);
  clock.jobs[0].run();
  clock.advance(19);
  assert.deepEqual(writes, [halfway]);
  clock.advance(1);
  assert.deepEqual(writes, [halfway, end]);
  offer(halfway);
  clock.jobs[1].run();
  assert.equal(writes.length, 2);
  assert.equal(flush(), true);
  assert.deepEqual(writes, [halfway, end, halfway]);
});

test("Repeat visits to the last saved ID and raw ratio suppress intermediate writes", () => {
  const clock = manualClock();
  const writes = [];
  const writer = createResumeWriter({ ...clock, delay: 5, write: mark => writes.push(mark) });
  writer.offer(halfway);
  clock.advance(5);
  writer.offer({ ...halfway });
  assert.equal(clock.jobs.length, 1);
  const earlier = { id: 'a', fraction: halfway.fraction };
  writer.offer(earlier);
  writer.offer({ ...halfway });
  clock.advance(5);
  assert.deepEqual(writes, [halfway]);
  writer.offer(earlier);
  clock.advance(5);
  const tinyMove = { ...earlier, fraction: 0.500001 };
  writer.offer(tinyMove);
  clock.advance(5);
  assert.deepEqual(writes, [halfway, earlier, tinyMove]);
});

test("Pending values capture only the two valid bookmark fields and survive mutations or invalid input", () => {
  const clock = manualClock();
  const writes = [];
  const writer = createResumeWriter({ ...clock, write: mark => writes.push(mark) });
  const sample = { ...halfway, y: 120.5 };
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  writer.offer(null);
  assert.equal(clock.jobs.length, 0);
  writer.offer(sample);
  sample.id = 'changed';
  sample.fraction = 0;
  for (const bad of [
    undefined, revoked.proxy, Object.create(halfway), { id: '  ', fraction: 1 },
    { id: 'a', fraction: '0' }, { id: 'a', fraction: NaN }, { id: 'a', fraction: 1.1 },
  ]) writer.offer(bad);
  clock.advance(650);
  assert.deepEqual(writes, [halfway]);
});

test("Failed writes allow a same-value retry or flush without looping or recording success", () => {
  const clock = manualClock();
  const storage = memoryStorage();
  const reader = createReadingMark(storage, 'page');
  const setItem = storage.setItem;
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  const attempts = [];
  const writer = createResumeWriter({
    ...clock, delay: 10,
    write(mark) {
      attempts.push({ ...mark });
      if (attempts.length === 2) {
        mark.fraction = 0;
        throw new Error('disabled');
      }
      return reader.save(mark);
    },
  });
  writer.offer(halfway);
  clock.advance(100);
  assert.equal(reader.read(), null);
  assert.equal(clock.jobs.length, 1);
  assert.deepEqual(attempts, [halfway]);
  writer.offer({ ...halfway });
  clock.advance(10);
  assert.deepEqual(attempts, [halfway, halfway]);
  storage.setItem = setItem;
  assert.equal(writer.flush(), true);
  assert.deepEqual(reader.read(), halfway);
  writer.offer(halfway);
  assert.equal(writer.flush(), false);
  assert.deepEqual(attempts, [halfway, halfway, halfway]);
});

test("After a failed flush only the latest value can retry, and destroy permanently cancels work", () => {
  const clock = manualClock();
  const attempts = [];
  const writer = createResumeWriter({
    ...clock,
    write(mark) {
      attempts.push(mark);
      return attempts.length > 1;
    },
  });
  writer.offer(halfway);
  assert.equal(writer.flush(), false);
  const next = { id: 'b', fraction: 0 };
  writer.offer(next);
  assert.equal(writer.flush(), true);
  writer.offer(halfway);
  writer.dispose();
  writer.dispose();
  assert.equal(clock.jobs[2].active, false);
  clock.jobs[2].run();
  writer.offer(halfway);
  assert.equal(writer.flush(), false);
  clock.advance(650);
  assert.equal(clock.jobs.length, 3);
  assert.deepEqual(attempts, [halfway, next]);
});

test("Scheduling errors, cancellation errors and reused handles cannot revive stale callbacks", () => {
  const callbacks = [];
  const writes = [];
  const writer = createResumeWriter({
    write: mark => writes.push(mark),
    schedule(run) {
      callbacks.push(run);
      if (callbacks.length === 1) throw new Error('timer unavailable');
      return 0;
    },
    cancel() { throw new Error('already queued'); },
  });
  writer.offer(halfway);
  assert.equal(writer.flush(), true);
  const other = { id: 'a', fraction: 1 };
  writer.offer(other);
  assert.equal(writer.flush(), true);
  writer.offer(halfway);
  callbacks[0]();
  callbacks[1]();
  assert.deepEqual(writes, [halfway, other]);
  callbacks[2]();
  assert.deepEqual(writes, [halfway, other, halfway]);
});

test("A position offered during a write survives that write and waits for the next window", () => {
  const clock = manualClock();
  const writes = [];
  const other = { id: 'b', fraction: 1 };
  const writer = createResumeWriter({
    ...clock, delay: 10,
    write(mark) {
      writes.push(mark);
      if (writes.length === 2) writer.offer(halfway);
    },
  });
  writer.offer(halfway);
  clock.advance(10);
  writer.offer(other);
  clock.advance(10);
  assert.deepEqual(writes, [halfway, other]);
  clock.advance(10);
  assert.deepEqual(writes, [halfway, other, halfway]);
});
