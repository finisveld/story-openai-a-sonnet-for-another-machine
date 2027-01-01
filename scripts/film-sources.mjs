// Bind each verified portable to the exact source mode of this build.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { digest } from './studio-clock.mjs';

const [site, folder] = process.argv.slice(2);
const manifest = resolve(site, 'openai-a-sonnet-for-another-machine/assets/index.json');
const images = JSON.parse(readFileSync(manifest));
if (!images.length) throw Error('Expected a source manifest');
const preview = images.some((item) => !!item.previewSha256);
if (!preview)
  execFileSync('python', ['scripts/sources.py', 'verify'], { stdio: 'inherit', windowsHide: true });
const pages = {};
for (const name of ['sonnet-reader', 'sonnet-reader-en', 'sonnet-short', 'sonnet-short-en']) {
  pages[name] = digest(readFileSync(resolve(folder, name + '.html')));
}
writeFileSync(resolve(folder, 'picture-sources.json'), JSON.stringify({ preview, pages }, null, 2) + '\n');
console.log(preview ? 'Preview plates only. Master export is disabled.' : 'Production sources verified.');
