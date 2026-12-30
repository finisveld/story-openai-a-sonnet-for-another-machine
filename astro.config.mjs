import {defineConfig} from 'astro/config';

export default defineConfig({
  site: 'https://story.finisveld.com',
  server: {host: '127.0.0.1', port: 4397},
  devToolbar: {enabled: false},
  build: {inlineStylesheets: 'always'},
  vite: {server: {watch: {ignored: ['**/research/**','**/private/**','**/.renders/**','**/.checks/**','**/.yarn/**']}}}
});
