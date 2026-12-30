import {lstatSync} from 'node:fs';
import {join} from 'node:path';

// root is the project or our private staging directory. Inspect each component
// before descending: lstat on the final name alone follows parent junctions.
// Never realpath/stat a child to decide whether a link target would be OK.
export function localFile(root, name) {
  const parts = name.split('/');
  if (parts.some(part => !/^(?:\.renders|[A-Za-z0-9_-][A-Za-z0-9_.-]*)$/.test(part) || part.endsWith('.'))) {
    throw Error('Unsafe project path');
  }
  let file = root;
  for (const part of parts) {
    const dir = lstatSync(file);
    if (dir.isSymbolicLink() || !dir.isDirectory()) throw Error('Unsafe project directory');
    file = join(file, part);
  }
  const leaf = lstatSync(file);
  if (leaf.isSymbolicLink() || !leaf.isFile()) throw Error('Unsafe project file');
  return file;
}
