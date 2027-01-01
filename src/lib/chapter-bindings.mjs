import {checkSheetPath, verifySheet} from './scene-sheets.mjs';

// The hosted reader fetches one module per nearby chapter. The portable
// reader needs synchronous mounts even when its first frame is chapter nine.
const begin = '/* chapter imports */';
const end = '/* end chapter imports */';
const binding = 'const __pressGroups = ';

function moduleURL(source) {
  return 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
}

export function chapterBindings(groups, loader) {
  const manifest = groups.map(({file,keys}) => ({file,keys}));
  return [
    begin,
    binding + JSON.stringify(manifest).replaceAll('<','\\u003c') + ';',
    "import {watchChapters} from '" + moduleURL(loader) + "';",
    'const __pressStart = (roots, attach) => watchChapters(roots, __pressGroups,',
    '  file => import(file).then(module => module.default), attach,',
    "  (error, file) => console.warn('Could not load scene controls', file, error));",
    end
  ].join('\n');
}

export function bindPortableChapters(html, readSheet) {
  const first = html.indexOf(begin);
  const last = html.indexOf(end);
  if (first === -1 || last < first || html.indexOf(begin, first + 1) !== -1 ||
      html.indexOf(end, last + 1) !== -1) throw Error('Expected a single chapter manifest');
  const line = html.slice(first + begin.length + 1, last).split('\n', 1)[0];
  if (!line.startsWith(binding) || !line.endsWith(';')) throw Error('Missing chapter entries');
  const groups = JSON.parse(line.slice(binding.length,-1));
  if (!Array.isArray(groups) || groups.length !== 9) throw Error('Expected nine chapter modules');
  const files = new Set();
  const seen = new Set();
  for (const {file, keys} of groups) {
    checkSheetPath(file);
    if (files.has(file)) throw Error('Duplicate chapter file');
    files.add(file);
    if (!Array.isArray(keys)) throw Error('Missing scene keys');
    for (const key of keys) {
      if (typeof key !== 'string' || seen.has(key)) throw Error('Invalid or duplicate scene key');
      seen.add(key);
    }
  }
  const imports = groups.map(({file}, i) => {
    const source = readSheet(file);
    verifySheet(file,source);
    return "import __chapter" + i + " from '" + moduleURL(source) + "';";
  });
  const entries = groups.map((_, i) => '...__chapter' + i).join(',');
  const install = 'const __pressStart = (roots, attach) => attach(roots, new Map([' + entries + ']));';
  return html.slice(0, first) + imports.join('\n') + '\n' + install + html.slice(last + end.length);
}
