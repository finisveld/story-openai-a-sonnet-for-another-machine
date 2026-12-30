// Local silent film exports use the same frame numbers as the web scenes.
export function captionAt(cues, frame) {
  return cues.find(cue => frame >= cue.start && frame < cue.end)?.text ?? '';
}

function timestamp(ms, decimal) {
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor(ms / 60_000) % 60;
  const seconds = Math.floor(ms / 1000) % 60;
  const clock = [hours, minutes, seconds].map(n => String(n).padStart(2, '0')).join(':');
  return clock + decimal + String(ms % 1000).padStart(3, '0');
}

function validateInterval(start, end, previousEnd, path) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start) {
    throw new RangeError(`${path} requires safe integer frames with 0 <= start < end`);
  }
  if (start < previousEnd) {
    throw new RangeError(`${path} is out of order or overlaps the previous cue (start ${start}, previous end ${previousEnd})`);
  }
}

function validateText(text, path) {
  if (typeof text !== 'string') {
    throw new TypeError(`${path} must be a string`);
  }
  // Reject unpaired surrogates and controls other than tabs and line breaks.
  if (/(?![\t\r\n\u0085])[\p{Cc}\p{Cs}]/u.test(text)) {
    throw new RangeError(`${path} contains an invalid character`);
  }
  // U+0085 is a line break but isn't counted as whitespace by JS.
  if (!/[^\s\u0085]/u.test(text)) {
    throw new RangeError(`${path} must not be blank`);
  }
}

function cueText(text, index) {
  validateText(text, `cues[${index}].text`);
  // Blank lines terminate a cue in both formats. Keep spacing on visible lines.
  const lines = text.split(/\r\n|[\r\n\u0085\u2028\u2029]/).filter(line => line.trim() !== '');
  // Plain text, not markup. Escaping '>' also prevents a literal timing arrow.
  return lines.join('\n').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function emptyTracks(locales) {
  if (!Array.isArray(locales) || !locales.length) {
    throw new TypeError('locales must be a non-empty array');
  }
  const seen = new Set();
  for (const [i, locale] of locales.entries()) {
    if (typeof locale !== 'string' || !locale || locale.trim() !== locale) {
      throw new TypeError(`locales[${i}] must be a non-empty name without surrounding whitespace`);
    }
    const key = locale.toLowerCase();
    if (seen.has(key)) throw new RangeError(`locales[${i}] is a duplicate locale: ${locale}`);
    seen.add(key);
  }
  return Object.fromEntries(locales.map(locale => [locale, []]));
}

// Each row is [start, end, ...translations in locales order]. The tracks must
// cover the encoder's entire [0, totalFrames) timeline, before any ms rounding.
export function compileTracks(rows, locales, totalFrames) {
  if (!Number.isSafeInteger(totalFrames) || totalFrames <= 0) {
    throw new RangeError('totalFrames must be a positive safe integer');
  }
  if (!Array.isArray(rows) || !rows.length) throw new TypeError('rows must be a non-empty array');

  const tracks = emptyTracks(locales);
  let previousEnd = 0;
  for (const [i, row] of rows.entries()) {
    const path = `rows[${i}]`;
    if (!Array.isArray(row)) throw new TypeError(`${path} must be an array`);
    if (row.length !== locales.length + 2) {
      throw new RangeError(`${path} needs ${locales.length + 2} columns (start, end, ${locales.join(', ')}), got ${row.length}`);
    }
    const [start, end] = row;
    validateInterval(start, end, previousEnd, path);
    if (start > previousEnd) {
      throw new RangeError(`${path} leaves a gap: expected start ${previousEnd}, got ${start}`);
    }
    if (end > totalFrames) {
      throw new RangeError(`${path} end ${end} exceeds totalFrames ${totalFrames}`);
    }
    for (const [j, locale] of locales.entries()) {
      const text = row[j + 2];
      validateText(text, `${path}[${j + 2}] (${locale})`);
      // Keep the plain text intact; only the exporter escapes it.
      tracks[locale].push({ start, end, text });
    }
    previousEnd = end;
  }
  if (previousEnd !== totalFrames) {
    throw new RangeError(`rows[${rows.length - 1}] ends at ${previousEnd}, expected totalFrames ${totalFrames}`);
  }
  return tracks;
}

function serialize(cues, fps, format) {
  if (!Array.isArray(cues)) throw new TypeError('cues must be an array');
  if (!Number.isFinite(fps) || fps <= 0) throw new RangeError('fps must be finite and positive');

  const vtt = format === 'vtt';
  const decimal = vtt ? '.' : ',';
  const parts = vtt ? ['WEBVTT\n\n'] : [];
  let previousEnd = 0;
  for (const [index, cue] of cues.entries()) {
    if (!cue || typeof cue !== 'object' || Array.isArray(cue)) {
      throw new TypeError(`cues[${index}] must be a cue object`);
    }
    const { start, end, text } = cue;
    validateInterval(start, end, previousEnd, `cues[${index}]`);

    // Round absolute boundaries, never durations: shared frames must map to the same ms.
    const startMs = Math.round(start * 1000 / fps);
    const endMs = Math.round(end * 1000 / fps);
    if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || endMs <= startMs) {
      throw new RangeError(`cues[${index}] cannot be represented as a positive millisecond interval`);
    }
    if (!vtt) parts.push(`${index + 1}\n`);
    parts.push(`${timestamp(startMs, decimal)} --> ${timestamp(endMs, decimal)}\n`);
    parts.push(cueText(text, index), '\n\n');
    previousEnd = end;
  }
  return parts.join('');
}

// Write one UTF-8 sidecar per language using the encoder's zero-based frame
// numbers and constant fps. Rates are literal: 29.97 and 30000 / 1001 differ.
export function webVtt(cues, fps) {
  return serialize(cues, fps, 'vtt');
}

export function srt(cues, fps) {
  return serialize(cues, fps, 'srt');
}
