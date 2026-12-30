import {createReadingCut} from './cut-list.mjs';

function assertPositive(value, name) {
  if (!Number.isFinite(value)) throw new TypeError(`${name} must be a finite number`);
  if (value <= 0) throw new RangeError(`${name} must be greater than 0`);
}

function travelLimitMs(from, to, minPxPerSec) {
  const scaled = (to - from) * 1000;
  if (Number.isFinite(scaled)) return scaled / minPxPerSec;
  // Even the difference of two finite positions can overflow.
  return (to / 2 - from / 2) / minPxPerSec * 2000;
}

/**
 * Return fresh, shallow copies of the stops for createReadingCut. Only the
 * outgoing leg can borrow from its own hold. Leave at least minHoldMs (1000)
 * and never slow a leg below minPxPerSec (40), measured over travelMs alone.
 * Both options must be positive. A leg already at or below the floor is left
 * alone; the instantaneous velocity still follows createReadingCut's easing.
 *
 * With viewportHeight (positive finite px), a leg longer than one visible
 * height keeps its original hold and movement. Omit it for no distance cap.
 *
 * flow: true reserves just the outgoing leg, whether set by the director
 * or by an earlier call. It does not by itself protect the incoming leg.
 * Both ends must be prose with no action (absent, null or ''). Optional
 * chapter, chapterId, page and pageId tags must match. Truthy protected,
 * realTime, realtime or stage markers, and isProtected(stop, index), exclude
 * BOTH incident legs.
 * Supply these markers or the predicate for boundaries not encoded by action.
 */
export function carryReading(stops, options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }
  const {minHoldMs = 1000, minPxPerSec = 40, viewportHeight, isProtected} = options;
  assertPositive(minHoldMs, 'minHoldMs');
  assertPositive(minPxPerSec, 'minPxPerSec');
  if (viewportHeight !== undefined) assertPositive(viewportHeight, 'viewportHeight');
  if (isProtected !== undefined && typeof isProtected !== 'function') {
    throw new TypeError('isProtected must be a function');
  }

  // Use the cut's own validation, including its timestamp precision checks.
  createReadingCut(stops);
  const result = stops.map(stop => ({...stop}));
  const prose = stops.map((stop, index) => stop.prose === true
    && (stop.action === undefined || stop.action === null || stop.action === '')
    && !stop.protected && !stop.realTime && !stop.realtime && !stop.stage
    && !isProtected?.(stop, index));

  function proseLeg(i) {
    return prose[i] && prose[i + 1]
      && stops[i].chapter === stops[i + 1].chapter
      && stops[i].chapterId === stops[i + 1].chapterId
      && stops[i].page === stops[i + 1].page
      && stops[i].pageId === stops[i + 1].pageId
      && (viewportHeight === undefined || stops[i + 1].y - stops[i].y <= viewportHeight);
  }

  let arrivalMs = 0;
  for (let i = 0; i < result.length - 1; i += 1) {
    const stop = result[i];
    const next = result[i + 1];
    const startMs = arrivalMs;
    // Count even reserved legs before checking precision on subsequent ones.
    arrivalMs = startMs + stop.holdMs + stop.travelMs;
    if (stop.flow === true || stop.holdMs <= minHoldMs || !proseLeg(i)) continue;

    // At a zero hold, adding flow can also change the following leg's curve.
    if (next.holdMs === 0 && next.flow === true && next.travelMs > 0 && !proseLeg(i + 1)) {
      continue;
    }

    const totalMs = stop.holdMs + stop.travelMs;
    const limitMs = travelLimitMs(stop.y, next.y, minPxPerSec);
    const travelMs = Math.min(totalMs - minHoldMs, limitMs);
    if (travelMs <= stop.travelMs) continue;
    const holdMs = Math.max(minHoldMs, totalMs - travelMs);

    // Preserve both the local sum and the exact addition order used by the
    // cut. If rounding would move a later cue or lose the hold, do nothing.
    const departureMs = startMs + holdMs;
    if (holdMs >= stop.holdMs || holdMs + travelMs !== totalMs
      || departureMs === startMs || departureMs + travelMs !== arrivalMs) continue;

    stop.holdMs = holdMs;
    stop.travelMs = travelMs;
    stop.flow = true;
  }
  return result;
}
