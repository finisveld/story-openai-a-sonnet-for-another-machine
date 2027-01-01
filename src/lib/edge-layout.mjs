// Audit a static file inventory. Never open, rewrite or follow an input path.
const fileLimit = 25 * 1024 * 1024;
const separator = /[/\\\u2044\u2215\u29f5\u29f8]/u;
const device = /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|(?:com|lpt)[1-9])$/i;
const decodeLimit = 8;

function printable(text) {
  return text.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, '');
}

// Decoding is bounded and diagnostic only. No escaped spelling becomes valid.
function decodeForReview(text, problems) {
  if (!text.includes('%')) return text;
  for (let depth = 1; depth <= decodeLimit; depth++) {
    try {
      text = decodeURIComponent(text).normalize('NFKC');
    } catch {
      problems.add(depth === 1 ? 'malformed percent encoding' : 'malformed nested percent encoding');
      return text;
    }
    if (!text.includes('%')) {
      problems.add(depth === 1 ? 'percent encoding' : 'nested percent encoding');
      return text;
    }
  }
  problems.add(`nested percent encoding exceeds ${decodeLimit} layers`);
  return text;
}

function inspectPath(path, directory = false) {
  const problems = new Set();
  const literal = path.split('/');
  const folded = literal.map(part => part.normalize('NFKC'));
  if (folded.some(part => separator.test(part))) problems.add('non-literal or mixed separator');
  const decoded = decodeForReview(folded.join('/'), problems);
  const text = printable(decoded);
  if (text !== decoded) problems.add('control or invisible character');
  if (/[?#]/.test(text)) problems.add('query or fragment marker');

  // Compare aliases against their targets, but keep the original path in issues.
  const segments = text.split(/[?#]/, 1)[0].split(separator);
  const parts = [];
  for (const [i, segment] of segments.entries()) {
    if (!segment) {
      problems.add('empty segment or absolute path');
      continue;
    }
    const name = segment.split(':', 1)[0];
    if (name !== segment) problems.add('colon (Windows alternate data stream or drive)');
    const leftTrimmed = name.trimStart();
    if (leftTrimmed !== name) problems.add('leading space');
    if (leftTrimmed === '.' || leftTrimmed === '..') {
      problems.add('dot segment or traversal');
      if (leftTrimmed === '..') parts.pop();
      continue;
    }
    let end = leftTrimmed.length;
    while (end && /[.\s]/u.test(leftTrimmed[end - 1])) end--;
    if (end !== leftTrimmed.length) problems.add('trailing space or dot (Windows alias)');
    const part = leftTrimmed.slice(0, end);
    if (!part) continue;

    // Windows reserves the stem even before multiple extensions, in any segment.
    const stem = part.split('.', 1)[0].trimEnd();
    if (device.test(stem)) problems.add(`Windows reserved device name: ${stem}`);
    const publicDir = part === '.well-known' && literal[i] === part &&
      (directory || i < segments.length - 1);
    if (part.startsWith('.') && !publicDir) problems.add('hidden path (only .well-known directories allowed)');
    parts.push(part);
  }
  return {
    normalized: parts.join('/').toLowerCase().normalize('NFKC'),
    problem: [...problems].join('; ')
  };
}

// Match specific path components and file types, not whole public directories.
// In particular press kits and _astro bundles are allowed, but not exemptions.
function blockedReason(path) {
  // Check the underlying name for both source.zip and app.js.map.br.
  const bare = path.replace(/(?:\.tar)?\.(?:gz|br|xz|zip|tar|tgz|7z|rar|bak)$|~$/, '');
  const parts = bare.split('/');
  const has = pattern => parts.some(part => pattern.test(part));
  const file = parts.at(-1);

  if (/\.(?:key|pem|ppk|p8|p12|pfx|jks|keystore|kdbx)$/.test(file) ||
      has(/^(?:\.env(?:rc)?|\.ssh|\.aws|\.gnupg|\.npmrc|\.netrc|id_(?:rsa|ed25519|ecdsa|dsa))(?:[._-]|$)/) ||
      has(/^\.?keys?(?:\.(?:json|txt|ya?ml|csv|ini))?$/) || /密钥|私钥|秘钥/.test(path) ||
      has(/(?:^|[._ -])(?:secrets?|credentials?|passwords?|tokens?|key[_ -]?paths?)(?:[._ -]|$)/) ||
      has(/(?:^|[._ -])(?:(?:api|private|access)[_ -]?keys?|service[_ -]?account)(?:[._ -]|$)/)) {
    return 'key or credential path';
  }
  if (/\.(?:mp4|m4v|mov|webm|mkv|avi|mpg|mpeg|mxf|wmv|flv|ogv|3gp|mts|m2ts|m3u8|m4s)$/.test(file)) {
    return 'local video';
  }
  if (file.endsWith('.dat') ||
      has(/(?:^|[._ -])(?:private|personal|memory|(?:private|personal)?continu(?:ation|ity|e))(?:[._ -]|$)/) ||
      has(/(?:^|[._ -])(?:hand[_ -]?(?:off|over)|next[_ -]?(?:session|chat)|session[_ -]?notes?)(?:[._ -]|$)/) ||
      /私人|私密|私有|延续|续接|接续|续写|续聊|交接/.test(path)) {
    return 'private continuation file';
  }
  if (/\.log(?:\.|$)/.test(file) || has(/^\.?logs?$/) ||
      has(/(?:^|[._ -])(?:build|deploy|ci)[._ -]?logs?(?:[._ -]|$)/) || /构建日志/.test(path)) {
    return 'build log';
  }
  if (has(/(?:^|[._ -])(?:assets?|build|web|deploy|files?)?manifests?(?:[._ -]|$)/) ||
      has(/(?:^|[._ -])(?:inventory|file[_ -]?list|checksums?|sha256sums?)(?:[._ -]|$)/) ||
      /^(?:package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/.test(file) || /清单/.test(path)) {
    return 'manifest';
  }
  const sourceName = /^(?:[._]?(?:src|sources?|source[_ -]?(?:files?|assets?)|originals?|raw)|node_modules|\.git|\.svn|\.astro)$/;
  const sourceDir = parts.slice(0, -1).find(part => sourceName.test(part));
  if (sourceDir) return `source directory: ${sourceDir}`;
  if (sourceName.test(file) || /^(?:astro\.config\.|vite\.config\.|tsconfig\.|\.gitignore$)/.test(file) ||
      /\.(?:map|astro|ts|tsx|jsx|vue|svelte|scss|sass|less|md|mdx|tsbuildinfo)$/.test(file) ||
      /\.(?:psd|psb|ai|indd|xcf|fig|sketch|afdesign|raw|dng|cr2|nef|arw)$/.test(file) ||
      /\.(?:blend|aep|aepx|prproj|fcpxml|fcpbundle|drp|dra|kdenlive)$/.test(file) ||
      /\.(?:f32|ffmetadata|reels\.json|wav)$/.test(file) ||
      /源档|源文件|源码|源代码|工程文件/.test(path)) {
    return 'source file';
  }
}

function readExclusiveRoot(options, report) {
  if (!options || typeof options !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(options))) {
    report('options', 'expected a plain object with optional boolean exclusiveRoot');
    return false;
  }
  for (const key of Reflect.ownKeys(options)) {
    if (key !== 'exclusiveRoot') report('options', `unknown option: ${String(key)}`);
  }
  const flag = Object.getOwnPropertyDescriptor(options, 'exclusiveRoot');
  if (flag && typeof flag.value !== 'boolean') report('options', 'exclusiveRoot must be a boolean');
  return flag?.value === true;
}

// Keep the single /slug/ contract by default. Exclusive deployments can also
// specify a nested base. Four readers may have four matching manuscript pages.
export function auditPayload(files, base, options = {}) {
  const issues = [];
  const report = (path, reason) => issues.push({ path, reason });
  const exclusiveRoot = readExclusiveRoot(options, report);
  const shape = exclusiveRoot ? /^\/(?:[^/]+\/)+$/ : /^\/[^/]+\/$/;
  const root = typeof base === 'string' && shape.test(base)
    ? inspectPath(base.slice(1, -1), true) : null;
  // Strip only the leading slash. Keep the exact spelling and directory boundary.
  const prefix = root && !root.problem ? base.slice(1) : null;
  if (!prefix) {
    const detail = root ? `: ${root.problem}` : '';
    const format = exclusiveRoot ? '/slug/ or /parent/slug/' : '/slug/';
    report('base', `expected a literal ${format} base${detail}`);
  }
  if (!Array.isArray(files)) {
    report('files', 'expected an array');
    return { totalBytes: 0, largest: null, issues };
  }

  let totalBytes = 0;
  let largest = null;
  const seen = new Map();
  const pages = new Set();
  const manuscripts = new Set();
  let hasRoot = false;
  for (const [i, entry] of files.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      report(`files[${i}]`, 'expected a file object');
      continue;
    }
    const { path, size } = entry;
    const label = typeof path === 'string' && path ? path : `files[${i}]`;
    // Count every known byte, including duplicates and files rejected by policy.
    if (!Number.isSafeInteger(size) || size < 0) {
      report(label, 'size must be a non-negative safe integer');
    } else {
      if (size === 0) report(label, 'zero-byte file');
      if (size > fileLimit) report(label, 'file exceeds 25 MiB');
      if (!largest || size > largest.size) largest = { path: label, size };
      if (totalBytes !== null) {
        if (size > Number.MAX_SAFE_INTEGER - totalBytes) {
          report(label, 'totalBytes overflow: sum exceeds the safe integer range');
          totalBytes = null;
        } else {
          totalBytes += size;
        }
      }
    }

    if (typeof path !== 'string' || !path) {
      report(label, 'expected a non-empty POSIX relative path');
      continue;
    }
    const { normalized, problem } = inspectPath(path);
    if (problem) report(path, `invalid POSIX relative path: ${problem}`);
    const reason = blockedReason(normalized);
    if (reason) report(path, reason);

    // Uppercasing after lowercasing also groups e.g. Straße and STRASSE.
    const key = normalized.toUpperCase().normalize('NFKC');
    if (seen.has(key)) {
      const first = seen.get(key);
      report(path, first === path ? 'duplicate path' : `case or normalization collision with ${first}`);
    } else {
      seen.set(key, path);
    }
    if (problem || reason || !prefix) continue;
    if (!path.startsWith(prefix)) {
      if (exclusiveRoot) report(path, `outside story root ${base}`);
    } else if (path.endsWith('/index.html')) {
      if (path.endsWith('/manuscript/index.html')) {
        manuscripts.add(path.replace(/manuscript\/index\.html$/, 'index.html'));
        continue;
      }
      pages.add(key);
      if (path === `${prefix}index.html`) hasRoot = true;
    }
  }
  if (prefix) {
    if (manuscripts.size) {
      if (manuscripts.size !== 4) report(prefix, 'expected one manuscript per edition');
      for (const reader of manuscripts) {
        if (!pages.has(reader.toUpperCase().normalize('NFKC'))) report(reader, 'manuscript without reader');
      }
    }
    if (!hasRoot) report(`${prefix}index.html`, 'missing base index.html');
    if (pages.size !== 4) report(prefix, `expected 4 distinct index.html files, found ${pages.size}`);
  }
  return { totalBytes, largest, issues };
}
