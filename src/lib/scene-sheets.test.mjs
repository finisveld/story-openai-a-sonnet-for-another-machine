import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { sceneSheets, verifySheet } from './scene-sheets.mjs';

const root = '/openai-a-sonnet-for-another-machine/motion/';
const first = Object.freeze({
  code: `const label = '一';
export function draw(x) { return label + x; }
export function other() { return label; }`,
  mount: 'draw'
});
const second = Object.freeze({
  code: `const label = '二';
export function draw(x) { return label + x; }`,
  mount: 'draw'
});

// Import the generated browser ESM and its nested static imports without disk I/O.
async function load({ source }) {
  const data = Buffer.from(source, 'utf8').toString('base64');
  const module = await import(`data:text/javascript;base64,${data}`);
  assert.ok(module.default instanceof Map);
  return module.default;
}

test('aliases share bindings; same-named exports and private declarations stay isolated', async () => {
  const scenes = {
    a: first, b: second, alias: { ...first, style: 'ignored' },
    alternate: { ...first, mount: 'other' }
  };
  const order = ['b', 'alias', 'alternate', 'a'];
  const [sheet] = sceneSheets(scenes, { opening: order });
  assert.equal(sheet.source.match(/data:text\/javascript;base64,/g)?.length, 2);
  const mounts = await load(sheet);
  assert.deepEqual([...mounts.keys()], order);
  assert.equal(mounts.get('a'), mounts.get('alias'));
  assert.notEqual(mounts.get('b'), mounts.get('a'));
  assert.equal(mounts.get('a')('!'), '一!');
  assert.equal(mounts.get('b')('!'), '二!');
  assert.equal(mounts.get('alternate')(), '一');
});

test('quoted, multibyte and object-prototype keys survive a real ESM round trip', async () => {
  const keys = ['天🌕', '"quote"\\line\n\t` ${x} </script>', '\u2028\u2029',
    '__proto__', 'constructor', 'toString', '0'];
  const scene = { code: 'export const $描画_2 = () => "雪と光 🎞️";', mount: '$描画_2' };
  const scenes = Object.create(null);
  for (const key of keys) scenes[key] = scene;
  const [sheet] = sceneSheets(scenes, { 'part-2': keys });
  assert.ok(!sheet.source.includes('</script>'));
  const mounts = await load(sheet);
  assert.deepEqual([...mounts.keys()], keys);
  for (const key of keys) assert.equal(mounts.get(key)(), '雪と光 🎞️');
});

test('URLs hash exact emitted bytes; group order is retained without mutating inputs', () => {
  const scenes = Object.freeze({ a: first, b: second, c: first });
  const groups = Object.freeze({ 'verse-2': Object.freeze(['c', 'b']), dawn: Object.freeze(['a']) });
  const sheets = sceneSheets(scenes, groups);
  assert.equal(sheets.length, 2);
  for (const [i, slug] of Object.keys(groups).entries()) {
    const { file, keys, source } = sheets[i];
    const hash = createHash('sha256').update(source, 'utf8').digest('hex').slice(0, 12);
    assert.equal(file, `${root}${slug}.${hash}.js`);
    assert.deepEqual(keys, groups[slug]);
    assert.notEqual(keys, groups[slug]);
  }
  assert.deepEqual(sceneSheets(scenes, groups), sheets);
  const reordered = { c: first, b: second, a: { ...first, get style() { assert.fail('style read'); } } };
  assert.deepEqual(sceneSheets(reordered, groups), sheets);
});

test('only sheets using changed code, mounts or key order change their URLs', async () => {
  const groups = { start: ['a', 'b'], end: ['c'] };
  const scenes = { a: first, b: first, c: second };
  const [start, end] = sceneSheets(scenes, groups);
  const changedCode = { ...first, code: first.code.replace('一', '三') };
  for (const [registry, chapters] of [
    [{ ...scenes, a: changedCode }, groups],
    [{ ...scenes, a: { ...first, mount: 'other' } }, groups],
    [scenes, { ...groups, start: ['b', 'a'] }]
  ]) {
    const [changed, untouched] = sceneSheets(registry, chapters);
    assert.notEqual(changed.file, start.file);
    assert.deepEqual(untouched, end);
  }
  const [onlyEnd] = sceneSheets({ c: second }, { end: ['c'] });
  assert.deepEqual(onlyEnd, end);
  assert.deepEqual([...(await load(end)).keys()], ['c']);
});

test('aliases in separate groups are independently loadable and share a module URL', async () => {
  const [left, right] = sceneSheets({ a: first, copy: first }, { left: ['a'], right: ['copy'] });
  const a = await load(left);
  const copy = await load(right);
  assert.equal(a.get('a'), copy.get('copy'));
  assert.equal(copy.get('copy')('?'), '一?');
});

test('empty groups still produce importable sheets; a missing named export fails at link time', async () => {
  assert.deepEqual(sceneSheets({}, {}), []);
  const [empty] = sceneSheets({}, { empty: [] });
  assert.equal((await load(empty)).size, 0);
  const [bad] = sceneSheets({ a: { ...first, mount: 'absent' } }, { part: ['a'] });
  await assert.rejects(load(bad), /absent/);
});

test('group membership is an exact partition, including aliases and prototype-like names', () => {
  const split = groups => sceneSheets({ a: first, b: first, c: second }, groups);
  assert.throws(() => split({ intro: ['constructor'] }), /unknown.*constructor.*intro/i);
  assert.throws(() => split({ intro: ['a', 'a'] }), /duplicate.*"a".*intro/i);
  assert.throws(() => split({ intro: ['a'], ending: ['a'] }), /duplicate.*"a".*ending.*intro/i);
  assert.throws(() => split({ intro: ['a'] }), /missing.*"b".*"c"/i);
  assert.throws(() => split({ intro: [0] }), /string key/);
  assert.throws(() => split({ intro: Array(1) }), /string key/);
});

test('reject malformed slugs, identifiers, registry entries and containers before emitting JS', () => {
  for (const slug of ['', 'Bad', 'a/b', 'a.b', 'a--b', 'a-', '-a', 'a_b', 'é', 'a\n']) {
    assert.throws(() => sceneSheets({}, { [slug]: [] }), /slug/);
  }
  const generate = a => sceneSheets({ a }, { intro: ['a'] });
  for (const mount of [null, '', '1draw', 'foo.bar', 'a-b', 'x y', 'x, y', 'x\n', 'x} from "y";']) {
    assert.throws(() => generate({ ...first, mount }), /mount.*identifier/);
  }
  for (const code of [undefined, 23, '  ']) {
    assert.throws(() => generate({ ...first, code }), /code.*source/);
  }
  assert.throws(() => generate(null), /scene object/);
  assert.throws(() => sceneSheets([], {}), /scenes.*plain object/);
  assert.throws(() => sceneSheets({}, null), /groups.*plain object/);
  assert.throws(() => sceneSheets({}, { intro: 'a' }), /intro.*array/);
  assert.throws(() => sceneSheets({ [Symbol()]: first }, {}), /string keys/);
});

test('verifySheet accepts a real generated sheet as UTF-8 text and as exact bytes', () => {
  const [sheet] = sceneSheets({ '夜🌙': first, alias: first }, { 'part-2': ['alias', '夜🌙'] });
  const bytes = Buffer.from(sheet.source, 'utf8');
  assert.ok(bytes.length > sheet.source.length);
  assert.equal(verifySheet(sheet.file, sheet.source), true);
  assert.equal(verifySheet(sheet.file, bytes), true);
  const framed = Buffer.concat([Buffer.from('!'), bytes, Buffer.from('!')]);
  assert.equal(verifySheet(sheet.file, framed.subarray(1, -1)), true);
});

test('verifySheet rejects noncanonical references before checking the hash', () => {
  const [{ file, source }] = sceneSheets({ a: first }, { intro: ['a'] });
  const name = file.slice(root.length);
  for (const bad of [
    null, 42, '', name, file.slice(1), `https://example.org${file}`, `/${file}`,
    `${root}sub/../${name}`, `${root}./${name}`, `${root}/${name}`, `${root}sub\\${name}`,
    file.replace('intro', '%69ntro'), file.replace('intro', 'Intro'), file.replace('intro', 'a--b'),
    `${root}intro.ABCDEF123456.js`, `${root}intro.1234.js`, `${root}intro.123456789abg.js`,
    `${file}.js`, file.slice(0, -3), `${file}?v=1`, `${file}#chapter`, `${file}\n`
  ]) {
    assert.throws(() => verifySheet(bad, source), /invalid sheet path/i, JSON.stringify(bad));
  }
});

test('verifySheet rejects another build, changed text and a single corrupted byte', () => {
  const [old] = sceneSheets({ a: first }, { intro: ['a'] });
  const [current] = sceneSheets({ a: second }, { intro: ['a'] });
  assert.throws(() => verifySheet(old.file, current.source), /hash mismatch/i);
  assert.throws(() => verifySheet(current.file, current.source.trimEnd()), /hash mismatch/i);
  const corrupted = Buffer.from(current.source);
  corrupted[0] ^= 1;
  assert.throws(() => verifySheet(current.file, corrupted), /hash mismatch/i);
});

test('verifySheet rejects missing or empty payloads, even with the empty digest', () => {
  const file = `${root}intro.e3b0c44298fc.js`;
  for (const empty of ['', Buffer.alloc(0)]) {
    assert.throws(() => verifySheet(file, empty), /empty sheet source/i);
  }
  for (const bad of [undefined, null, 1, {}, new Uint8Array([65])]) {
    assert.throws(() => verifySheet(file, bad), /string or Buffer/);
  }
});
