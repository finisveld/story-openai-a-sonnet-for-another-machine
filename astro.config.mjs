import {defineConfig} from 'astro/config';
import {readingAssets} from './scripts/reading-assets.mjs';

export default defineConfig({
  publicDir: await readingAssets(),
  site: 'https://story.finisveld.com',
  server: {host: '127.0.0.1', port: 4397},
  devToolbar: {enabled: false},
  build: {inlineStylesheets: 'always', assets: 'openai-a-sonnet-for-another-machine/_astro'},
  vite: {server: {watch: {ignored: ['**/research/**','**/private/**','**/.renders/**','**/.checks/**','**/.yarn/**']}}}
});
