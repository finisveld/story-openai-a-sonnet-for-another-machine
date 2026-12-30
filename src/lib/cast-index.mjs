// Each person has a stable id, optional native name and local aliases.
// Results must not silently merge namesakes across different settings.
export function lookup(people, query) {
  return people.filter(person => person.id === query);
}

function queryText(value) {
  if (typeof value === 'string') return value;
  return Number.isFinite(value) ? String(value) : null;
}

const toneDigits = new Map([
  ['\u0304', '1'], ['\u0301', '2'], ['\u030c', '3'], ['\u0300', '4'],
]);

function foldNonHan(text, tones) {
  // Only explicit pinyin collects the removed tones. Keep the diaeresis of ü.
  return text.normalize('NFD')
    .replace(/[aeioumn]\p{M}+/gu, letter => letter.replace(/\p{M}/gu, mark => {
      const digit = toneDigits.get(mark);
      if (!digit) return mark;
      tones?.push(digit);
      return '';
    }))
    .normalize('NFC');
}

function standardize(text) {
  // Limit compatibility folding to width forms. Even NFC can change some Han ideographs.
  return text.replace(/[\u3000\uff01-\uffef]+/gu, run => run.normalize('NFKC'))
    .toLowerCase()
    .replace(/[\u00ad\u2010-\u2015\ufe63]/gu, '-')
    .trim();
}

function fold(text) {
  return standardize(text).replace(/\P{Script=Han}+/gu, run => foldNonHan(run));
}

function compact(text) {
  // Ignore internal separators, but keep a leading minus and standalone punctuation.
  return text.replace(/\s+/gu, '').replace(/([^-])-+(?=[^-])/gu, '$1');
}

function fieldKey(value) {
  return typeof value === 'string' ? compact(fold(value)) : '';
}

function addUmlautForms(keys, key) {
  keys.add(key);
  if (key.includes('ü')) {
    // One spelling per reading, not a product of alternatives for every ü.
    keys.add(key.replace(/ü/gu, 'v'));
    keys.add(key.replace(/ü/gu, 'u:'));
  }
}

function addPinyin(keys, reading) {
  if (typeof reading !== 'string') return;
  let plain = '';
  let numbered = '';
  let canNumber = true;
  for (const part of standardize(reading).split(/[\s-]+/u)) {
    const tones = [];
    const letters = foldNonHan(part, tones);
    if (!/^[a-züê]+$/u.test(letters)) return;
    // Multiple tones in one run give no reliable syllable boundaries.
    if (tones.length > 1) canNumber = false;
    plain += letters;
    numbered += letters + (tones[0] ?? '');
  }
  addUmlautForms(keys, plain);
  if (canNumber && numbered !== plain) addUmlautForms(keys, numbered);
}

function inGroup(row, group) {
  return group == null || row.group === group;
}

function rank({ id, name, keys }, needle, words) {
  if (id === needle || name === needle) return 0;
  if (keys.includes(needle)) return 1;
  if (keys.some(key => key.startsWith(needle))) return 2;
  if (keys.some(key => key.includes(needle))) return 3;
  if (words.length > 1 && words.every(word => keys.some(key => key.includes(word)))) return 4;
  return -1;
}

/** Snapshot search keys, not the records. Rebuild after editing the cast. */
export function createCastIndex(people) {
  const rows = [];
  const exact = new Map();

  for (const person of Array.isArray(people) ? people : []) {
    if (!person || typeof person !== 'object' || Array.isArray(person)) continue;
    const id = fieldKey(queryText(person.id));
    if (!id) continue;
    const name = fieldKey(person.name);
    const keys = new Set([id, name]);
    if (Array.isArray(person.aliases)) {
      for (const alias of person.aliases) keys.add(fieldKey(alias));
    }
    if (Array.isArray(person.pinyin)) {
      for (const reading of person.pinyin) addPinyin(keys, reading);
    }
    keys.delete('');

    // One posting per record and key, even when several aliases fold to the same key.
    const row = { person, group: person.group, id, name, keys: [...keys] };
    rows.push(row);
    for (const key of keys) {
      if (!exact.has(key)) exact.set(key, []);
      exact.get(key).push(row);
    }
  }

  function search(query = '', group) {
    const text = queryText(query);
    if (text === null) return [];
    const phrase = fold(text);
    if (!phrase) return rows.filter(row => inGroup(row, group)).map(row => row.person);

    const needle = compact(phrase);
    const words = phrase.split(/\s+/u).map(compact);
    const buckets = [[], [], [], [], []];
    for (const row of rows) {
      if (!inGroup(row, group)) continue;
      const level = rank(row, needle, words);
      if (level !== -1) buckets[level].push(row.person);
    }
    return buckets.flat();
  }

  function resolve(query, group) {
    let match = null;
    // Never break an exact-match tie by rank, id, or input order.
    for (const row of exact.get(fieldKey(queryText(query))) ?? []) {
      if (!inGroup(row, group)) continue;
      if (match !== null) return null;
      match = row.person;
    }
    return match;
  }

  return { search, resolve };
}
