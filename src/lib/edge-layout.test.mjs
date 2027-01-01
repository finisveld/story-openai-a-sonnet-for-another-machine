import assert from 'node:assert/strict';
import test from 'node:test';
import { auditPayload } from './edge-layout.mjs';

const base = '/film/';
const file = (path, size = 1) => ({ path, size });
const pages = ['film/', 'film/en/', 'film/zh/story/', 'film/press/']
  .map(dir => file(`${dir}index.html`));
const audit = (...extra) => auditPayload([...pages, ...extra], base);

test('manuscripts form a complete set beside the four readers', () => {
  const scripts = pages.map(({path}) => file(path.replace('index.html','manuscript/index.html')));
  assert.deepEqual(audit(...scripts).issues, []);
  expectIssue(audit(scripts[0]), base.slice(1), /one manuscript/);
  expectIssue(audit(...scripts.slice(1), file('film/extra/manuscript/index.html')),
    'film/extra/index.html', /without reader/);
});

function expectIssue(result, path, pattern) {
  assert.ok(result.issues.some(issue => issue.path === path && pattern.test(issue.reason)),
    `Expected ${pattern} for ${JSON.stringify(path)}; got ${JSON.stringify(result.issues)}`);
}

test('public resources, nested routes and literal Unicode pass without mutating the inventory', () => {
  const files = Object.freeze([
    ...pages, file('film/press/主海报 ①.webp', 21), file('press/key-art.jpg'),
    file('film/press/kit.zip'), file('film/press/manifesto.pdf'), file('robots.txt'),
    file('_astro/Layout.astro_ab12.js'), file('film/_astro/Index.12ac.css'),
    file('film/data.json'), file('other/index.html')
  ].map(Object.freeze));
  assert.deepEqual(auditPayload(files, base), {
    totalBytes: 33, largest: file('film/press/主海报 ①.webp', 21), issues: []
  });
  const translated = pages.map(({ path }) => file(path.replace('film', '短片')));
  assert.deepEqual(auditPayload(translated, '/短片/').issues, []);
});

test('four distinct literal indexes under the exact prefix, including the base index', () => {
  const noRoot = auditPayload([...pages.slice(1), file('film/about/index.html')], base);
  expectIssue(noRoot, 'film/index.html', /missing/);
  const short = auditPayload([
    ...pages.slice(0, 3), file('film/EN/index.html'), file('film-extra/index.html'),
    file('Film/fr/index.html'), file('film/fr/INDEX.HTML'), file('film/%66r/index.html'),
    file('film\\fr/index.html'), file('film//fr/index.html')
  ], base);
  expectIssue(short, 'film/', /expected 4 .*found 3/);
  expectIssue(audit(file('film/extra/index.html')), 'film/', /found 5/);
  expectIssue(auditPayload([], base), 'film/', /found 0/);
});

test('base must be one literal /slug/ segment', () => {
  for (const bad of [null, '', '/', 'film/', '/film', '/a/b/', '/./', '/../', '/x\\y/', '/%66ilm/', '/a／b/']) {
    expectIssue(auditPayload(pages, bad), 'base', /slug/);
  }
});

const strict = Object.freeze({ exclusiveRoot: true });

test('exclusiveRoot catches six misplaced public files and passes after relocation', () => {
  const outside = [
    file('_headers', 19), file('_astro/Player.a12.js', 101), file('assets/index.json', 5),
    file('assets/cover.webp', 9), file('score/theme.mp3', 3), file('press/reading.mp3', 2)
  ];
  const files = [...outside, ...pages];
  const original = { totalBytes: 143, largest: outside[1], issues: [] };
  assert.deepEqual(auditPayload(files, base), original);
  assert.deepEqual(auditPayload(files, base, {}), original);
  assert.deepEqual(auditPayload(files, base, { exclusiveRoot: false }), original);
  assert.deepEqual(auditPayload(files, base, strict), {
    ...original,
    issues: outside.map(({ path }) => ({ path, reason: 'outside story root /film/' }))
  });
  const moved = outside.map(({ path, size }) => file(`film/${path}`, size));
  assert.deepEqual(auditPayload([...moved, ...pages], base, strict), {
    ...original, largest: moved[1]
  });
});

test('nested exclusive roots compare original spelling and the full directory boundary', () => {
  const root = '/Shelf/Film/';
  const inside = pages.map(({ path }) => file(path.replace('film/', 'Shelf/Film/')));
  const outside = [
    'Shelf/_astro/parent.css', 'Shelf/Film', 'Shelf/Film-extra/index.html',
    'Shelf/Filmography/index.html', 'shelf/Film/cover.webp', 'Shelf/film/fr/index.html',
    'Shelf/Ｆilm/art.jpg', 'other/Shelf/Film/logo.svg'
  ];
  const files = [...inside, ...outside.map(path => file(path))];
  expectIssue(auditPayload(files, root), 'base', /slug/);
  const result = auditPayload(files, root, strict);
  assert.deepEqual(result.issues, outside.map(path => ({ path, reason: `outside story root ${root}` })));
});

test('outside indexes do not fill missing routes or suppress other audit findings', () => {
  const files = [
    ...pages.slice(1), file('Film/index.html'), file('Film/en/index.html'),
    file('film/src/data.json'), file('film/../bad.txt'), file('cut.mp4', 0),
    file('film/huge.bin', 25 * 1024 ** 2 + 1)
  ];
  const original = auditPayload(files, base);
  const result = auditPayload(files, base, strict);
  const outside = issue => issue.reason.startsWith('outside story root');
  assert.deepEqual(result.issues.filter(outside).map(issue => issue.path),
    ['Film/index.html', 'Film/en/index.html']);
  assert.deepEqual({ ...result, issues: result.issues.filter(issue => !outside(issue)) }, original);
  expectIssue(result, 'film/index.html', /missing/);
  expectIssue(result, 'film/', /found 3/);
  expectIssue(result, 'Film/en/index.html', /collision/);
  expectIssue(result, 'cut.mp4', /local video/);
});

test('malformed strict roots produce a base issue, not misleading per-file findings', () => {
  for (const bad of ['/', '//film/', '/a//film/', '/a/../film/', '/a/%66ilm/', '/a/NUL/',
    '/a/film. /', '/a\\film/', 'a/film/', '/a/film']) {
    const result = auditPayload(pages, bad, strict);
    assert.deepEqual(result.issues.map(issue => issue.path), ['base']);
    assert.equal(result.totalBytes, 4);
  }
});

test('malformed options are reported without coercion or losing inventory checks', () => {
  const files = [...pages.slice(0, 3), file('outside.css', 10)];
  const original = auditPayload(files, base);
  for (const options of [null, true, [], 'yes', { exclusiveRoots: true },
    { exclusiveRoot: 'true' }, { exclusiveRoot: 1 }, { exclusiveRoot: null },
    { exclusiveRoot: undefined }, Object.create({ exclusiveRoot: true })]) {
    const result = auditPayload(files, base, options);
    expectIssue(result, 'options', /exclusiveRoot/);
    assert.deepEqual({ ...result, issues: result.issues.slice(1) }, original);
  }
});

test('25 MiB is inclusive and per file; ties use the first file', () => {
  const limit = 25 * 1024 ** 2;
  const first = file('press/one.zip', limit);
  const second = file('press/two.zip', limit);
  assert.deepEqual(audit(first, second), { totalBytes: 2 * limit + 4, largest: first, issues: [] });
  const movie = file('film/final.MOV', limit + 1);
  const result = audit(movie, file('blank.png', 0));
  assert.equal(result.totalBytes, limit + 5);
  assert.deepEqual(result.largest, movie);
  expectIssue(result, movie.path, /25 MiB/);
  expectIssue(result, movie.path, /local video/);
  expectIssue(result, 'blank.png', /zero-byte/);
});

test('report the original spelling of duplicate, case, Unicode and encoded aliases', () => {
  for (const [first, alias] of [
    ['press/Logo.png', 'PRESS/logo.PNG'],
    ['press/Café.jpg', 'press/Cafe\u0301.jpg'],
    ['press/Straße.jpg', 'press/STRASSE.jpg'],
    ['press/A.png', 'press/Ａ．png'],
    ['press/海报.jpg', 'press%2F%E6%B5%B7%E6%8A%A5.jpg'],
    ['press/a/b.svg', 'press\\a//./b.svg']
  ]) {
    const result = audit(file(first), file(alias));
    expectIssue(result, alias, /collision/);
    assert.ok(result.issues.some(issue => issue.reason.endsWith(first)));
  }
  const repeated = audit(file('a.svg', 3), file('a.svg', 5));
  expectIssue(repeated, 'a.svg', /duplicate/);
  assert.equal(repeated.totalBytes, 12);
});

test('invalid literal paths fail closed, including broken or deeply nested escapes', () => {
  for (const path of [
    '/a', 'a/', 'a//b', './a', 'a/../b', 'a/．．/b', 'a/ b', 'a /b', 'C:/a', 'a\\b/c',
    'a／b', 'a∕b', 'a＼b', 'a?b', 'a#b', 'a\0b', 'a\u202eb', 'a\ud800b',
    'a%', 'a%ZZ', 'a%ff', 'a%2fb', '%2e%2e/b', 'a%252525252fb', 'a％20b'
  ]) {
    expectIssue(audit(file(path)), path, /POSIX/);
  }
});

test('apply the same leak rules inside and outside public asset directories', () => {
  const groups = [
    [/source/, ['src/data.json', 'film/press/poster.PSD', 'film/edit.prproj', 'draft.astro',
      '_astro/app.js.map.br', '.git/config', 'film/源档/notes.txt', 'source.zip',
      'press/poster.psd.zip', 'film/source-files.tar.gz']],
    [/credential/, ['film/.ENV.production', '_astro/credentials.json', 'keys/site.bin',
      'press/signing.PEM', 'backup/id_ed25519', 'film\\.ssh/config', 'keys.json', '密钥路径.txt']],
    [/build log/, ['film/build.LOG', 'press/build_log.txt', 'logs/run.txt', 'npm-debug.log.gz']],
    [/manifest/, ['film/asset-manifest.json', 'manifest.txt', '_astro/manifest.ab1.js',
      'package-lock.json', 'site.webmanifest', 'film/文件清单.csv', 'buildManifest.json']],
    [/local video/, ['feature.mp4', 'film/press/cut.WeBm', '_astro/final.m4v', '片尾．ＭＰ４']],
    [/private continuation/, ['private/notes.txt', 'film/CONTINUITY.md', 'next-session.json',
      'press/handoff.txt', 'film/私人延续.txt', 'privateContinuation.txt']]
  ];
  for (const [pattern, paths] of groups) {
    for (const path of paths) expectIssue(audit(file(path)), path, pattern);
  }
});

test('decoding helps diagnose leaks but cannot turn an invalid path into a valid entry', () => {
  for (const [path, pattern] of [
    ['film/%252Eenv.local', /credential/], ['press%5Cprivate%2fnotes.txt', /private/],
    ['film/clip%2emp4', /local video/], ['_astro/scr\u200bipt.js.ma\u200bp', /source/]
  ]) {
    const result = audit(file(path));
    expectIssue(result, path, /POSIX/);
    expectIssue(result, path, pattern);
  }
});

test('bad inventory records become issues, not exceptions or coerced sizes', () => {
  const missing = auditPayload(null, base);
  assert.equal(missing.totalBytes, 0);
  assert.equal(missing.largest, null);
  expectIssue(missing, 'files', /array/);
  const result = audit(null, [], file(7), file(''), file('bad', -1), file('text', '9'),
    file('fraction', 1.5), file('nan', NaN), file('large', Number.MAX_SAFE_INTEGER + 1));
  expectIssue(result, 'files[4]', /object/);
  expectIssue(result, 'files[5]', /object/);
  expectIssue(result, 'files[6]', /POSIX/);
  expectIssue(result, 'files[7]', /POSIX/);
  for (const path of ['bad', 'text', 'fraction', 'nan', 'large']) {
    expectIssue(result, path, /safe integer/);
  }
  assert.equal(result.totalBytes, 6);
  const overflow = audit(file('huge', Number.MAX_SAFE_INTEGER));
  assert.equal(overflow.totalBytes, null);
  expectIssue(overflow, 'huge', /totalBytes/);
});

test('Windows device names are reserved in every segment, including dotted stems', () => {
  for (const path of [
    'CoN', 'press/aUx.txt', 'film/NuL.preview.jpg', 'PRN .pdf', 'film/cOm1/index.html',
    'press/LpT9/poster.jpg', 'COM¹.bin', 'ＬＰＴ２.txt', 'conIN$.txt', 'CONout$', 'Clock$'
  ]) {
    expectIssue(audit(file(path)), path, /Windows reserved device name/);
  }
  expectIssue(auditPayload(pages, '/nUl/'), 'base', /reserved device/);
  assert.deepEqual(audit(file('film/contact/card.png'), file('auxiliary.pdf'),
    file('press/com10.jpg'), file('lpt12/doc.txt'), file('a.con')).issues, []);
});

test('Windows suffixes and data streams are rejected and compared to the original file', () => {
  const target = file('film/press/still.jpg');
  for (const [path, pattern] of [
    ['film/press/still.jpg ', /trailing space/],
    ['film/press. . /still.jpg', /trailing space or dot/],
    ['film/press/still.jpg．', /trailing space or dot/],
    ['film/press/still.jpg:notes', /alternate data stream/],
    ['film/press/still.jpg::$DATA', /alternate data stream/],
    ['film/press：stream/still.jpg', /colon/]
  ]) {
    const result = audit(target, file(path));
    expectIssue(result, path, pattern);
    expectIssue(result, path, /collision with film\/press\/still\.jpg/);
  }
  expectIssue(audit(file('film/final.mp4. ')), 'film/final.mp4. ', /local video/);
});

test('only literal .well-known directories are public; underscore assets and routes stay valid', () => {
  const publicFiles = [
    file('film/index.html'), file('film/contact/index.html'), file('film/resources/index.html'),
    file('film/press/index.html'), file('.well-known/acme-challenge/token123'),
    file('film/.well-known/security.txt'), file('_headers'), file('film/_headers'),
    file('_astro/app.123.js'), file('film/_astro/theme.css'), file('film/press/sourcebook.pdf')
  ];
  assert.deepEqual(auditPayload(publicFiles, base).issues, []);
  for (const path of [
    '.hidden', 'film/press/.cache/x.jpg', '_astro/.DS_Store', '.well-known',
    '.well-known/.hidden', '.well-known-other/x', '.WELL-KNOWN/x', '．well-known/x'
  ]) {
    expectIssue(audit(file(path)), path, /hidden path/);
  }
  expectIssue(audit(file('.well-known/.env')), '.well-known/.env', /credential/);
  expectIssue(audit(file('.well-known/src/data.json')), '.well-known/src/data.json', /source directory/);
});

test('source directory aliases are blocked even for public-looking assets', () => {
  for (const path of [
    'film/SrC/page.html', '_astro/ＳＲＣ/theme.css', 'film/press/source. /art.jpg',
    'film/src:stream/header.png', 'press/_sources/card.jpg', 'film/.src/list.json',
    'film/Source_Files/table.csv', 'film/NODE_MODULES/a.js', 'film\\src/preview.jpg'
  ]) {
    expectIssue(audit(file(path)), path, /source directory/);
  }
});

test('nested escapes get specific diagnostics and never qualify as a route', () => {
  const nested = `film/%${'25'.repeat(5)}73rc/index.html`;
  const result = audit(file(nested));
  expectIssue(result, nested, /nested percent encoding/);
  expectIssue(result, nested, /source directory: src/);
  const hidden = 'film/%25252ehidden/photo.jpg';
  expectIssue(audit(file(hidden)), hidden, /hidden path/);
  const bad = 'film/%25ZZ/index.html';
  expectIssue(audit(file(bad)), bad, /malformed nested percent encoding/);
  const deep = `film/%${'25'.repeat(40)}61/index.html`;
  expectIssue(audit(file(deep)), deep, /nested percent encoding exceeds/);
  for (const path of [nested, bad, deep, 'film/.draft/index.html', 'film/PRN/index.html',
    'film/src/index.html', 'film/news. /index.html', 'film/news:stream/index.html']) {
    const short = auditPayload([...pages.slice(0, 3), file(path)], base);
    expectIssue(short, 'film/', /found 3/);
  }
});

test('totalBytes stays exact through MAX_SAFE_INTEGER and overflows only once', () => {
  const almost = file('almost.bin', Number.MAX_SAFE_INTEGER - 4);
  const exact = audit(almost);
  assert.equal(exact.totalBytes, Number.MAX_SAFE_INTEGER);
  assert.deepEqual(exact.issues.map(issue => issue.path), [almost.path]); // Per-file limit only.
  const largest = file('largest.bin', Number.MAX_SAFE_INTEGER);
  const result = audit(almost, file('one-more.bin'), largest, file('empty.txt', 0));
  assert.equal(result.totalBytes, null);
  assert.deepEqual(result.largest, largest);
  expectIssue(result, 'one-more.bin', /totalBytes overflow/);
  assert.equal(result.issues.filter(issue => /totalBytes/.test(issue.reason)).length, 1);
  expectIssue(result, 'empty.txt', /zero-byte/);
});

// Synthetic inventory matching the reported release totals, including the four pages.
const opening = file('film/score/01-opening.mp3', 5_288_260);
const publicAssets = [
  opening, file('film/score/02-finale.Mp3', 4_000_000), file('film/press/reading.mp3', 4_000_000),
  file('film/assets/index.json', 16_000), file('film/press/海报.WeBp', 1_000_000),
  file('_astro/Player.a12.js', 120_000), file('film/_astro/theme.b34.css', 30_000),
  file('_headers', 890),
  ...Array.from({ length: 32 }, (_, i) => file(`film/assets/plates/${i}.webp`, 1_000_000))
];

test('deployment keeps the image catalogue, WebP plates, finished MP3s and Astro bundles', () => {
  assert.deepEqual(audit(...publicAssets), {
    totalBytes: 46_455_154, largest: opening, issues: []
  });
});

test('mixed deployment flags only production files, regardless of suffix case', () => {
  const rejected = [
    ['film/assets/story.DaT', /private continuation/],
    ['film/score/mix.F32', /source file/],
    ['film/press/chapters.FfMeTaDaTa', /source file/],
    ['film/assets/index.ReElS.JsOn', /source file/],
    ['film/press/reading.WaV', /source file/],
    ['_astro/cut.PaRt.Mp4', /local video/]
  ];
  for (const lowerCase of [false, true]) {
    const extra = rejected.map(([path]) => file(lowerCase ? path.toLowerCase() : path));
    const result = audit(...publicAssets, ...extra);
    assert.equal(result.issues.length, rejected.length);
    for (const [i, entry] of extra.entries()) expectIssue(result, entry.path, rejected[i][1]);
    assert.equal(result.totalBytes, 46_455_154 + extra.length);
    assert.deepEqual(result.largest, opening);
  }
});
