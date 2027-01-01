import test from 'node:test';
import assert from 'node:assert/strict';
import { screeningIndex } from './screening-index.mjs';

function pair(id = 'opening') {
  return {
    zh: {
      title: `序曲 · ${id}`, stem: `film-${id}`, frames: 300, ready: true, review: true,
      reader: `sonnet-reader.html#${id}`,
    },
    en: {
      title: `Overture · ${id}`, stem: `film-${id}-en`, frames: 301, ready: true, review: true,
      reader: `sonnet-reader-en.html#${id}`,
    },
  };
}

test('prepared readers resolve from the local film desk without changing film paths', () => {
  const html = screeningIndex([pair()],{prepared:true});
  assert.ok(html.includes('href="../.web-film/editions/sonnet-reader-en.html#opening"'));
  assert.ok(html.includes('href="film-opening.mp4"'));
});

function links(html) {
  return Array.from(html.matchAll(/href="([^"]+)"/g), match => match[1]);
}

test('both availability flags are independent; all four readers remain local and usable', () => {
  const full = pair('full');
  full.en.review = false;
  const short = pair('short');
  short.zh.reader = 'sonnet-short.html#report-title';
  short.en.reader = 'sonnet-short-en.html#reply';
  short.zh.ready = false;
  short.en.ready = false;
  short.en.review = false;

  const html = screeningIndex([full, short]);
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<meta charset="utf-8">/i);
  assert.doesNotMatch(html, /<(?:script|base|link|video|iframe|img|audio|source|embed|object)\b|@import|url\(/i);
  const sections = Array.from(html.matchAll(/<section\b.*?<\/section>/gs), m => m[0]);
  assert.equal(sections.length, 4);
  assert.deepEqual(links(sections[0]), ['film-full.mp4', 'film-full.review.html', 'sonnet-reader.html#full']);
  assert.deepEqual(links(sections[1]), ['film-full-en.mp4', 'sonnet-reader-en.html#full']);
  assert.deepEqual(links(sections[2]), ['film-short.review.html', 'sonnet-short.html#report-title']);
  assert.deepEqual(links(sections[3]), ['sonnet-short-en.html#reply']);
  assert.match(sections[0], /电影 MP4.*审片单.*网页读本/s);
  assert.match(sections[1], /Film MP4.*No review sheet.*Web reader/s);
  assert.match(sections[2], /电影未就绪.*审片单.*网页读本/s);
  assert.match(sections[3], /Film not ready.*No review sheet.*Web reader/s);
  for (const href of links(html)) {
    assert.equal(new URL(href, 'file:///cut/.renders/index.html').href, `file:///cut/.renders/${href}`);
  }
});

test('preserves pair and language order without mutating production metadata', () => {
  const rows = Object.freeze(['z', 'b', 'a'].map(id => {
    const { zh, en } = pair(id);
    return Object.freeze({ zh: Object.freeze(zh), en: Object.freeze(en) });
  }));
  const html = screeningIndex(rows);
  assert.equal(screeningIndex(rows), html);
  assert.deepEqual(Array.from(html.matchAll(/<h2\b[^>]*>(.*?)<\/h2>/gs), m => m[1]), [
    '序曲 · z', 'Overture · z', '序曲 · b', 'Overture · b', '序曲 · a', 'Overture · a',
  ]);
  assert.match(screeningIndex([]), /暂无条目/);
  assert.deepEqual(links(screeningIndex([])), []);
});

test('durations use each film’s 30 fps frame count, including carries and long runtimes', () => {
  const frames = [1, 29, 30, 1799, 1800, 107999, 108000, (60_000 * 3600 + 123) * 30 + 4];
  const rows = Array.from({ length: frames.length / 2 }, (_, i) => {
    const row = pair(`part-${i}`);
    row.zh.frames = frames[2 * i];
    row.en.frames = frames[2 * i + 1];
    return row;
  });
  const html = screeningIndex(rows);
  assert.match(html, /30 fps/);
  assert.deepEqual(Array.from(html.matchAll(/class="tc">([\d:]+)</g), m => m[1]), [
    '00:00:00:01', '00:00:00:29', '00:00:01:00', '00:00:59:29',
    '00:01:00:00', '00:59:59:29', '01:00:00:00', '60000:02:03:04',
  ]);
});

test('keeps unbroken titles readable on small screens and treats markup as text', () => {
  const row = pair();
  row.zh.title = `夜曲 · ${'没有空格'.repeat(100)}`;
  row.en.title = `${'Unbroken'.repeat(100)} </h2><script>alert("A&B's")</script><a href="//example.org">`;
  const html = screeningIndex([row]);
  assert.ok(html.includes(row.zh.title));
  assert.ok(html.includes('Unbroken'.repeat(100)));
  assert.ok(html.includes('&lt;/h2&gt;&lt;script&gt;alert(&quot;A&amp;B&#39;s&quot;)&lt;/script&gt;'));
  assert.doesNotMatch(html, /<script\b/i);
  assert.deepEqual(links(html), links(screeningIndex([pair()])));
  assert.match(html, /overflow-wrap:\s*anywhere/);
  assert.match(html, /minmax\(0,\s*1fr\)/);
  assert.match(html, /@media\s*\(max-width:/);
});

test('rejects paths, unsafe stems and non-reader URLs even when neither file is ready', () => {
  const row = pair();
  row.zh.ready = row.zh.review = false;
  for (const stem of [null, '', 'a.mp4', 'a.review', '../a', '/a', 'a\\b', 'a_b', 'a b',
    '-a', 'a-', 'a--b', '电影', 'a%2fb', 'a#b', 'a?b', 'a" onclick="b', 'a\n', 'javascript:x']) {
    assert.throws(() => screeningIndex([{ ...row, zh: { ...row.zh, stem } }]), /stem/);
  }
  for (const reader of [undefined, '', 'sonnet-reader.html', 'sonnet-reader.html#', 'other.html#scene',
    '../sonnet-short.html#a', './sonnet-reader.html#a', '/sonnet-reader.html#a', 'sonnet-reader.html?x#a',
    '//example.org/sonnet-reader.html#a', 'https://example.org/sonnet-short.html#a', 'javascript:alert(1)',
    'sonnet-short-en.html#x#y', 'sonnet-reader.html#a/b', 'sonnet-reader.html#a%20b',
    'sonnet-reader.html#a" onclick="bad', 'sonnet-short.html#x\n']) {
    assert.throws(() => screeningIndex([{ ...row, zh: { ...row.zh, reader } }]), /reader/);
  }
});

test('requires both editions, nonblank titles, positive safe frames and boolean flags', () => {
  const row = pair();
  for (const rows of [null, {}, 'rows', [null], new Array(1), [{}], [{ zh: row.zh }], [{ ...row, zh: [] }]]) {
    assert.throws(() => screeningIndex(rows), TypeError);
  }
  for (const frames of [0, -1, 1.2, NaN, Infinity, 2 ** 53, '30', undefined]) {
    assert.throws(() => screeningIndex([{ ...row, en: { ...row.en, frames } }]), RangeError);
  }
  for (const invalid of [{ title: ' \n ' }, { title: 1 }, { ready: 'false' }, { ready: 0 },
    { review: 'true' }, { review: undefined }, { review: null }]) {
    assert.throws(() => screeningIndex([{ ...row, en: { ...row.en, ...invalid } }]), TypeError);
  }
});
