// WebVTT clocks are absolute. Parse each endpoint directly in integer ms.
function milliseconds(clock) {
  const parts = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(clock);
  if (!parts) return NaN;
  const [, hours = '0', minutes, seconds, fraction] = parts;
  return Number(hours) * 3600000 + Number(minutes) * 60000 + Number(seconds) * 1000 + Number(fraction);
}

const entities = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', lrm: '\u200e', rlm: '\u200f',
};

function decodeEntity(reference, name) {
  if (name[0] !== '#') return Object.hasOwn(entities, name) ? entities[name] : reference;
  const point = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
  if (point <= 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return reference;
  return String.fromCodePoint(point);
}

function visibleText(payload) {
  // Strip only known markup, BEFORE decoding once: &lt;i&gt; is visible text.
  return payload
    .replace(/<\/?(?:b|i|u|c|v|lang|ruby|rt|font)(?:[. \t][^<>\n]*)?>/gi, '')
    .replace(/&([a-z]+|#\d+|#x[\da-f]+);/gi, decodeEntity)
    .trim().replace(/\s+/gu, space => space.includes('\n') ? '\n' : ' ');
}

// A line break can also fall inside unspaced East Asian text. Don't strip
// arbitrary spaces, punctuation, or fold full-width characters to ASCII.
const eastAsian = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uffef]/u;
function softBreak(chars, i) {
  return chars[i] === '\n' && (eastAsian.test(chars[i - 1]) || eastAsian.test(chars[i + 1]));
}

function sameText(a, b) {
  if (a === b) return true;
  const left = [...a];
  const right = [...b];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j] || (/\s/u.test(left[i]) && /\s/u.test(right[j]))) {
      i++;
      j++;
    } else if (softBreak(left, i)) i++;
    else if (softBreak(right, j)) j++;
    else return false;
  }
  return i === left.length && j === right.length;
}

function readTiming(line) {
  const match = /^(\S+)[ \t]+-->[ \t]+(\S+)(?:[ \t]+.*)?$/.exec(line.trim());
  if (!match) return null;
  return { start: milliseconds(match[1]), end: milliseconds(match[2]) };
}

function validateExcludedRanges(ranges) {
  if (!Array.isArray(ranges)) throw new TypeError('excludedRanges must be an array');
  let previousEnd = 0;
  for (let i = 0; i < ranges.length; i++) {
    const range = ranges[i];
    const label = `excludedRanges[${i}]`;
    if (range === null || typeof range !== 'object' || Array.isArray(range)) {
      throw new TypeError(`${label} must be an object`);
    }
    const { startMs, endMs } = range;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || startMs >= endMs) {
      throw new RangeError(`${label} must have finite 0 <= startMs < endMs`);
    }
    if (startMs < previousEnd) throw new RangeError(`${label} out of order or overlapping`);
    previousEnd = endMs;
  }
}

function parseVtt(input, side, issues, { maxEndMs, excludedRanges }) {
  if (input == null) return [];
  if (typeof input !== 'string') throw new TypeError(`${side} must be a WebVTT string`);
  if (!input.trim()) return [];
  // Only a single initial BOM may precede the signature. Trimming a nonblank
  // file would hide a corrupt prefix (or a bad suffix on a short header).
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = source.split(/\n(?:[ \t]*\n)+/);
  const header = blocks[0];
  const hasArrow = header.includes('-->');
  if (!/^WEBVTT(?=[ \t\n]|$)/.test(header) || header.includes('\0') || hasArrow) {
    issues.push(`${side}[0] invalid WEBVTT header`);
  }
  // Keep a possible first cue in a headerless file, but don't diagnose a
  // truncated signature a second time as a malformed cue.
  if (!hasArrow) blocks.shift();

  const cues = [];
  let previous;
  let rangeIndex = 0;
  for (const block of blocks) {
    // A NOTE comment cannot contain -->. A timed block may instead have
    // NOTE as its identifier; it still needs payload and timeline checks.
    if (!block.includes('-->')) {
      if (!block.trim() || /^NOTE(?:[ \t\n]|$)/.test(block)) continue;
      if (/^(?:STYLE|REGION)[ \t]*(?:\n|$)/.test(block)) continue;
    }

    const label = `${side}[${cues.length}]`;
    const lines = block.split('\n');
    const row = lines[0].includes('-->') ? 0 : 1;
    const timing = readTiming(lines[row] ?? '');
    if (!timing) {
      issues.push(`${label} missing or invalid cue timing`);
      continue;
    }
    const { start, end } = timing;
    const body = lines.slice(row + 1);
    if (body.some(line => Number.isSafeInteger(readTiming(line)?.start))) {
      issues.push(`${label} missing cue separator`);
    }
    const text = visibleText(body.join('\n'));
    if (!text) issues.push(`${label} empty text`);
    const cue = { start, end, text };
    cues.push(cue);

    // Validate both tracks independently, even for unpaired cues. The drift
    // allowance never excuses a collapsed range, inversion or overlap.
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= end) {
      issues.push(`${label} invalid time range`);
      continue;
    }
    if (previous) {
      if (start < previous.start) {
        issues.push(`${label} out of order`);
        rangeIndex = 0; // Earlier exclusions may apply again on a malformed track.
      }
      if (start < previous.end && end > previous.start) issues.push(`${label} overlap`);
    }
    if (end > maxEndMs) issues.push(`${label} end exceeds film duration`);

    // Half-open intervals: skip ranges ending at or before the cue start.
    // If the first remaining range starts before the cue ends, they intersect.
    while (rangeIndex < excludedRanges.length && excludedRanges[rangeIndex].endMs <= start) {
      rangeIndex++;
    }
    const range = excludedRanges[rangeIndex];
    if (range && range.startMs < end) issues.push(`${label} overlaps excluded range[${rangeIndex}]`);
    previous = cue;
  }
  return cues;
}

// For unequal counts, look for a gap between tracks, accounting for rounding
// at a shared boundary. Never skip cues whose starts already match.
function precedes(a, b, toleranceMs) {
  return b.start - a.start > toleranceMs && a.end - b.start <= toleranceMs;
}

/**
 * Compare generated captions and ffmpeg WebVTT in file order. Nullish, blank
 * and header-only strings mean no cues. Indices are zero-based. Each endpoint
 * may drift by up to toleranceMs; each track must still be non-overlapping.
 * The optional film duration allows the same end tolerance. Sorted, disjoint
 * excludedRanges are strict [startMs, endMs) intervals on the local timeline.
 * Compare visible words and punctuation, not IDs, settings or whitespace runs.
 * Unknown tags and entities are retained literally, not parsed as arbitrary HTML.
 */
export function compareVtt(expected, decoded, { toleranceMs = 2, durationMs, excludedRanges = [] } = {}) {
  if (!Number.isFinite(toleranceMs) || toleranceMs < 0) {
    throw new RangeError('toleranceMs must be finite and non-negative');
  }
  if (durationMs !== undefined && (!Number.isFinite(durationMs) || durationMs <= 0)) {
    throw new RangeError('durationMs must be finite and positive');
  }
  validateExcludedRanges(excludedRanges);
  const maxEndMs = durationMs === undefined ? Infinity : durationMs + toleranceMs;
  const limits = { maxEndMs, excludedRanges };
  const issues = [];
  const source = parseVtt(expected, 'expected', issues, limits);
  const output = parseVtt(decoded, 'decoded', issues, limits);
  const expectedCount = source.length;
  const decodedCount = output.length;

  let i = 0;
  let j = 0;
  while (i < expectedCount || j < decodedCount) {
    const a = source[i];
    const b = output[j];
    // Localize insertions/deletions without sorting or rematching by text.
    const surplus = (expectedCount - i) - (decodedCount - j);
    if (!b || (surplus > 0 && precedes(a, b, toleranceMs))) {
      issues.push(`expected[${i}] missing decoded cue`);
      i++;
    } else if (!a || (surplus < 0 && precedes(b, a, toleranceMs))) {
      issues.push(`decoded[${j}] unexpected cue`);
      j++;
    } else {
      const label = i === j ? `cue[${i}]` : `expected[${i}]/decoded[${j}]`;
      if (Math.abs(a.start - b.start) > toleranceMs) issues.push(`${label} start time drift`);
      if (Math.abs(a.end - b.end) > toleranceMs) issues.push(`${label} end time drift`);
      if (!sameText(a.text, b.text)) issues.push(`${label} text mismatch`);
      i++;
      j++;
    }
  }
  return { expectedCount, decodedCount, issues };
}
