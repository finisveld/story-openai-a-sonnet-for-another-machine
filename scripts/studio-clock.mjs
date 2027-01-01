import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const digest = html => createHash('sha256').update(html).digest('hex');

// Chrome and Electron can choose different metrics for line-height: normal.
// Preserve the single-line caption boxes that determine the director's scroll route.
const captions = ['#heard .thread-stage.tied figcaption', '#two-desks .relay-seals figcaption'];

export async function studioClock(page, path, capture=true) {
  const source = capture && digest(readFileSync(path));
  const errors = [];
  page.on('pageerror', error => errors.push(error.name));
  await page.goto(pathToFileURL(path).href+'?studio');
  await page.waitForFunction(()=>!!window.sonnetDirectorFrame,null,{timeout:5000});
  const result = await page.evaluate(async selectors => {
    await document.fonts.ready;
    if (selectors) await Promise.all(Array.from(document.images, img => {img.loading='eager'; return img.decode()}));
    const durationMs = await window.sonnetDirectorFrame(0);
    const marks = window.sonnetChapters();
    if (!selectors) return {durationMs,marks};
    const {holds} = window.sonnetTiming();
    const heights = selectors.map(selector => {
      const el = document.querySelector(selector);
      if (!el || getComputedStyle(el).lineHeight !== 'normal') return null;
      const height = el.offsetHeight;
      if (!height || height > parseFloat(getComputedStyle(el).fontSize)*1.6)
        throw Error('Review the studio caption layout');
      return height;
    });
    return {durationMs,marks,holds,heights};
  }, capture ? captions : null);
  if (errors.length || (capture && source !== digest(readFileSync(path))))
    throw Error('Reader failed or changed during chapter measurement');
  if (!capture) return result;
  const {durationMs,marks,holds,heights} = result;
  return {durationMs,marks,studio:{source,holds,heights}};
}

export function captionStyle(heights) {
  if (!Array.isArray(heights) || heights.length !== captions.length ||
      heights.some(h => h !== null && (!Number.isSafeInteger(h) || h < 1)))
    throw Error('Invalid studio caption measurements');
  return captions.map((selector,i) => heights[i] === null ? '' :
    '.recording '+selector+'{line-height:'+heights[i]+'px}').join('');
}
