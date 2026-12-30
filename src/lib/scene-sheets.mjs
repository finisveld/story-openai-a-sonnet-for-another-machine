// Generate browser modules from a complete, in-memory scene registry.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

const root = '/openai-a-sonnet-for-another-machine/motion/';
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const suffixLength = 12;
// Export names are IdentifierNames, not local bindings. We supply the locals.
const identifier = /^[$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*$/u;

function recordKeys(record, label) {
  if (!record || typeof record !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(record))) {
    throw new TypeError(`${label} must be a plain object`);
  }
  const keys = Reflect.ownKeys(record);
  if (keys.some(key => typeof key !== 'string')) {
    throw new TypeError(`${label} must have only string keys`);
  }
  return keys;
}

function keyLiteral(key) {
  return JSON.stringify(key).replaceAll('<', '\\u003c')
    .replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
}

function makeSheet(slug, keys, registry) {
  // First use determines import order and local names within this sheet only.
  const modules = new Map();
  const rows = [];
  let next = 0;
  for (const key of keys) {
    const { code, mount } = registry.get(key);
    if (!modules.has(code)) modules.set(code, new Map());
    const bindings = modules.get(code);
    if (!bindings.has(mount)) bindings.set(mount, `mount${next++}`);
    rows.push(`  [${keyLiteral(key)}, ${bindings.get(mount)}],`);
  }

  // Standalone modules keep their own scope. Named imports also make a missing
  // export a link error instead of silently putting undefined into the Map.
  const imports = [];
  for (const [code, bindings] of modules) {
    const names = Array.from(bindings, ([name, local]) => `${name} as ${local}`);
    const data = Buffer.from(code, 'utf8').toString('base64');
    imports.push(`import { ${names.join(', ')} } from "data:text/javascript;base64,${data}";`);
  }
  const source = [...imports, 'export default new Map([', ...rows, ']);', ''].join('\n');
  return { file: sheetPath(slug, contentSuffix(source)), keys, source };
}

function contentSuffix(source) {
  // Strings are encoded as UTF-8; Buffer inputs are hashed as-is.
  return createHash('sha256').update(source, 'utf8').digest('hex').slice(0, suffixLength);
}

function sheetPath(slug, suffix) {
  return `${root}${slug}.${suffix}.js`;
}

// Check the original HTML reference, not a URL resolved or decoded by the caller.
export function checkSheetPath(file) {
  const [slug, suffix] = typeof file === 'string' && file.startsWith(root)
    ? file.slice(root.length).split('.', 2) : [];
  if (!slug || !slugPattern.test(slug) || suffix?.length !== suffixLength ||
      !/^[0-9a-f]+$/.test(suffix) || file !== sheetPath(slug, suffix)) {
    const expected = sheetPath('<slug>', `<${suffixLength} lowercase hex digits>`);
    throw new TypeError(`Invalid sheet path: expected ${expected}`);
  }
  return suffix;
}

export function verifySheet(file, source) {
  const suffix = checkSheetPath(file);
  if (typeof source !== 'string' && !Buffer.isBuffer(source)) {
    throw new TypeError('Sheet source must be a string or Buffer');
  }
  if (source.length === 0) throw new Error(`Empty sheet source: ${file}`);
  if (contentSuffix(source) !== suffix) throw new Error(`Sheet hash mismatch: ${file}`);
  return true;
}

export function sceneSheets(scenes, groups) {
  const registry = new Map();
  for (const key of recordKeys(scenes, 'scenes')) {
    const scene = scenes[key];
    const label = `scenes[${JSON.stringify(key)}]`;
    if (!scene || typeof scene !== 'object' || Array.isArray(scene)) {
      throw new TypeError(`${label} must be a scene object`);
    }
    const { code, mount } = scene;
    if (typeof code !== 'string' || !code.trim()) {
      throw new TypeError(`${label}.code must be a non-empty JS source string`);
    }
    if (typeof mount !== 'string' || !identifier.test(mount)) {
      throw new TypeError(`${label}.mount must be an exported identifier`);
    }
    registry.set(key, { code, mount });
  }

  const owners = new Map();
  const chapters = [];
  for (const slug of recordKeys(groups, 'groups')) {
    if (!slugPattern.test(slug)) throw new Error(`Invalid group slug: ${JSON.stringify(slug)}`);
    const list = groups[slug];
    if (!Array.isArray(list)) throw new TypeError(`Group "${slug}" must be an array of scene keys`);
    const keys = [...list];
    for (const [i, key] of keys.entries()) {
      if (typeof key !== 'string') throw new TypeError(`groups["${slug}"][${i}] must be a string key`);
      const label = JSON.stringify(key);
      if (!registry.has(key)) throw new Error(`Unknown scene key ${label} in group "${slug}"`);
      if (owners.has(key)) {
        throw new Error(`Duplicate scene key ${label} in group "${slug}"; already in "${owners.get(key)}"`);
      }
      owners.set(key, slug);
    }
    chapters.push({ slug, keys });
  }
  const missing = [...registry.keys()].filter(key => !owners.has(key));
  if (missing.length) throw new Error(`Missing scene keys: ${JSON.stringify(missing)}`);
  return chapters.map(({ slug, keys }) => makeSheet(slug, keys, registry));
}
