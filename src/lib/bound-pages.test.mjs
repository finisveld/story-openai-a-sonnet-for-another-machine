import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewBook, reviewLinks } from './bound-pages.mjs';

const base = 'https://book.test/zh/index.html';

test('reports every extra id and every broken href, keeping the original indices', () => {
  const ids = Object.freeze(['intro', '__proto__', 'intro', 'intro']);
  const links = Object.freeze(['#intro', '#Intro', '#__proto__', '#Intro', '#screening-room']);
  assert.deepEqual(reviewLinks(links, ids, base), {
    issues: [
      { type: 'duplicate-id', index: 2, firstIndex: 0, id: 'intro' },
      { type: 'duplicate-id', index: 3, firstIndex: 0, id: 'intro' },
      { type: 'broken-hash', index: 1, href: '#Intro', id: 'Intro' },
      { type: 'broken-hash', index: 3, href: '#Intro', id: 'Intro' },
      { type: 'broken-hash', index: 4, href: '#screening-room', id: 'screening-room' },
    ],
    crossPage: [],
  });
});

test('resolves same-page references against a URL with a query and fragment', () => {
  const page = new URL(`${base}?v=4#old`);
  const links = [
    '#intro', './sub/../index.html?v=4#intro', '/zh/index.html?v=4#intro',
    '//BOOK.test:443/zh/index.html?v=4#intro', '?v=4#intro',
    `${base}?v=4#end`, './index.html?v=4#end',
  ];
  assert.deepEqual(reviewLinks(links, ['intro'], page), {
    issues: [
      { type: 'broken-hash', index: 5, href: links[5], id: 'end' },
      { type: 'broken-hash', index: 6, href: links[6], id: 'end' },
    ],
    crossPage: [],
  });
  assert.equal(page.href, `${base}?v=4#old`);
});

test('matches literal and once-decoded ids without form decoding or case folding', () => {
  const links = [
    '#幕', '#%E5%B9%95', '#a+b', '#two%20words', '#%252F', '#raw%20id', '#a%2Fb',
    '#%2520', '#lost%20scene',
  ];
  const ids = ['幕', 'a+b', 'two words', '%2F', 'raw%20id', 'a/b', ' '];
  assert.deepEqual(reviewLinks(links, ids, base), {
    issues: [
      { type: 'broken-hash', index: 7, href: '#%2520', id: '%20' },
      { type: 'broken-hash', index: 8, href: '#lost%20scene', id: 'lost scene' },
    ],
    crossPage: [],
  });
});

test('top, empty and text fragments do not require a matching id', () => {
  const links = ['', '#', '#TOP', '#:~:text=film', '#intro:~:text=film', './index.html'];
  assert.deepEqual(reviewLinks(links, ['intro'], base), { issues: [], crossPage: [] });
});

test('bad escapes, invalid UTF-8 and an unresolvable URL do not stop the review', () => {
  const links = ['#bad%', '#%FF', '../fr/#%GG', 'http://[', './bad%ZZ.mp4', '#next'];
  assert.deepEqual(reviewLinks(links, [], base), {
    issues: [
      { type: 'invalid-encoding', index: 0, href: links[0], part: 'hash' },
      { type: 'invalid-encoding', index: 1, href: links[1], part: 'hash' },
      { type: 'invalid-encoding', index: 2, href: links[2], part: 'hash' },
      { type: 'invalid-url', index: 3, href: links[3] },
      { type: 'invalid-encoding', index: 4, href: links[4], part: 'pathname' },
      { type: 'media-link', index: 4, href: links[4], url: 'https://book.test/zh/bad%ZZ.mp4' },
      { type: 'broken-hash', index: 5, href: links[5], id: 'next' },
    ],
    crossPage: [],
  });
});

test('hands off other editions without consulting local ids, including query editions', () => {
  const links = ['../en/#100%25', '/fr/screening-room.html#intro', '?lang=ja#end', '../en/'];
  const { issues, crossPage } = reviewLinks(links, ['intro'], base);
  assert.deepEqual(issues, []);
  assert.deepEqual(crossPage, [
    { index: 0, href: links[0], page: 'https://book.test/en/', hash: '#100%25', id: '100%' },
    { index: 1, href: links[1], page: 'https://book.test/fr/screening-room.html', hash: '#intro', id: 'intro' },
    { index: 2, href: links[2], page: `${base}?lang=ja`, hash: '#end', id: 'end' },
  ]);
  const [en, fr] = crossPage;
  assert.deepEqual(reviewLinks([en.hash], ['100%'], en.page), { issues: [], crossPage: [] });
  assert.deepEqual(reviewLinks([fr.hash], [], fr.page).issues, [
    { type: 'broken-hash', index: 0, href: '#intro', id: 'intro' },
  ]);
});

test('ignores other origins and non-page schemes before decoding or checking media', () => {
  const links = [
    'https://other.test/#%GG', '//book.test.other.test/zh/index.html#missing',
    'http://book.test/zh/index.html#missing', 'https://book.test:8443/clip.mp4',
    'mailto:editor@example.test#x', 'tel:123', 'blob:https://book.test/movie#part',
  ];
  assert.deepEqual(reviewLinks(links, [], base), { issues: [], crossPage: [] });
});

test('flags local video paths and bare screening rooms, not query strings or similar names', () => {
  const candidates = [
    'film.mp4', '../media/clip.MP4?download=1#t=10', '/media/clip%2Emp4',
    'https://book.test/film.webm', './screening-room.html', '/en/screening/index.html', '/zh/放映室/',
  ];
  const links = candidates.concat([
    '#screening-room', '#film.mp4', 'photo.mp4.jpg', '?ref=film.mp4', '/screening-room-notes/',
  ]);
  assert.deepEqual(reviewLinks(links, ['screening-room', 'film.mp4'], base), {
    issues: candidates.map((href, index) => ({
      type: 'media-link', index, href, url: new URL(href, base).href,
    })),
    crossPage: [],
  });
});

test('requires dense arrays of strings and an absolute HTTP(S) document URL', () => {
  assert.deepEqual(reviewLinks([], [], base), { issues: [], crossPage: [] });
  assert.throws(() => reviewLinks('#a', [], base), TypeError);
  assert.throws(() => reviewLinks(new Array(1), [], base), TypeError);
  assert.throws(() => reviewLinks([null], [], base), TypeError);
  assert.throws(() => reviewLinks([], ['a', 1], base), TypeError);
  assert.throws(() => reviewLinks([], [], './index.html'), TypeError);
  assert.throws(() => reviewLinks([], [], 'data:text/plain,hello'), TypeError);
});

test('prefers whole ids, then accepts a single safe decimal progress suffix', () => {
  const ids = [
    'only~5000', 'literal~-1', 'literal~9007199254740992', 'scene~two',
    'section', '幕', '100%', 'raw%20id',
  ];
  const links = [
    '#only~5000', '#literal%7E-1', '#literal~9007199254740992', '#scene~two~42',
    '#section~0', './index.html#section~5000', `${base}#section~9007199254740991`,
    '#section~0005', '#幕%7E%35', '#100%25~1', '#raw%20id~1', '#section~7:~:text=scene',
  ];
  assert.deepEqual(reviewLinks(links, ids, base), { issues: [], crossPage: [] });
});

test('rejects missing sections, repeated stripping, non-decimal and unsafe progress', () => {
  const links = [
    '#missing~1', '#~0', '#section~', '#section~1~2', '#section~-1', '#section~-0',
    '#section~+1', '#section~0.5', '#section~1e3', '#section~0x10', '#section~1x',
    '#section~%201', '#section~1%20', '#section~9007199254740992',
  ];
  assert.deepEqual(reviewLinks(links, ['section', ''], base), {
    issues: links.map((href, index) => ({
      type: 'broken-hash', index, href, id: decodeURIComponent(href.slice(1)),
    })),
    crossPage: [],
  });
});

test('single-page handoff keeps the full bookmark for the destination to interpret', () => {
  const href = '../en/#section%7E5000';
  assert.deepEqual(reviewLinks([href], ['section'], base), {
    issues: [],
    crossPage: [{
      index: 0, href, page: 'https://book.test/en/', hash: '#section%7E5000', id: 'section~5000',
    }],
  });
});

test('reviewBook checks four editions in both directions using only destination ids', () => {
  const en = 'https://book.test/en/';
  const fr = 'https://book.test/fr/';
  const ja = `${base}?lang=ja`;
  const enURL = new URL(`${en}#old`);
  const pages = [
    {
      base, ids: ['local', 'shared'], links: [
        '#local~0', '../en/#shared~5000', '//BOOK.test:443/fr/#only~5000',
        '?lang=ja#幕%7E10', '../en/#local~5', '#missing',
      ],
    },
    {
      base: enURL, ids: ['shared', 'shared'],
      links: ['../zh/index.html#local~9007199254740991', '../fr/#%FF', '#shared~1'],
    },
    { base: fr, ids: ['only~5000'], links: [`${en}#shared~1`, '#only~5001'] },
    { base: ja, ids: ['幕'], links: [`${base}#local`, `${en}#shared~9007199254740992`] },
  ];
  assert.deepEqual(reviewBook(pages), {
    issues: [
      { sourcePage: base, targetPage: en, type: 'broken-hash', index: 4, href: '../en/#local~5', id: 'local~5' },
      { sourcePage: base, targetPage: base, type: 'broken-hash', index: 5, href: '#missing', id: 'missing' },
      { sourcePage: en, type: 'duplicate-id', index: 1, firstIndex: 0, id: 'shared' },
      { sourcePage: en, targetPage: fr, type: 'invalid-encoding', index: 1, href: '../fr/#%FF', part: 'hash' },
      { sourcePage: fr, targetPage: fr, type: 'broken-hash', index: 1, href: '#only~5001', id: 'only~5001' },
      {
        sourcePage: ja, targetPage: en, type: 'broken-hash', index: 1,
        href: `${en}#shared~9007199254740992`, id: 'shared~9007199254740992',
      },
    ],
  });
  assert.equal(enURL.href, `${en}#old`);
});

test('reviewBook skips unlisted documents and resources before decoding or media checks', () => {
  const links = Object.freeze([
    'https://other.test/en/#%FF', 'http://book.test/en/#missing', 'mailto:editor@example.test#x',
    '/reference/#missing', '/reference/#%GG', '/%ZZ#%FF', '../en/?draft#missing',
    '../en/', '../en/#', '#', '', 'film.mp4', 'film.mp4#t=1', './screening-room.html',
    'slides.pdf#page=3', './bad%ZZ.mp4', 'http://[',
  ]);
  assert.deepEqual(reviewBook([
    { base, ids: [], links },
    { base: 'https://book.test/en/', ids: [], links: [] },
  ]), { issues: [] });
});

test('reviewBook requires unambiguous page URLs and dense page input', () => {
  const page = { base, ids: [], links: [] };
  assert.deepEqual(reviewBook([]), { issues: [] });
  assert.throws(() => reviewBook(null), TypeError);
  assert.throws(() => reviewBook(new Array(1)), TypeError);
  assert.throws(() => reviewBook([{ ...page, ids: [null] }]), TypeError);
  assert.throws(() => reviewBook([
    page, { ...page, base: 'https://BOOK.test:443/zh/./index.html#other' },
  ]), RangeError);
});

test('reviewBook follows relative filenames and bookmarks in four fictional file pages', () => {
  const folder = 'file:///Fictional%20Gallery/Edition/';
  const first = new URL('file:///Fictional Gallery/Edition/Part One.html#old');
  const pages = [
    {
      base: first, ids: ['幕'], links: [
        '#幕~5000', './Part One.html#幕%7E0', 'Part Two.html#scene~42',
        './Part%20Three.html#literal~-1', 'Part Four.html#100%25',
        'https://reference.test/Part%20One.html#%FF', 'trailer.mp4', 'notes.html#missing',
      ],
    },
    { base: `${folder}Part%20Two.html`, ids: ['scene'], links: ['Part One.html#幕'] },
    { base: `${folder}Part Three.html`, ids: ['literal~-1'], links: ['Part%20Two.html#scene'] },
    { base: `${folder}Part Four.html`, ids: ['100%'], links: [`${folder}Part%20One.html#幕~1`] },
  ];
  assert.deepEqual(reviewBook(pages), { issues: [] });
  assert.equal(first.href, `${folder}Part%20One.html#old`);
});

test('file issues locate broken local and cross-page bookmarks with absolute file URLs', () => {
  const a = 'file:///V:/Fictional%20Book/First%20Cut.html';
  const b = 'file:///V:/Fictional%20Book/Final%20Cut.html';
  const links = ['#intro~-1', 'Final Cut.html#intro~5000', './Final%20Cut.html#bad%', '#intro~1'];
  assert.deepEqual(reviewBook([
    { base: a, ids: ['intro'], links },
    { base: b, ids: ['end'], links: ['First%20Cut.html#end', 'First Cut.html#intro~0'] },
  ]), {
    issues: [
      { sourcePage: a, targetPage: a, type: 'broken-hash', index: 0, href: links[0], id: 'intro~-1' },
      { sourcePage: a, targetPage: b, type: 'broken-hash', index: 1, href: links[1], id: 'intro~5000' },
      { sourcePage: a, targetPage: b, type: 'invalid-encoding', index: 2, href: links[2], part: 'hash' },
      {
        sourcePage: b, targetPage: a, type: 'broken-hash', index: 0,
        href: 'First%20Cut.html#end', id: 'end',
      },
    ],
  });
});

test('listed names on other drives, shares and in other directories are out of file scope', () => {
  const local = 'file:///Fiction/Edition/story.html';
  const drive = 'file:///V:/Fiction/Edition/story.html';
  const otherDrive = 'file:///W:/Fiction/Edition/story.html';
  const outside = [
    'file://archive.test/Fiction/Edition/story.html', 'file:////archive.test/Fiction/Edition/story.html',
    'file:///Fiction/story.html', 'file:///Fiction/Edition/bonus/story.html',
    'https://archive.test/Fiction/Edition/story.html',
  ];
  const links = [
    ...outside.map(url => `${url}#missing`), '//archive.test/Fiction/Edition/story.html#bad%',
    '../story.html#bad%', '../Edition/story.html#missing', '%2e%2e/Edition/story.html#missing',
  ];
  assert.deepEqual(reviewBook([
    { base: local, ids: [], links },
    { base: drive, ids: [], links: [`${otherDrive}#missing`] },
    { base: otherDrive, ids: [], links: [`${drive}#bad%`] },
    ...outside.map(base => ({ base, ids: [], links: [] })),
  ]), { issues: [] });
});

test('file scope does not restrict HTTP jumps through a parent directory', () => {
  const a = 'http://book.test/one/index.html';
  const b = 'http://book.test/two/index.html';
  const href = '../two/index.html#missing';
  assert.deepEqual(reviewBook([
    { base: a, ids: [], links: [href, 'file:///two/index.html#missing'] },
    { base: b, ids: [], links: [] },
    { base: 'file:///two/index.html', ids: [], links: [`${b}#missing`] },
  ]), {
    issues: [{ sourcePage: a, targetPage: b, type: 'broken-hash', index: 0, href, id: 'missing' }],
  });
});

test('file support is book-only and equivalent file page URLs remain ambiguous', () => {
  const page = { base: 'file:///Fictional Book/story.html', ids: [], links: [] };
  assert.throws(() => reviewLinks([], [], page.base), TypeError);
  assert.throws(() => reviewBook([{ ...page, base: 'data:text/plain,story' }]), TypeError);
  assert.throws(() => reviewBook([
    page, { ...page, base: 'file:///Fictional%20Book/./story.html#old' },
  ]), RangeError);
});
