import test from 'node:test';
import assert from 'node:assert/strict';
import { createCastIndex, lookup } from './cast-index.mjs';

const cast = Object.freeze([
  { id: '01', name: '潮砂', aliases: ['Island'], group: '港' },
  { id: '02', name: '向浦', aliases: ['Lán', 'LAN', 'Lantern'], group: '桥' },
  { id: '03', name: 'Lán Qiū', aliases: [], group: '港' },
  { id: '04', name: 'LǍN', aliases: ['lan'], group: '港' },
  { id: 'lan', name: '晴锚', aliases: [], group: '港' },
  { id: '06', name: '枝舟', aliases: ['Lan-shēng'], group: '桥' },
].map(person => {
  Object.freeze(person.aliases);
  return Object.freeze(person);
}));

test("Exact primary names and IDs tie ahead of aliases, prefixes and substrings with stable unique results", () => {
  const { search, resolve } = createCastIndex(cast);
  assert.deepEqual(search('ＬＡＮ').map(p => p.id), ['04', 'lan', '02', '03', '06', '01']);
  assert.deepEqual(search('lan', '桥'), [cast[1], cast[5]]);
  assert.equal(resolve('lan', '桥'), cast[1]); // 重复别名不是多个候选
  assert.equal(resolve('lan', '港'), null);
  assert.equal(resolve('lan'), null);
  assert.equal(resolve('Isla'), null);
  assert.equal(resolve('sland'), null);
  assert.equal(resolve('不存在'), null);
  assert.deepEqual(lookup(cast, 'lan'), [cast[4]]);
  assert.deepEqual(lookup(cast, 'LAN'), []);
});

test("Empty search returns a fresh array in original order and an empty string cannot identify a person", () => {
  const { search, resolve } = createCastIndex(cast);
  const results = search(' \n　\t');
  assert.deepEqual(results, cast);
  assert.notEqual(results, cast);
  assert.equal(results[1], cast[1]);
  results.reverse();
  assert.deepEqual(search(), cast);
  assert.deepEqual(search('', '桥'), [cast[1], cast[5]]);
  assert.deepEqual(search('', '未收录'), []);
  assert.equal(resolve('　'), null);
  assert.equal(createCastIndex([cast[0]]).resolve(''), null);
});

test("Duplicate names, shared aliases and name or ID conflicts cannot be resolved by sort order", () => {
  const a = { id: 'left', name: '雾葵', aliases: ['槐灯', '青梭'], group: '序' };
  const b = { id: 'right', name: '雾葵', aliases: ['槐灯'], group: '终' };
  const c = { id: 'bow', name: '青梭', aliases: ['right'], group: '序' };
  const { search, resolve } = createCastIndex([a, b, c]);
  for (const q of ['雾葵', '槐灯']) {
    assert.deepEqual(search(q), [a, b]);
    assert.equal(resolve(q), null);
    assert.equal(resolve(q, '序'), a);
    assert.equal(resolve(q, '终'), b);
    assert.equal(resolve(q, '别章'), null);
  }
  assert.deepEqual(search('青梭', '序'), [c, a]);
  assert.equal(resolve('青梭', '序'), null);
  assert.equal(resolve('right'), null);
  assert.equal(resolve('right', '终'), b);
  assert.equal(createCastIndex([a, { ...b, id: a.id }]).resolve('left'), null);
});

test("Pinyin tolerates mixed tones, combining marks, width, case and hyphens while keeping ü distinct from u", () => {
  const a = { id: 'm-7', name: '渚萤', aliases: ['Zhǔ-Yíng', 'Lǜ', 'Qīng枫'], group: '一' };
  const b = { id: 'm-8', name: '路砚', aliases: ['Lú'], group: '二' };
  const { resolve } = createCastIndex([a, b]);
  for (const q of ['zhuying', 'ｚＨｕ　ＹＩＮＧ', 'ZHU\u030c‑YI\u0301NG', 'Zhu－Ying', 'Ｍ７', 'qing 枫']) {
    assert.equal(resolve(q), a, q);
  }
  assert.equal(resolve('lü'), a);
  assert.equal(resolve('LU'), b);
  assert.equal(resolve('zhu'), null);
  assert.equal(resolve('qingfeng'), null); // 不自动把汉字转拼音
});

test("Multiword queries span fields in any order without creating exact matches across field boundaries", () => {
  const a = { id: 'west-42', name: '雾梭', aliases: ['Azure', '月翼'], group: '南章' };
  const b = { id: 'east-9', name: '雾Ａｚｕｒｅ', aliases: [], group: '南章' };
  const c = { id: 'east-1', name: '翎', aliases: ['Azure'], group: '南章' };
  const { search, resolve } = createCastIndex([a, b, c]);
  assert.deepEqual(search('雾　azure'), [b, a]);
  assert.equal(resolve('雾 azure'), b);
  assert.deepEqual(search('azure\t雾'), [a, b]);
  assert.deepEqual(search(' WEST　月  雾 AZU \n'), [a]);
  assert.equal(resolve('west 月 雾 azu'), null);
  assert.deepEqual(search('雾梭azure'), []);
  assert.deepEqual(search('雾 南章'), []);
});

test("Preserve Han text and non-pinyin marks including extended characters, kana and emoji", () => {
  const names = ['后', '後', '发', '發', '髮', '神', '\ufa19', '𠮷', '吉', '中', '㊥', 'カ', 'ガ', '🪶岬'];
  const people = names.map((name, i) => ({ id: `glyph-${i}`, name, aliases: [], group: '字' }));
  const { search, resolve } = createCastIndex(people);
  for (const person of people) {
    assert.deepEqual(search(person.name), [person]);
    assert.equal(resolve(person.name), person);
  }
  assert.equal(resolve('ｶﾞ').name, 'ガ');
  assert.equal(resolve('カ\u3099').name, 'ガ');
  assert.equal(search('🪶')[0].name, '🪶岬');
});

test("Special characters match literally without interpreting regular expressions or object properties", () => {
  const a = { id: '__proto__', name: '<灯&枝>', aliases: ['.*', '[', 'C++', '\\', '(a|b)', 'constructor', 'toString', '$&', '-'] };
  const b = { id: 'ordinary', name: 'CC', aliases: ['a', 'b'] };
  const { search, resolve } = createCastIndex([a, b]);
  for (const q of [a.id, a.name, ...a.aliases]) {
    assert.deepEqual(search(q), [a]);
    assert.equal(resolve(q), a);
  }
  assert.deepEqual(search('[abc]*'), []);
});

test("Unexpected queries never coerce objects or expose the full table", () => {
  const notText = { toString() { throw new Error('not text'); } };
  const a = { id: 0, name: false, aliases: [null, 17, notText, '星杓'], group: 0 };
  const b = { id: 'solo', aliases: '非数组', group: '0' };
  const { search, resolve } = createCastIndex([null, [], false, {}, { id: notText }, { id: '　' }, a, b]);
  assert.deepEqual(search(''), [a, b]);
  assert.deepEqual(search('', 0), [a]);
  assert.deepEqual(search('非数组'), []);
  assert.equal(resolve('星杓'), a);
  assert.equal(resolve(0), a);
  assert.equal(resolve('17'), null);
  for (const q of [null, notText, ['solo'], Symbol('solo'), false, NaN, Infinity]) {
    assert.deepEqual(search(q), []);
    assert.equal(resolve(q), null);
  }
  assert.deepEqual(createCastIndex(null).search(''), []);
  assert.equal(createCastIndex({}).resolve('solo'), null);
});

test("Explicit pinyin adds numbered and toneless aliases to bilingual searches while preserving ordinary u", () => {
  const jade = Object.freeze({
    id: 'jade', name: '绿月', group: '汀', aliases: Object.freeze(['Emerald Moon']),
    pinyin: Object.freeze(['Lǜ Yuè', 'Qīng Míng', 'NU\u0308\u030c']),
  });
  const road = { id: 'road', name: '路月', group: '汀', aliases: ['Road Moon'], pinyin: ['Lù-Yuè'] };
  const { search, resolve } = createCastIndex([jade, road]);
  for (const q of ['lü4yue4', 'ＬＶ４　ＹＵＥ４', 'lu:4-yue4', 'lü yuè', 'lvyue', 'lu:yue',
    'qing1ming2', 'nü3', 'nv3', 'nu:3']) {
    assert.deepEqual(search(q), [jade], q);
    assert.equal(resolve(q), jade, q);
  }
  assert.deepEqual(search('lv4'), [jade]);
  assert.equal(resolve('lv4'), null); // 只命中完整读音的前缀
  assert.deepEqual(search('lu4'), [road]);
  assert.deepEqual(search('lv3'), []);
  assert.deepEqual(search('月 MOON lv4'), [jade]);
  assert.deepEqual(search('绿 Emerald yue4'), [jade]);
  assert.deepEqual(search('路 Emerald yue4'), []);
  assert.equal(resolve('绿 Emerald yue4'), null);
});

test("Group homophones, tone variants and literal ID conflicts and rank exact IDs ahead of numeric pinyin", () => {
  const a = { id: 'moon', name: '月', pinyin: ['Yuè', 'YUE\u0300'], group: '夜' };
  const b = { id: 'stone', name: '玥', pinyin: ['Yuè'], group: '昼' };
  const c = { id: 'vow', name: '约', pinyin: ['Yuē'], group: '昼' };
  const tag = { id: 'yue4', name: '灯号', group: '档' };
  const { search, resolve } = createCastIndex([a, c, tag, b]);
  assert.deepEqual(search('yue4'), [tag, a, b]);
  assert.deepEqual(search('yue'), [a, c, b, tag]);
  assert.deepEqual(search('yue2'), []);
  assert.equal(resolve('yue4'), null);
  assert.equal(createCastIndex([a, tag]).resolve('yue4'), null);
  assert.equal(resolve('yue4', '夜'), a);
  assert.equal(resolve('yue4', '档'), tag);
  assert.equal(resolve('yuè', '昼'), null); // 原有带调查询仍按无调比较
  assert.equal(resolve('yue1', '昼'), c);
  assert.equal(resolve('yue4', '昼'), b);
});

test("Consecutive tones imply no syllable boundaries and separate readings cannot form one exact alias", () => {
  const joined = { id: 'joined', pinyin: ['Lǜyuè'] };
  const separate = { id: 'separate', pinyin: ['Lǜ', 'Yuè'] };
  const split = { id: 'split', pinyin: ['Lǜ‑Yuè'] };
  const { search, resolve } = createCastIndex([joined, separate, split]);
  assert.deepEqual(search('lvyue'), [joined, split]);
  assert.deepEqual(search('lv4yue4'), [split]);
  assert.deepEqual(search('lv4 yue4'), [split, separate]);
  assert.equal(resolve('lv4 yue4'), split);
  assert.equal(resolve('lvyue4'), null);
  assert.equal(resolve('lu:4'), separate);
  assert.equal(resolve('lv'), separate);
});

test("Preserve digits in IDs, names, aliases and queries without guessing readings for English or invalid pinyin", () => {
  const numbered = { id: 'Pilot4', name: 'Deck3', aliases: ['Lane2', 'Lǜ', 'Café', 'Vega', 'yue'], pinyin: 'Yuè' };
  const plain = { id: 'Pilot', name: 'Deck', aliases: ['Lane'], pinyin: [null, 17, {}, '', '甲Yuè', 'mǎ3'] };
  const { search, resolve } = createCastIndex([numbered, plain]);
  for (const [word, digit] of [['pilot', '4'], ['deck', '3'], ['lane', '2']]) {
    assert.deepEqual(search(word + digit), [numbered]);
    assert.equal(resolve(word + digit), numbered);
    assert.deepEqual(search(word), [plain, numbered]); // 仍可按前缀找到编号
    assert.equal(resolve(word), plain);
    assert.equal(createCastIndex([numbered]).resolve(word), null);
  }
  for (const q of ['pilot1', 'yue4', 'lv', 'lv4', 'lu:4', 'cafe2', 'üega', 'u:ega', 'ma3']) {
    assert.deepEqual(search(q), [], q);
    assert.equal(resolve(q), null, q);
  }
  assert.equal(resolve('lü'), numbered);
});
