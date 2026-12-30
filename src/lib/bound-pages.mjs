// A path is evidence of a link to review, not of a missing file.
const videoFile = /\.(?:mp4|m4v|mov|webm|ogv)$/i;
const screeningRoom = /\/(?:screening(?:[-_]?room)?|放映室)(?:\.html?|\/(?:index\.html?)?)?$/i;

function checkStrings(values, name) {
  if (!Array.isArray(values)) throw new TypeError(`Expected an array of ${name}`);
  for (let i = 0; i < values.length; i++) {
    if (!Object.hasOwn(values, i) || typeof values[i] !== 'string') {
      throw new TypeError(`Expected a string at ${name}[${i}]`);
    }
  }
}

function decodePart(value, part, source, issues) {
  try {
    return decodeURIComponent(value);
  } catch {
    issues.push({ type: 'invalid-encoding', ...source, part });
    return null;
  }
}

function pageKey(url) {
  // File origins can all serialize as "null". Keep the scheme, host and drive.
  return `${url.protocol}//${url.host}${url.pathname}${url.search}`;
}

function localDirectory(url) {
  // Exclude both file://host/share and file:////host/share forms.
  if (url.host || url.pathname.startsWith('//')) return null;
  return url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1);
}

function inScope(from, target, href) {
  // Even a blob URL can share a web page's origin without being a site page.
  if (target.protocol !== from.protocol) return false;
  if (from.protocol !== 'file:') return target.origin === from.origin;

  const directory = localDirectory(from);
  if (directory === null || localDirectory(target) !== directory) return false;
  // URL resolution can erase a parent step at a drive root or on re-entry.
  // Check the original path only, never the query or the bookmark text.
  const path = href.split(/[?#]/, 1)[0].trim().replace(/^file:/i, '');
  return !/(?:^|[\\/])(?:\.|%2e){2}(?:[\\/]|$)/i.test(path);
}

function indexPage({ links, ids, base }, { allowFile = false } = {}) {
  checkStrings(links, 'links');
  checkStrings(ids, 'ids');
  const url = new URL(base);
  if (url.protocol !== 'http:' && url.protocol !== 'https:' && !(allowFile && url.protocol === 'file:')) {
    throw new TypeError(allowFile ? 'Expected an HTTP(S) or file page URL' : 'Expected an HTTP(S) page URL');
  }

  const duplicates = [];
  const first = new Map();
  for (const [index, id] of ids.entries()) {
    if (first.has(id)) {
      duplicates.push({ type: 'duplicate-id', index, firstIndex: first.get(id), id });
    } else {
      first.set(id, index);
    }
  }
  return { url, key: pageKey(url), links, first, duplicates };
}

// Strip at most one suffix: a section name can itself contain '~'.
function hasProgressTarget(first, id) {
  const split = id.lastIndexOf('~');
  if (split <= 0) return false;
  const digits = id.slice(split + 1);
  return /^\d+$/.test(digits) && Number.isSafeInteger(Number(digits))
    && first.has(id.slice(0, split));
}

function matchesAnchor(first, fragment, id) {
  if (first.has(fragment) || first.has(id) || id.toLowerCase() === 'top') return true;
  return hasProgressTarget(first, id) || (fragment !== id && hasProgressTarget(first, fragment));
}

function reviewPage(page, book) {
  const issues = [...page.duplicates];
  const crossPage = [];
  for (const [index, href] of page.links.entries()) {
    const source = { index, href };
    let target;
    try {
      target = new URL(href, page.url);
    } catch {
      if (!book) issues.push({ type: 'invalid-url', ...source });
      continue;
    }
    if (!inScope(page.url, target, href)) continue;

    const hash = target.hash;
    const key = pageKey(target);
    const destination = key === page.key ? page : book?.get(key);
    if (book) {
      // Filter before decoding: resources and unlisted pages are not book links.
      if (!hash || !destination) continue;
      source.targetPage = key;
    } else if (!destination) {
      const path = decodePart(target.pathname, 'pathname', source, issues) ?? target.pathname;
      // A video's #t=... is not a document anchor. A translated room page,
      // on the other hand, can have real anchors for the next review pass.
      if (videoFile.test(path) || (!hash && screeningRoom.test(path))) {
        issues.push({ type: 'media-link', ...source, url: target.href });
        continue;
      }
    }

    if (!hash) continue;
    // Text directives are not part of the element id. Empty fragments go to the top.
    const fragment = hash.slice(1).split(':~:', 1)[0];
    if (!fragment) continue;
    const id = decodePart(fragment, 'hash', source, issues);
    if (id === null) continue;
    if (!destination) {
      // Only the destination's literal ids can disambiguate a progress suffix.
      crossPage.push({ ...source, page: key, hash, id });
    } else if (!matchesAnchor(destination.first, fragment, id)) {
      issues.push({ type: 'broken-hash', ...source, id });
    }
  }
  return { issues, crossPage };
}

/**
 * Review one page offline. Document identity is origin + path + query.
 * Full literal and once-decoded ids take precedence over section~progress.
 * Progress accepts ASCII decimal digits (including leading zeros), from 0
 * through Number.MAX_SAFE_INTEGER. Cross-page ids keep the entire suffix.
 * @param {string[]} links Raw href attributes, in document order.
 * @param {string[]} ids Literal id attributes, including duplicates.
 * @param {string | URL} base Absolute HTTP(S) document URL.
 * @returns {{issues: Array<{type: string, index: number, id?: string, firstIndex?: number,
 *   href?: string, part?: string, url?: string}>,
 *   crossPage: Array<{index: number, href: string, page: string, hash: string, id: string}>}}
 *
 * issues starts with {type: 'duplicate-id', index, firstIndex, id} for each
 * extra occurrence in ids. Link issues then follow in input order, each with
 * {type, index, href}. Indices are zero-based; href is always the input string.
 * - broken-hash: id is the full, once-decoded fragment target.
 * - invalid-encoding: part is 'hash' or 'pathname'. Queries are opaque.
 * - invalid-url: href could not be resolved against base.
 * - media-link: url is an absolute video or bare screening-room link to
 *   check against the production's media list. No file existence is inferred.
 *
 * crossPage contains {index, href, page, hash, id} per other same-origin
 * document anchor. page is absolute without the fragment; hash includes '#'
 * and can be passed directly to reviewLinks with that page's ids.
 */
export function reviewLinks(links, ids, base) {
  return reviewPage(indexPage({ links, ids, base }));
}

/**
 * Check anchor jumps between supplied pages, including self-links. HTTP(S)
 * links must be same-origin. Local file: links must stay in the same directory
 * (including drive), without parent steps or network shares. URL comparison
 * only; no filesystem access or media scan. Document URLs must be unique.
 * @param {Array<{base: string | URL, ids: string[], links: string[]}>} pages
 * @returns {{issues: Array<{type: string, sourcePage: string, targetPage?: string,
 *   index: number, href?: string, id?: string, firstIndex?: number, part?: string}>}}
 * Issues follow page order, then reviewLinks order. sourcePage identifies the
 * document containing the id or href; link issues also carry targetPage.
 * Both are absolute URLs without fragments. Indices are local to sourcePage.
 */
export function reviewBook(pages) {
  if (!Array.isArray(pages)) throw new TypeError('Expected an array of pages');
  const book = new Map();
  for (let i = 0; i < pages.length; i++) {
    if (!Object.hasOwn(pages, i) || !pages[i] || typeof pages[i] !== 'object') {
      throw new TypeError(`Invalid page at index ${i}`);
    }
    const page = indexPage(pages[i], { allowFile: true });
    if (book.has(page.key)) throw new RangeError(`Duplicate page URL: ${page.key}`);
    book.set(page.key, page);
  }

  const issues = [];
  for (const [sourcePage, page] of book) {
    for (const issue of reviewPage(page, book).issues) {
      issues.push({ sourcePage, ...issue });
    }
  }
  return { issues };
}
