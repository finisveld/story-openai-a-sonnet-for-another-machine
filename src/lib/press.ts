import watcher from './art-arrivals.mjs?raw';
import artHost from './art-host.mjs?raw';
import {readFileSync} from 'node:fs';
export const pressAsset = (name: string) => '/press/' + name;
const ofl = readFileSync('public/press/OFL.txt','utf8');
// Keep library scopes separate while the downloaded edition stays self-contained.
export const library = (source: string, names: string) =>
  "import {"+names+"} from 'data:text/javascript;base64,"+Buffer.from(source).toString('base64')+"';";
export const press = `/* ${ofl} */
@font-face{font-family:Newsroom;src:url(${pressAsset('reader.woff2')}) format('woff2');font-display:swap;font-weight:200 900;unicode-range:U+3000-9FFF,U+F900-FAFF,U+FF00-FFEF}
:root{
  --fibre:url(${pressAsset('paper.webp')});
  --swan-seal-art:url(/openai-a-sonnet-for-another-machine/silk/swan-seal.webp);
  --twilight-art:url(/openai-a-sonnet-for-another-machine/silk/twilight.webp);
  --leaves-art:url(/openai-a-sonnet-for-another-machine/silk/leaves.webp);
}
@media screen and (scripting:enabled) {
  html:not(.recording) main > :not([data-art-ready]) {
    --post-art:none;--academy-art:none;--orchard-art:none;--lake-art:none;
    --twilight-art:none;--leaves-art:none;--swan-seal-art:none
  }
}
`;

export const artCode = [library(watcher, 'watchArt'), artHost].join('\n');
