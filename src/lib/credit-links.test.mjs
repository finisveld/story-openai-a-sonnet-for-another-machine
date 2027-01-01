import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewCredits } from './credit-links.mjs';

const origin = 'https://example.invalid';
const author = Object.freeze({ href: `${origin}/@lea`, text: 'Léa Chen' });
const submission = Object.freeze({
  href: `${origin}/work/A%20B?lang=fr&id=7#Slide2`, text: 'Étude 2',
});

test('accepts reordered duplicates, NFC and collapsed whitespace without mutating inputs', () => {
  const web = Object.freeze([author, submission, author]);
  const offline = Object.freeze([
    Object.freeze({ ...author, text: '  Le\u0301a\t\nChen ' }),
    author,
    Object.freeze({ ...submission, text: '\nÉtude\u00a0  2\t' }),
  ]);
  assert.deepEqual(reviewCredits(web, offline), []);
});

test('reports net multiplicities for each original href and normalized label', () => {
  const web = [author, { ...author, text: ' Léa   Chen ' }, author, submission];
  const offline = [submission, author, submission, submission, submission];
  assert.deepEqual(reviewCredits(web, offline), [
    { type: 'missing', ...author, count: 2 },
    { type: 'extra', ...submission, count: 3 },
  ]);
});

test('detects swapped labels even when the href and text lists separately match', () => {
  const a = { ...author, text: submission.text };
  const b = { ...submission, text: author.text };
  assert.deepEqual(reviewCredits([author, submission], [a, b]), [
    { type: 'missing', ...author, count: 1 },
    { type: 'missing', ...submission, count: 1 },
    { type: 'extra', ...a, count: 1 },
    { type: 'extra', ...b, count: 1 },
  ]);
});

test('does not fold text case, language or compatibility characters', () => {
  for (const text of ['étude 2', 'Study 2', 'Étude ２']) {
    const changed = { ...submission, text };
    assert.deepEqual(reviewCredits([submission], [changed]), [
      { type: 'missing', ...submission, count: 1 },
      { type: 'extra', ...changed, count: 1 },
    ]);
  }
});

test('compares original URLs, not URL serialization, decoded IDs or sorted queries', () => {
  for (const [before, after] of [
    [origin, `${origin}/`],
    [origin, 'HTTPS://EXAMPLE.INVALID'],
    [origin, `${origin}:443`],
    [`${origin}/a`, `${origin}/./a`],
    [`${origin}/A`, `${origin}/a`],
    [`${origin}/A`, `${origin}/%41`],
    [`${origin}/é`, `${origin}/e\u0301`],
    [`${origin}/#Work`, `${origin}/#work`],
    [`${origin}/?id=7&lang=fr`, `${origin}/?lang=fr&id=7`],
    [`${origin}/?lang=fr`, `${origin}/?lang=en`],
  ]) {
    const web = { ...author, href: before };
    const offline = { ...author, href: after };
    assert.deepEqual(reviewCredits([web], [offline]), [
      { type: 'missing', ...web, count: 1 },
      { type: 'extra', ...offline, count: 1 },
    ]);
  }
});

test('rejects malformed, non-HTTPS and credential-bearing addresses on both sides', () => {
  const hrefs = [
    '//example.invalid/path', 'http://example.invalid/', 'https:example.invalid',
    'https:/example.invalid/', 'https:///example.invalid/', 'https://',
    'https://guest@example.invalid/', 'https://@example.invalid/', 'https://:@example.invalid/',
    'https://example.invalid:99999/', `${origin}\\path`, `${origin}/bad%ZZ`, null, 42,
  ];
  const rows = hrefs.map(href => ({ ...author, href }));
  assert.deepEqual(reviewCredits(rows, rows), ['web', 'offline'].flatMap(side =>
    hrefs.map((_, index) => ({ type: 'invalid-row', side, index, fields: ['href'] }))));
});

test('rejects raw whitespace and controls before URL can trim, remove or escape them', () => {
  const bad = [
    ` ${origin}`, `${origin}/a b`, `${origin}/?q=\t`, `${origin}/#\n`,
    `${origin}/\u00a0`, `${origin}/\u0000`, `${origin}/\u007f`, `${origin}/\u0085`,
  ];
  const rows = bad.map(href => ({ ...author, href }));
  assert.deepEqual(reviewCredits([submission], [...rows, submission]),
    bad.map((_, index) => ({ type: 'invalid-row', side: 'offline', index, fields: ['href'] })));
});

test('identifies bad fields and sparse rows while still comparing the valid credits', () => {
  const web = [author, null, { ...submission, text: ' \n\t\u00a0' }];
  const offline = [submission, , { ...author, text: 12 }, {}];
  assert.deepEqual(reviewCredits(web, offline), [
    { type: 'invalid-row', side: 'web', index: 1, fields: ['href', 'text'] },
    { type: 'invalid-row', side: 'web', index: 2, fields: ['text'] },
    { type: 'invalid-row', side: 'offline', index: 1, fields: ['href', 'text'] },
    { type: 'invalid-row', side: 'offline', index: 2, fields: ['text'] },
    { type: 'invalid-row', side: 'offline', index: 3, fields: ['href', 'text'] },
    { type: 'missing', ...author, count: 1 },
    { type: 'extra', ...submission, count: 1 },
  ]);
});

test('empty and non-array inputs cannot pass as identical credits', () => {
  assert.deepEqual(reviewCredits([], []), [
    { type: 'no-credits', side: 'web' },
    { type: 'no-credits', side: 'offline' },
  ]);
  assert.deepEqual(reviewCredits([author, author], []), [
    { type: 'no-credits', side: 'offline' },
    { type: 'missing', ...author, count: 2 },
  ]);
  assert.deepEqual(reviewCredits(null, {}), [
    { type: 'invalid-list', side: 'web' },
    { type: 'invalid-list', side: 'offline' },
  ]);
});
