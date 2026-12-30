import assert from 'node:assert/strict';
import test from 'node:test';
import { reelLinks } from './reel-links.mjs';

const base = 'https://lantern.example/Read/';
const intro = Object.freeze({ id: 'ident', title: '片頭', frame: 0 });
const opening = Object.freeze({ id: 'Act-A', title: '舊燈與紙船', frame: 0 });

test('short Traditional Chinese reel: skip the ident, floor at 30 fps and preserve frozen input', () => {
  const marks = Object.freeze([
    intro,
    Object.freeze({ ...opening, frame: 29 }),
    Object.freeze({ id: 'B_2', title: '風過長橋', frame: 30 }),
    Object.freeze({ id: '尾聲', title: '貓與雲', frame: 59 * 30 + 29 }),
  ]);
  assert.equal(reelLinks(marks, base), [
    '00:00:00 舊燈與紙船 https://lantern.example/Read/#Act-A',
    '00:00:01 風過長橋 https://lantern.example/Read/#B_2',
    '00:00:59 貓與雲 https://lantern.example/Read/#尾聲',
  ].join('\n'));
});

test('short English reel: only the exact ident ID is skipped, with no time rebasing', () => {
  const marks = [
    intro,
    { id: 'Ident', title: 'A Map of iCe & Ink', frame: 89 },
    { id: 'IDENT', title: "The Cartographer's Key", frame: 90 },
  ];
  assert.equal(reelLinks(marks, base),
    '00:00:02 A Map of iCe & Ink https://lantern.example/Read/#Ident\n' +
    "00:00:03 The Cartographer's Key https://lantern.example/Read/#IDENT");
  assert.equal(reelLinks([intro], base), '');
  assert.equal(reelLinks([opening], base), '00:00:00 舊燈與紙船 https://lantern.example/Read/#Act-A');
});

test('long English reel: minute and hour transitions at 24 fps use LF only', () => {
  const marks = [
    { id: 's1', title: 'First Light', frame: 1440 },
    { id: 's2', title: 'A Minute Before Midnight', frame: 86_399 },
    { id: 's3', title: 'Midnight', frame: 86_400 },
    { id: 's4', title: 'Postscript II — A Return to the Far Shore', frame: 89_375 },
  ];
  assert.equal(reelLinks(marks, 'https://reel.example:8443/EN/', 24), [
    '00:01:00 First Light https://reel.example:8443/EN/#s1',
    '00:59:59 A Minute Before Midnight https://reel.example:8443/EN/#s2',
    '01:00:00 Midnight https://reel.example:8443/EN/#s3',
    '01:02:03 Postscript II — A Return to the Far Shore https://reel.example:8443/EN/#s4',
  ].join('\n'));
});

test('long Chinese reel: hours do not wrap at 24 or 100 and frame counts are not truncated', () => {
  const marks = [
    { id: '01', title: '遙遠的島嶼', frame: 2_592_000 },
    { id: '02', title: '霧散之後，燈塔裡的最後一封信', frame: 10_803_719 },
    { id: '03', title: '終章', frame: 5_400_000_000 },
  ];
  assert.equal(reelLinks(marks, base), [
    '24:00:00 遙遠的島嶼 https://lantern.example/Read/#01',
    '100:02:03 霧散之後，燈塔裡的最後一封信 https://lantern.example/Read/#02',
    '50000:00:00 終章 https://lantern.example/Read/#03',
  ].join('\n'));
});

test('two chapters in the same second fail explicitly, including at zero and on identical frames', () => {
  for (const frame of [0, 1, 29]) {
    assert.throws(() => reelLinks([opening, { id: 'b', title: 'B', frame }], base),
      /marks\[1\]\.frame: .*collision at 00:00:00/);
  }
  const marks = [opening, { id: 'b', title: 'B', frame: 60 }, { id: 'c', title: 'C', frame: 119 }];
  assert.throws(() => reelLinks(marks, base, 60), /marks\[2\]\.frame: .*collision at 00:00:01/);
});

test('rejects invalid rates, malformed marks, unsafe frames and reversed input without sorting', () => {
  for (const fps of [0, -1, 29.97, '30', null, Infinity, NaN, 2 ** 31]) {
    assert.throws(() => reelLinks([opening], base, fps), /fps/);
  }
  for (const marks of [null, {}, [], [null], [42], [undefined], Array(1)]) {
    assert.throws(() => reelLinks(marks, base), /marks/);
  }
  for (const frame of [-1, 0.5, '0', null, undefined, NaN, Infinity, 2 ** 53]) {
    assert.throws(() => reelLinks([{ ...opening, frame }], base), /frame/);
  }
  const late = { id: 'late', title: 'Late', frame: 90 };
  const reversed = [late, opening];
  assert.throws(() => reelLinks(reversed, base), /marks\[1\]\.frame.*increasing/);
  assert.deepEqual(reversed, [late, opening]);
});

test('rejects unsafe destinations rather than repairing pasted URLs', () => {
  for (const url of [
    null, 42, '', 'http://a.example/', '//a.example/', 'javascript:alert(1)/',
    'https:///a.example/', 'https://a.example', 'https://a.example/file',
    'https://a..example/', 'https://a.example:99999/', 'https://name@a.example/',
    'https://@a.example/', 'https://a.example/?key=1/', 'https://a.example/#old/',
    'https://a.example/\\other/', 'https://a.example/../', 'https://a.example/%2e%2e/',
    'https://a.example/\nnext/', 'https://a.example/ bad/', 'https://a.example/%0D%0A/',
    'https://a.example/%zz/', 'https://a.example/%250a/', 'https://a.example/<tag>/',
    'https://a.example/](https://other.example/)/', 'https://a.example/%2Fother.example/',
  ]) {
    assert.throws(() => reelLinks([opening], url), /base/);
  }
});

test('fragment IDs are unique, non-blank and cannot inject extra delimiters', () => {
  for (const id of [undefined, 12, '', ' ', 'a b', 'a#b', '../a', 'a?b', 'a&b', '%0a', 'a\nb', 'a\u202Eb', '<a>']) {
    assert.throws(() => reelLinks([{ ...opening, id }], base), /marks\[0\]\.id/);
  }
  assert.throws(() => reelLinks([opening, { ...opening, frame: 60 }], base), /duplicate/);
});

test('titles cannot inject additional lines, directional overrides, links or markup', () => {
  for (const title of [
    undefined, null, 8, '', '  ', ' padded', 'padded ', 'A\tB', 'A\rB', 'A\n00:00:01 B',
    'A\u2028B', 'A\u2029B', 'A\0B', 'A\u202EB', 'A\uD800', '<b>Title</b>',
    'Open https://other.example/', '[Open](other)', 'javascript:alert(1)', 'data:text/plain,link',
  ]) {
    assert.throws(() => reelLinks([{ ...opening, title }], base), /marks\[0\]\.title/);
  }
});
