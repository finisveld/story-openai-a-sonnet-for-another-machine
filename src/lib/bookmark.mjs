// The reader currently starts at the top, except for explicit anchors.
// Each chapter is a normal section. A saved point is opt-in, not an automatic redirect.

// The host measures document CSS pixels after layout, obtains Storage safely,
// chooses when to save, honors explicit anchors and tests on real devices.
// No DOM access, listeners or scrolling. Only an explicit offer starts a timer.

const VERSION = 1;
const PLACE_SCALE = 10_000;
const MAX_PLACE_ID = 64;
const MAX_FRAGMENT = MAX_PLACE_ID + 7; // Leading # and trailing ~10000.

function nonblank(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function isFraction(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

// Read own data fields only, without invoking getters.
function field(record, name) {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) return;
  return Object.getOwnPropertyDescriptor(record, name)?.value;
}

function point(saved, validId = nonblank) {
  const id = field(saved, 'id');
  const fraction = field(saved, 'fraction');
  if (!validId(id) || !isFraction(fraction)) return null;
  return { id, fraction };
}

// Search backwards from the end marker, but validate the entire table.
function findSpan(sections, matches) {
  if (!Array.isArray(sections) || sections.length < 2) return null;
  const ids = new Set();
  let end;
  let span = null;
  for (let i = sections.length - 1; i >= 0; i--) {
    const item = Object.getOwnPropertyDescriptor(sections, i)?.value;
    const id = field(item, 'id');
    const top = field(item, 'top');
    if (!nonblank(id) || ids.has(id) || !Number.isFinite(top)) return null;
    ids.add(id);
    if (end !== undefined) {
      if (top >= end || !Number.isFinite(end - top)) return null;
      if (!span && matches(id, top)) span = { id, top, end };
    }
    end = top;
  }
  return span;
}

/**
 * Before saving, call bookmark(sections, settleReadingPosition(y, gates)).
 * gates is an array of { start, end, progress } in any order, with finite start < end.
 * Only inside (start, end), snap to start for visual progress < 0.5, else to end.
 * Shared endpoints and continuous reading positions stay exact.
 * Non-finite y returns null. Any bad bounds, unreadable input, overlap with the
 * active gate or active progress outside [0, 1] leave y unchanged.
 * Give stable stops section IDs so they survive reflow.
 */
export function settleReadingPosition(y, gates) {
  if (!Number.isFinite(y)) return null;
  try {
    if (!Array.isArray(gates)) return y;
    const count = gates.length;
    if (!Number.isSafeInteger(count)) return y;
    let active = null;
    let leftEnd = -Infinity;
    let rightStart = Infinity;
    for (let i = 0; i < count; i++) {
      const gate = Object.getOwnPropertyDescriptor(gates, i)?.value;
      const start = field(gate, 'start');
      const end = field(gate, 'end');
      if (!Number.isFinite(start) || !Number.isFinite(end)) return y;
      if (start >= end || !Number.isFinite(end - start)) return y;

      // Track the closest neighbors to detect overlap without sorting the gates.
      if (end <= y) leftEnd = Math.max(leftEnd, end);
      else if (start >= y) rightStart = Math.min(rightStart, start);
      else if (active) return y;
      else active = { start, end, gate };
    }
    if (!active || active.start < leftEnd || active.end > rightStart) return y;
    const progress = field(active.gate, 'progress');
    if (!isFraction(progress)) return y;
    return progress < 0.5 ? active.start : active.end;
  } catch {
    return y;
  }
}

/**
 * Sections need unique nonblank string IDs, strictly increasing finite tops
 * and a final end marker. Each chapter covers [top, nextTop). At or beyond
 * the marker, save the last chapter at 1. Return null for invalid input or
 * positions before the first chapter.
 */
export function bookmark(sections, y) {
  if (!Number.isFinite(y)) return null;
  try {
    const span = findSpan(sections, (_, top) => top <= y);
    if (!span) return null;
    const { id, top, end } = span;
    const fraction = Math.max(0, Math.min(1, (y - top) / (end - top)));
    return { id, fraction };
  } catch {
    return null; // A proxy may deny access.
  }
}

/**
 * Resolve the same chapter ID at its current height. Fraction 1 means its end.
 * Return null for invalid data, a missing chapter or the end marker's ID.
 */
export function resume(sections, saved) {
  try {
    const mark = point(saved);
    if (!mark) return null;
    const span = findSpan(sections, id => id === mark.id);
    if (!span) return null;
    const { top, end } = span;
    return mark.fraction === 1 ? end : Math.min(end, top + (end - top) * mark.fraction);
  } catch {
    return null;
  }
}

/**
 * On a fresh document, read the temporary slot before offering scroll samples.
 * After layout, pass { navigationType, hash, sections, saved } with the raw hash.
 * Only '' and '#' mean no fragment. Even an unrecognized fragment takes priority.
 * Return a document y (including 0) or null to leave navigation alone.
 * Skip this check on persisted pageshow: BFCache restores the live document.
 */
export function reloadPlace(options) {
  try {
    if (field(options, 'navigationType') !== 'reload') return null;
    const hash = field(options, 'hash');
    if (hash !== '' && hash !== '#') return null;
    return resume(field(options, 'sections'), field(options, 'saved'));
  } catch {
    return null;
  }
}

// Only links require lowercase ASCII alphanumeric groups separated by hyphens.
function isPlaceId(id) {
  return typeof id === 'string' && id.length <= MAX_PLACE_ID && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
}

/** Round to ten-thousandths. Keep zero as a native anchor. Invalid marks return null. */
export function encodePlace(mark) {
  try {
    const place = point(mark, isPlaceId);
    if (!place) return null;
    const units = Math.round(place.fraction * PLACE_SCALE);
    return units === 0 ? `#${place.id}` : `#${place.id}~${units}`;
  } catch {
    return null;
  }
}

/**
 * Accept an optional #, a known ID (1-64 characters) and an optional ~1 to ~10000.
 * Pass the target language's chapter IDs, excluding the end marker. Invalid links
 * return null, never a partial anchor or a stored mark.
 */
export function decodePlace(fragment, allowedIds) {
  if (typeof fragment !== 'string' || fragment.length > MAX_FRAGMENT) return null;
  const body = fragment.startsWith('#') ? fragment.slice(1) : fragment;
  const [id, digits, extra] = body.split('~', 3);
  if (!isPlaceId(id) || extra !== undefined) return null;
  let units = 0;
  if (digits !== undefined) {
    if (!/^[1-9][0-9]{0,4}$/.test(digits)) return null;
    units = Number(digits);
    if (units > PLACE_SCALE) return null;
  }

  try {
    if (!Array.isArray(allowedIds)) return null;
    const count = Object.getOwnPropertyDescriptor(allowedIds, 'length')?.value;
    if (!Number.isSafeInteger(count)) return null;
    // Check the whole string array without invoking accessors or custom iterators.
    let found = false;
    for (let i = 0; i < count; i++) {
      const candidate = Object.getOwnPropertyDescriptor(allowedIds, i)?.value;
      if (typeof candidate !== 'string') return null;
      if (candidate === id) found = true;
    }
    return found ? { id, fraction: units / PLACE_SCALE } : null;
  } catch {
    return null;
  }
}

/**
 * Access one nonblank Web Storage key on demand. JSON: { v: 1, id, fraction }.
 * read() returns a mark or null without rewriting bad data. resume() checks IDs.
 * save() and clear() return true on success, false on failure. Only clear()
 * removes data; save() uses a single setItem call.
 */
export function createReadingMark(storage, key) {
  const validKey = nonblank(key);
  return {
    read() {
      if (!validKey) return null;
      try {
        const raw = storage.getItem(key);
        if (typeof raw !== 'string') return null;
        const data = JSON.parse(raw);
        return field(data, 'v') === VERSION ? point(data) : null;
      } catch {
        return null;
      }
    },
    save(saved) {
      if (!validKey) return false;
      try {
        const mark = point(saved);
        if (!mark) return false;
        storage.setItem(key, JSON.stringify({ v: VERSION, ...mark }));
        return true;
      } catch {
        return false;
      }
    },
    clear() {
      if (!validKey) return false;
      try {
        storage.removeItem(key);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/**
 * offer() snapshots the latest valid mark without moving the window's deadline.
 * Skip exact matches to the last successful write, including scroll reversals.
 * Use a synchronous write(mark), e.g. createReadingMark(storage, key).save.
 * Returning false or throwing leaves the latest mark for the next offer or flush.
 * Bind each writer to one sessionStorage key per story, language and edition.
 * Keep opt-in bookmarks separate. Never redirect a pending write to a new slot.
 * On pagehide, offer the final sample and flush() even when persisted. Keep the
 * writer for BFCache; dispose() only on teardown, as it discards pending work.
 * flush() returns true only on a successful write.
 */
export function createResumeWriter({ write, delay = 650, schedule = setTimeout, cancel = clearTimeout }) {
  let latest = null;
  let saved = null;
  let timer = null;
  let writing = false;
  let disposed = false;

  function needsWrite() {
    return latest && (!saved || latest.id !== saved.id || latest.fraction !== saved.fraction);
  }

  function stopTimer() {
    if (!timer) return;
    const { handle } = timer;
    timer = null; // Invalidate the callback before calling the host.
    try {
      cancel(handle);
    } catch {
      // A late callback is harmless even if cancellation fails.
    }
  }

  function flush() {
    if (disposed || writing) return false;
    stopTimer();
    if (!needsWrite()) return false;
    const mark = latest;
    writing = true;
    try {
      if (write({ ...mark }) === false) return false;
      saved = mark; // A newer offer may have arrived during write().
      return true;
    } catch {
      return false;
    } finally {
      writing = false;
    }
  }

  function offer(mark) {
    if (disposed) return;
    try {
      const next = point(mark);
      if (!next) return;
      latest = next;
    } catch {
      return; // Keep the last valid snapshot.
    }
    if (timer || (!writing && !needsWrite())) return;

    // Timer handles may be zero or reused. Compare per-window identities instead.
    const ticket = {};
    timer = ticket;
    try {
      ticket.handle = schedule(() => {
        if (timer !== ticket) return;
        timer = null;
        flush();
      }, delay);
    } catch {
      if (timer === ticket) timer = null; // Still available to flush().
    }
  }

  function dispose() {
    disposed = true;
    latest = null;
    stopTimer();
  }

  return { offer, flush, dispose };
}
