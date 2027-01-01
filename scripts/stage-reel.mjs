import {closeSync,constants,copyFileSync,linkSync,openSync,readSync} from 'node:fs';
import {join} from 'node:path';
import {localFile} from './chapter-files.mjs';
const root=join(import.meta.dirname,'..');
export function stageReel(cwd, path, i, sourceRoot=root) {
  // The concat parser sees only generated portable basenames, never JSON.
  const src = localFile(sourceRoot, path);
  const name = `reel-${i}.mp4`;
  const dest = join(cwd, name);
  try {
    linkSync(src, dest);
  } catch (err) {
    if (!['EXDEV', 'EPERM', 'ENOTSUP', 'ENOSYS'].includes(err.code)) throw err;
    copyFileSync(src, dest, constants.COPYFILE_EXCL);
  }
  // Concat auto-detects its sub-inputs. Don't accept a renamed playlist.
  const header = Buffer.alloc(8);
  const fd = openSync(localFile(cwd, name), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    if (readSync(fd, header) !== 8 || header.readUInt32BE() < 16 || header.toString('latin1', 4) !== 'ftyp') {
      throw Error(`Expected an MP4 reel at index ${i}`);
    }
  } finally { closeSync(fd); }
}

