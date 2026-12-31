import test from 'node:test';
import assert from 'node:assert/strict';
import { projectionSheet, readerHref } from './projection-sheet.mjs';

const root = '/openai-a-sonnet-for-another-machine/';
const film = 'sonnet.en-short.mp4';

function chapter(id, start, end, edition = '', anchor = id) {
  return { id, start, end, title: `Scene ${id}`, page: `${root}${edition}#${anchor}` };
}

function render(overrides = {}) {
  return projectionSheet({
    title: 'Working print', film, frames: 90, observations: [],
    chapters: [chapter('one', 0, 30), chapter('two', 30, 90, 'en/')], ...overrides,
  });
}

function links(html) {
  return Array.from(html.matchAll(/href="([^"]+)"/g), match => match[1]);
}

function seekFragments(html) {
  const prefix = `${film}#t=`;
  return links(html).filter(href => href.startsWith(prefix)).map(href => href.slice(prefix.length));
}

test('readerHref resolves ordinary scenes and the post-title series mark in every language and cut', () => {
  for (const [edition, file] of [
    ['', 'sonnet-reader.html'], ['en/', 'sonnet-reader-en.html'],
    ['short/', 'sonnet-short.html'], ['en/short/', 'sonnet-short-en.html'],
  ]) {
    for (const [id, anchor] of [
      ['scene-2', 'scene-2'], ['ident', 'ident'], ['textbook', 'textbook'],
    ]) {
      assert.equal(readerHref(id, `${root}${edition}#${anchor}`), `${file}#${anchor}`);
    }
  }
});

test('readerHref rejects alternate paths and mismatched fragments', () => {
  for (const page of [
    `${root}short/en/#reply`, `${root}en/en/#reply`, `${root}en//short/#reply`,
    `${root}en/../short/#reply`, `${root}en/short/%2e%2e/#reply`, `${root}en%2Fshort/#reply`,
    `${root}en\\short/#reply`, `${root}en/?cut=short#reply`, `${root}en/#reply#report-title`,
    `${root}short/#reply%2F..`, `//example.org${root}en/#reply`, 'sonnet-reader-en.html#reply',
    `${root}en/#reply-resume`, `${root}en/#report-title`, undefined,
  ]) {
    assert.throws(() => readerHref('reply-resume', page), TypeError);
  }
  assert.throws(() => readerHref('ident', `${root}#report-title`), TypeError);
  assert.throws(() => readerHref('reply', `${root}#reply-resume`), TypeError);
  assert.throws(() => readerHref(null, `${root}#reply`), TypeError);
});

test('standalone English sheet preserves bilingual and unbroken titles and all local editions', () => {
  const long = '継続'.repeat(80) + 'Unbroken'.repeat(40);
  const chapters = ['', 'en/', 'short/', 'en/short/'].map((edition, i) =>
    chapter(`scene-${i}`, i * 30, (i + 1) * 30, edition));
  chapters[2].title = `重奏 — Reprise ${long}`;
  const html = render({ title: '夜の詩 / Night sonnet', frames: 120, chapters });
  assert.match(html, /^<!doctype html>\s*<html lang="en">/i);
  assert.ok(html.includes('夜の詩 / Night sonnet'));
  assert.ok(html.includes(`重奏 — Reprise ${long}`));
  assert.match(html, /No observations/);
  assert.match(html, /120 frames at 30 fps · Runtime 00:00:04:00/);
  assert.match(html, /overflow-wrap:\s*anywhere/);
  assert.match(html, /@media print/);
  assert.doesNotMatch(html, /<(?:script|link|video|audio|iframe|embed|object|img|base)\b|@import|url\(/i);
  assert.deepEqual(links(html), [
    `${film}#t=0`, 'sonnet-reader.html#scene-0',
    `${film}#t=1`, 'sonnet-reader-en.html#scene-1',
    `${film}#t=2`, 'sonnet-short.html#scene-2',
    `${film}#t=3`, 'sonnet-short-en.html#scene-3',
  ]);
  assert.ok(!html.includes(root));
  for (const href of links(html)) {
    assert.equal(new URL(href, 'file:///review/sheet.html').href, `file:///review/${href}`);
  }
});

test('only a sheet with neither timed nor caption issues reports no observations', () => {
  const clean = render();
  assert.equal(render({ captionIssues: [] }), clean);
  assert.equal(render({ captionIssues: undefined }), clean);
  assert.match(clean, /No observations to review/);
  assert.doesNotMatch(clean, /Caption issues/);

  const captionOnly = render({ captionIssues: ['Subtitle count differs'] });
  assert.doesNotMatch(captionOnly, /No observations|Findings \(0\)/);
  assert.match(captionOnly, /Caption issues \(1\).*Subtitle count differs.*Chapter index/s);
  assert.deepEqual(links(captionOnly), links(clean));
});

test('untimed bilingual diagnostics keep their order and wrap without adding seek links', () => {
  const captionIssues = Object.freeze([
    `字幕が一致しません — Caption mismatch\nExpected: ${'字幕'.repeat(150)}`,
    `Missing cue / 欠落: ${'UnbrokenCaptionIdentifier'.repeat(80)}`,
  ]);
  const observations = [{ kind: 'phase', startMs: 1000, endMs: 1500 }];
  const html = render({ observations, captionIssues });
  assert.match(html, /Findings \(1\).*Audio phase/s);
  assert.deepEqual(links(html), links(render({ observations })));
  const section = html.match(/<section>\s*<h2>Caption issues \(2\)<\/h2>(.*?)<\/section>/s);
  assert.ok(section);
  assert.doesNotMatch(section[1], /<a\b|#t=|class="range"/);
  assert.ok(section[1].includes(captionIssues[0]));
  assert.ok(section[1].indexOf(captionIssues[1]) > section[1].indexOf(captionIssues[0]));
  assert.match(html, /\.captions li\s*\{[^}]*white-space:\s*pre-wrap/);
  assert.match(html, /overflow-wrap:\s*anywhere/);
  assert.match(html, /li > div\s*\{[^}]*min-width:\s*0/);
});

test('caption diagnostics cannot break out of the list or add remote links', () => {
  const html = render({ captionIssues: [
    `</li></ol><script>alert("A&B's")</script>`,
    '<a href="https://example.org">字幕</a><img src=x onerror="bad">',
  ] });
  assert.ok(html.includes('&lt;/li&gt;&lt;/ol&gt;&lt;script&gt;alert(&quot;A&amp;B&#39;s&quot;)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;a href=&quot;https://example.org&quot;&gt;字幕&lt;/a&gt;'));
  assert.doesNotMatch(html, /<(?:script|img)\b/i);
  assert.deepEqual(links(html), links(render()));
});

test('captionIssues must be an array of nonblank strings, including every array slot', () => {
  for (const captionIssues of [
    null, 'mismatch', 1, {}, new Set(['mismatch']), new Array(1),
    [''], [' \t\n '], [undefined], [null], ['valid', 0], [['nested']], [{ message: 'bad' }],
  ]) {
    assert.throws(() => render({ captionIssues }), { name: 'TypeError', message: /captionIssues/ });
  }
});

test('audio and picture checks link to the same offline scenes as the film chapters', () => {
  const chapters = [
    chapter('ident', 0, 30, 'en/short/', 'ident'),
    chapter('textbook', 30, 90, 'en/short/'),
  ];
  const observations = [
    { kind: 'white', startMs: 2000, endMs: 3000 },
    { kind: 'dropout', startMs: 0, endMs: 500 },
    { kind: 'phase', startMs: 500, endMs: 1000 },
    { kind: 'black', startMs: 1000, endMs: 2000 },
  ];
  const html = render({ chapters, observations });
  assert.match(html, /Audio dropout.*Audio phase.*Black frames.*White frames/s);
  const intro = 'sonnet-short-en.html#ident';
  const assignment = 'sonnet-short-en.html#textbook';
  assert.deepEqual(links(html), [
    `${film}#t=0`, intro, `${film}#t=0.5`, intro,
    `${film}#t=1`, assignment, `${film}#t=2`, assignment,
    `${film}#t=0`, intro, `${film}#t=1`, assignment,
  ]);
});

test('the series mark links to its own shot and the retired reply return is invalid', () => {
  for (const [id, anchor] of [
    ['ident', 'report-title'], ['reply-resume', 'reply'], ['reply-resume', 'reply-resume'], ['ident', 'reply'],
    ['reply-resume', 'report-title'], ['report-title', 'ident'], ['reply', 'reply-resume'],
    ['another', 'reply'], ['Ident', 'report-title'], ['ident', 'report-title#extra'],
  ]) {
    assert.throws(() => render({ chapters: [chapter(id, 0, 90, '', anchor)] }), TypeError);
  }
  const html = render({ chapters: [chapter('report-title', 0, 30), chapter('reply', 30, 90)] });
  assert.deepEqual(links(html), [
    `${film}#t=0`, 'sonnet-reader.html#report-title', `${film}#t=1`, 'sonnet-reader.html#reply',
  ]);
});

test('sorts a private copy and associates overlapping findings with their starting scenes', () => {
  const observations = Object.freeze([
    { kind: 'audio', startMs: 1000, endMs: 3000 },
    { kind: 'hold', startMs: 500, endMs: 2000 },
    { kind: 'blank', startMs: 0, endMs: 100 },
  ].map(Object.freeze));
  const chapters = Object.freeze([chapter('one', 0, 30), chapter('two', 30, 90, 'en/')].map(Object.freeze));
  const html = render({ observations, chapters });
  assert.equal(render({ observations, chapters }), html);
  assert.match(html, /Blank frames.*Long hold.*Audio.*Chapter index/s);
  assert.deepEqual(links(html), [
    `${film}#t=0`, 'sonnet-reader.html#one',
    `${film}#t=0.5`, 'sonnet-reader.html#one',
    `${film}#t=1`, 'sonnet-reader-en.html#two',
    `${film}#t=0`, 'sonnet-reader.html#one',
    `${film}#t=1`, 'sonnet-reader-en.html#two',
  ]);
  assert.match(html, /00:00:00:15<\/a> – 00:00:02:00/);
});

test('distinguishes exact samples from just after a cut; seeks do not round into the prior frame', () => {
  const cut = 1000 / 30; // Math.ceil(cut * 30 / 1000) would incorrectly produce 2.
  const chapters = [chapter('a', 0, 1), chapter('b', 1, 2), chapter('c', 2, 3)];
  const observations = [
    { kind: 'blank', startMs: cut, endMs: 2000 / 30 },
    { kind: 'audio', startMs: cut + 1e-9, endMs: 100 },
    { kind: 'audio', startMs: 99, endMs: 100 }, // Between samples, right at EOF.
  ];
  const html = render({ frames: 3, observations, chapters });
  assert.deepEqual(links(html).slice(0, 6), [
    `${film}#t=0.033334`, 'sonnet-reader.html#b',
    `${film}#t=0.066667`, 'sonnet-reader.html#c',
    `${film}#t=0.066667`, 'sonnet-reader.html#c',
  ]);
  assert.match(html, /00:00:00:01<\/a> – 00:00:00:02/);
  assert.match(html, /00:00:00:02<\/a> – 00:00:00:03/);
});

test('30 fps: exact decimal fragments stay inside every one-frame shot, including second boundaries', () => {
  const frames = 150;
  const chapters = Array.from({ length: frames }, (_, i) => chapter(`shot-${i}`, i, i + 1));
  const observations = chapters.map(({ start, end }) => ({
    kind: 'blank', startMs: start * 1000 / 30, endMs: end * 1000 / 30,
  }));
  const html = render({ frames, chapters, observations });
  const targets = seekFragments(html);
  assert.equal(targets.length, frames * 2);
  assert.deepEqual(targets.slice(0, frames), targets.slice(frames)); // findings and index
  for (let frame = 0; frame < frames; frame++) {
    assert.match(targets[frame], /^\d+(?:\.\d{1,6})?$/);
    const [seconds, fraction = ''] = targets[frame].split('.');
    const micros = Number(seconds) * 1_000_000 + Number(fraction.padEnd(6, '0'));
    // Cross-multiply in exact integers: 0 <= t - frame/30 < 1 microsecond.
    const error = 30 * micros - frame * 1_000_000;
    assert.ok(error >= 0 && error < 30, `frame ${frame}: ${targets[frame]}`);
  }
});

test('30 fps: model how a player can lose a frame when converting a fragment', () => {
  const html = render({ frames: 124, chapters: [
    chapter('first', 0, 1), chapter('cut', 1, 123), chapter('last', 123, 124),
  ] });
  const [, cut, last] = seekFragments(html).map(Number);
  // These are different selection policies, not claims about any particular browser.
  assert.equal(Math.floor(cut * 30), 1); // containing frame at 0.033334 s
  assert.equal(Math.ceil(cut * 30), 2); // first presentation timestamp at or after it
  const truncatedMs = Math.trunc(cut * 1000);
  assert.equal(Math.floor(truncatedMs * 30 / 1000), 0);
  assert.equal(last, 4.1);
  assert.equal(Math.floor(last * 30), 122); // binary64: 122.99999999999999, not 123
});

test('long runtime: no 24-hour wrap, 32-bit truncation or per-frame output', () => {
  const fps = 25;
  const cut = (60_000 * 3600 + 123) * fps + 4;
  const frames = cut + 21;
  const html = render({
    fps, frames, chapters: [chapter('a', 0, cut), chapter('b', cut, frames)],
    observations: [{ kind: 'long-hold', startMs: cut * 1000 / fps, endMs: frames * 1000 / fps }],
  });
  assert.match(html, /60000:02:03:04<\/a> – 60000:02:04:00/);
  assert.equal(links(html)[0], `${film}#t=216000123.16`);
  assert.ok(html.length < 10_000);
});

test('escapes both title contexts and scene text, including in findings', () => {
  const title = `</title><script>alert("A&B's")</script>`;
  const html = render({
    title, chapters: [{ ...chapter('a', 0, 90), title: `<img src=x onerror='bad'> & 夏` }],
    observations: [{ kind: 'hold', startMs: 0, endMs: 500 }],
  });
  assert.doesNotMatch(html, /<(?:script|img)\b/i);
  assert.equal(html.split('&lt;/title&gt;&lt;script&gt;alert(&quot;A&amp;B&#39;s&quot;)&lt;/script&gt;').length, 3);
  assert.equal(html.split('&lt;img src=x onerror=&#39;bad&#39;&gt; &amp; 夏').length, 3);
});

test('rejects paths, disguised URLs and nonmatching or unsafe scene anchors', () => {
  for (const film of ['../x.mp4', '/x.mp4', 'a\\x.mp4', 'https://x.mp4', 'javascript:x.mp4',
    'x%2fy.mp4', 'x?y.mp4', 'x#y.mp4', 'x"autofocus=".mp4', 'x.mov', 'x.mp4\n', null]) {
    assert.throws(() => render({ film }), TypeError);
  }
  const scene = chapter('a', 0, 90);
  for (const page of [`//example.org${root}#a`, `https://example.org${root}#a`, 'javascript:alert(1)',
    `file://${root}#a`, 'sonnet-reader.html#a', `${root}#a#b`, `${root}en/short//example.org/#a`,
    `${root}#b`, `${root}short/en/#a`, `${root}../#a`, `${root}en/?x#a`, `${root}%2f#a`,
    `${root}#a" onclick="bad`, `${root}#a\n`, undefined]) {
    assert.throws(() => render({ chapters: [{ ...scene, page }] }), TypeError);
  }
  for (const id of ['', 'a#b', 'a/b', 'a%0a', 'a" onclick="bad', 'a\nb']) {
    assert.throws(() => render({ chapters: [chapter(id, 0, 90)] }), TypeError);
  }
});

test('rejects malformed metadata, invalid observations and incomplete chapter partitions', () => {
  for (const options of [
    { title: '  ' }, { title: 1 }, { frames: 0 }, { frames: 1.5 }, { frames: 2 ** 53 },
    { fps: 0 }, { fps: 29.97 }, { fps: 101 }, { fps: '30' }, { observations: null },
    { chapters: null }, { chapters: [] }, { chapters: [{ ...chapter('a', 0, 90), title: '' }] },
  ]) assert.throws(() => render(options));
  for (const [kind, startMs, endMs] of [
    ['<script>', 0, 100], ['hold', -1, 100], ['blank', 1, 1], ['audio', 30, 20],
    ['audio', NaN, 100], ['hold', 0, Infinity], ['blank', 0, 3001], ['audio', '0', 100],
  ]) assert.throws(() => render({ observations: [{ kind, startMs, endMs }] }));
  for (const [a, b, c, d] of [
    [1, 30, 30, 90], [0, 30, 31, 90], [0, 30, 29, 90], [0, 30.5, 30.5, 90],
    [0, 0, 0, 90], [0, 30, 30, 89], [0, 30, 30, 91],
  ]) {
    assert.throws(() => render({ chapters: [chapter('a', a, b), chapter('b', c, d)] }), RangeError);
  }
});
