// Reject line breaks, controls, invisible formatting and lone surrogates.
const UNSAFE_TEXT = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
const FRAGMENT_ID = /^[\p{L}\p{N}_][\p{L}\p{N}\p{M}_.~-]*$/u;
const LINK_OR_MARKUP = /[<>]|\/\/|\]\s*\(|\bwww\.|\b(?:javascript|vbscript|mailto):|\bdata:[^\s,]*,/i;

function validBase(base) {
  // Check the raw string first: URL parsing can silently repair pasted input.
  if (typeof base !== 'string' || !base.endsWith('/') || UNSAFE_TEXT.test(base) ||
      /[\s\\?#<>"`]/u.test(base)) return false;
  const parts = /^https:\/\/([^/@%]+)(\/.*)$/i.exec(base);
  if (!parts || parts[1].endsWith(':')) return false;

  try {
    const { hostname, port } = new URL(base);
    if (!hostname || port === '0') return false;
    // URL validates bracketed IPv6; other hosts must have non-empty DNS labels.
    if (!hostname.startsWith('[') && !hostname.split('.').every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return false;

    // Inspect the original path, before URL can remove dot segments.
    const path = decodeURIComponent(parts[2]);
    return !UNSAFE_TEXT.test(path) && !LINK_OR_MARKUP.test(path) &&
      !/[\\?#"`]|%[0-9a-f]{2}|\/\.{1,2}\//i.test(path);
  } catch {
    return false;
  }
}

function timestamp(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0'))
    .join(':');
}

/** Format plain-text chapter links without shifting the original timeline. */
export function reelLinks(marks, base, fps = 30) {
  if (!validBase(base)) {
    throw new TypeError('base must be a clean HTTPS directory URL ending in /');
  }
  if (!Number.isInteger(fps) || fps <= 0 || fps > 2_147_483_647) {
    throw new RangeError('fps must be a positive signed 32-bit integer');
  }
  if (!Array.isArray(marks) || marks.length === 0) {
    throw new TypeError('marks must be a non-empty array');
  }

  const lines = [];
  const ids = new Set();
  let previousFrame = -1;
  let previousSecond = -1;
  for (let i = 0; i < marks.length; i++) {
    const mark = marks[i];
    const at = `marks[${i}]`;
    if (!mark || typeof mark !== 'object' || Array.isArray(mark)) {
      throw new TypeError(`${at} must be an object`);
    }
    const { id, title, frame } = mark;
    if (typeof id !== 'string' || !FRAGMENT_ID.test(id)) {
      throw new TypeError(`${at}.id must be a safe fragment identifier`);
    }
    if (ids.has(id)) throw new RangeError(`${at}.id is a duplicate`);
    ids.add(id);
    if (typeof title !== 'string' || !title || title.trim() !== title ||
        UNSAFE_TEXT.test(title) || LINK_OR_MARKUP.test(title)) {
      throw new TypeError(`${at}.title must be non-blank single-line text without links or markup`);
    }
    if (!Number.isSafeInteger(frame) || frame < 0) {
      throw new RangeError(`${at}.frame must be a non-negative safe integer`);
    }
    const second = Math.floor(frame / fps);
    if (id !== 'ident' && second === previousSecond) {
      throw new RangeError(`${at}.frame: chapter timestamp collision at ${timestamp(second)}`);
    }
    if (frame <= previousFrame) {
      throw new RangeError(`${at}.frame must be strictly increasing`);
    }
    previousFrame = frame;

    // The ident participates in frame ordering but reserves no output second.
    if (id === 'ident') continue;
    previousSecond = second;
    lines.push(`${timestamp(second)} ${title} ${base}#${id}`);
  }
  return lines.join('\n');
}
