import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const digest = html => createHash('sha256').update(html).digest('hex');

// Keep fine strokes repeatable at the first moving frame after the textbook hold.
// The classic script runs after markup and before the portable's deferred module.
export function recordingCanvas(html) {
  const start=html.indexOf('id="textbook"');
  const end=html.indexOf('</section>',start);
  if (start<0 || end<=start || !/<canvas\b/.test(html.slice(start,end))) return html;
  const close=html.lastIndexOf('</body>');
  if (close<=end) throw Error('Incomplete studio document');
  const prepare='<script>document.querySelector("#textbook canvas")?.getContext("2d",{willReadFrequently:true})</script>';
  return html.slice(0,close)+prepare+html.slice(close);
}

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
    const {holds,events,epoch} = window.sonnetTiming();
    const titles=Object.fromEntries(Array.from(document.querySelectorAll('#register nav a'),a=>
      [a.hash.slice(1),a.querySelector('span').textContent]));
    const heights = selectors.map(selector => {
      const el = document.querySelector(selector);
      if (!el || getComputedStyle(el).lineHeight !== 'normal') return null;
      const height = el.offsetHeight;
      if (!height || height > parseFloat(getComputedStyle(el).fontSize)*1.6)
        throw Error('Review the studio caption layout');
      return height;
    });
    // Capture natural line boxes before Electron can choose different fallback font metrics.
    const boxes=[];
    for (const element of document.querySelectorAll('section time,section figcaption,section small,section strong,section .translation-time')) {
      const style=getComputedStyle(element);
      // Chromium serializes computed lengths with fewer digits than its 1/64 px layout grid.
      const computed=Math.round(parseFloat(style.height)*64)/64;
      const height=Number.isFinite(computed)?computed:element.offsetHeight;
      if (style.lineHeight!=='normal'||!height||!style.fontFamily.includes('Times New Roman')) continue;
      const path=[];
      for (let el=element;el&&el!==document.body;el=el.parentElement) {
        const siblings=Array.from(el.parentElement.children).filter(n=>n.tagName===el.tagName);
        path.unshift(el.localName+':nth-of-type('+(siblings.indexOf(el)+1)+')');
      }
      const pad=['borderTopWidth','borderBottomWidth','paddingTop','paddingBottom']
        .reduce((n,k)=>n+parseFloat(style[k]),0);
      const content=style.boxSizing==='border-box'?height-pad:height;
      const line=content>0&&content<parseFloat(style.fontSize)*1.65?content:null;
      if (style.display!=='inline') boxes.push({path:path.join('>'),height,line});
    }
    return {durationMs,marks,holds,heights,boxes,events,epoch,titles};
  }, capture ? captions : null);
  if (errors.length || (capture && source !== digest(readFileSync(path))))
    throw Error('Reader failed or changed during chapter measurement');
  if (!capture) return result;
  const {durationMs,marks,holds,heights,boxes,events,epoch,titles} = result;
  // The English feature quotes one traditional-script verse. Its fallback face controls a wrap.
  const cdp=await page.context().newCDPSession(page);
  let verseFont=null;
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const {root}=await cdp.send('DOM.getDocument');
    const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#fifteen-marks .cafe-verse'});
    if (nodeId) {
      const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
      const names=new Set(fonts.filter(f=>f.glyphCount>0).map(f=>f.familyName));
      if (names.size===1) verseFont=[...names][0];
    }
  } finally { await cdp.detach(); }
  return {durationMs,marks,studio:{source,holds,heights,boxes,verseFont,events,epoch,titles}};
}

export function measuredStyle(boxes=[],verseFont=null) {
  if (verseFont!==null&&!/^[\p{L}\p{N} ._-]{1,80}$/u.test(verseFont)) throw Error('Unexpected verse font');
  const verse=verseFont?'.recording #fifteen-marks .cafe-verse{font-family:"'+verseFont+'"!important}':'';
  return verse+boxes.map(({path,height,line})=>{
    if (!/^[a-z][a-z0-9-]*:nth-of-type\(\d+\)(?:>[a-z][a-z0-9-]*:nth-of-type\(\d+\))*$/.test(path)
      || [height,line].some(n=>n!==null&&(!Number.isFinite(n)||n<=0)))
      throw Error('Invalid studio line box');
    return '.recording '+path+'{'+
      (height===null?'':'height:'+height+'px!important;')+
      (line===null?'':'line-height:'+line+'px!important;')+'}';
  }).join('');
}

export function captionStyle(heights) {
  if (!Array.isArray(heights) || heights.length !== captions.length ||
      heights.some(h => h !== null && (!Number.isSafeInteger(h) || h < 1)))
    throw Error('Invalid studio caption measurements');
  return captions.map((selector,i) => heights[i] === null ? '' :
    '.recording '+selector+'{line-height:'+heights[i]+'px}').join('');
}
