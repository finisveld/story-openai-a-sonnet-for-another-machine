// Hours expand past 99 without wrapping or adding redundant leading zeroes.
const TIMECODE = /^(\d{2}|[1-9]\d{2,}):([0-5]\d):([0-5]\d):(\d{2})$/;

// A bare id cannot contain '+'. All other ids use JSON.stringify, so their
// reference ends with a quote and a trailing +N can only be an offset.
const BARE_ID = /^[\p{L}\p{M}\p{N}_.-]+$/u;
const OFFSET = /\+(0|[1-9]\d*)$/;

function frameValue(name, value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} is out of range or not a safe integer`);
  }
  return value === 0 ? 0 : value; // Normalize negative zero.
}

function snapshotSections(sections) {
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new RangeError('sections must be a non-empty array');
  }
  const timeline = new Array(sections.length);
  const byRef = new Map();
  for (let i = 0; i < timeline.length; i++) {
    const section = sections[i];
    const id = section?.id;
    if (typeof section !== 'object' || Array.isArray(section) || typeof id !== 'string' || !id.trim()) {
      throw new TypeError('Each section needs a non-empty string id');
    }
    const ref = '#' + (BARE_ID.test(id) ? id : JSON.stringify(id));
    if (byRef.has(ref)) throw new RangeError(`Duplicate section id: ${id}`);
    const start = frameValue('start', section.start);
    const end = frameValue('end', section.end);
    if (start >= end || (i > 0 && start !== timeline[i - 1].end)) {
      throw new RangeError('Sections must be non-empty, contiguous and ordered');
    }
    timeline[i] = { id, ref, start, end };
    byRef.set(ref, timeline[i]);
  }
  return { timeline, byRef };
}

// Check before each multiply-add, including when the hour field is very long.
function appendField(total, base, field) {
  if (total > Math.floor((Number.MAX_SAFE_INTEGER - field) / base)) {
    throw new RangeError('Timecode exceeds the safe integer range');
  }
  return total * base + field;
}

/**
 * Non-drop clock for contiguous, absolute [start, end) frame intervals.
 * advance takes -1 / 'prev' or 1 / 'next', relative to the containing section.
 * resolve accepts timecode or a canonical reference with optional +N (decimal,
 * no leading zeroes). #A+2 is offset 2 in A; #"A+2" names the section A+2.
 * describe omits +0 and preserves the id exactly, including whitespace.
 * range splits [start, end) at section cuts. Omit end for the exclusive reel
 * limit; equal endpoints give an empty list and reversed endpoints are invalid.
 */
export function createReelClock(sections, fps = 30) {
  if (!Number.isInteger(fps) || fps < 1 || fps > 100) {
    throw new RangeError('Two-digit FF requires an integer fps from 1 to 100');
  }
  const { timeline, byRef } = snapshotSections(sections);
  const first = timeline[0].start;
  const reelEnd = timeline[timeline.length - 1].end;

  function checkedFrame(frame) {
    return frameValue('frame', frame, first, reelEnd - 1);
  }

  // Find the first exclusive end after the validated frame.
  function sectionIndex(frame) {
    let low = 0;
    let high = timeline.length - 1;
    while (low < high) {
      const mid = low + Math.floor((high - low) / 2);
      if (frame < timeline[mid].end) high = mid;
      else low = mid + 1;
    }
    return low;
  }

  function locate(frame) {
    const index = checkedFrame(frame);
    const section = timeline[sectionIndex(index)];
    return { section, offset: index - section.start };
  }

  function parse(timecode) {
    if (typeof timecode !== 'string') throw new TypeError('Expected a timecode string');
    const match = TIMECODE.exec(timecode);
    if (!match) throw new RangeError('Expected HH:MM:SS:FF');
    const [hours, minutes, seconds, ff] = match.slice(1).map(Number);
    if (ff >= fps) throw new RangeError('FF must be less than fps');
    const totalMinutes = appendField(hours, 60, minutes);
    const totalSeconds = appendField(totalMinutes, 60, seconds);
    return checkedFrame(appendField(totalSeconds, fps, ff));
  }

  function resolve(expr) {
    if (typeof expr !== 'string') throw new TypeError('Expected a locator string');
    if (!expr.startsWith('#')) return parse(expr);
    // Match only canonical spellings. Never guess an id from a prefix or
    // reinterpret an out-of-range offset as part of another section's id.
    const suffix = OFFSET.exec(expr);
    const ref = suffix ? expr.slice(0, suffix.index) : expr;
    const section = byRef.get(ref);
    if (!section) throw new RangeError('Unknown section or malformed reference');
    const offset = suffix ? Number(suffix[1]) : 0;
    const { start, end } = section;
    // Bound before adding: start + offset must be safe and strictly below end.
    return start + frameValue('offset', offset, 0, end - start - 1);
  }

  return {
    parse,
    resolve,
    range(startExpr, endExpr) {
      let start = resolve(startExpr);
      const limit = endExpr === undefined ? reelEnd : resolve(endExpr);
      if (limit < start) throw new RangeError('Range end must not precede its start');

      // Locate once, then advance by contiguous sections rather than frames.
      const spans = [];
      for (let i = sectionIndex(start); start < limit; i++) {
        const section = timeline[i];
        const end = Math.min(section.end, limit);
        spans.push({ id: section.id, start, end, offset: start - section.start });
        start = end;
      }
      return spans;
    },
    describe(frame) {
      const { section, offset } = locate(frame);
      return offset === 0 ? section.ref : `${section.ref}+${offset}`;
    },
    format(frame) {
      const index = checkedFrame(frame);
      const seconds = Math.floor(index / fps);
      const minutes = Math.floor(seconds / 60);
      const hours = Math.floor(minutes / 60);
      return [hours, minutes % 60, seconds % 60, index % fps]
        .map(value => String(value).padStart(2, '0')).join(':');
    },
    at(frame) {
      const { section, offset } = locate(frame);
      return { id: section.id, offset };
    },
    advance(frame, direction) {
      if (direction === 'prev') direction = -1;
      if (direction === 'next') direction = 1;
      if (direction !== -1 && direction !== 1) {
        throw new RangeError("Expected -1 / 'prev' or 1 / 'next'");
      }
      const current = sectionIndex(checkedFrame(frame));
      return timeline[current + direction]?.start ?? null;
    },
  };
}
