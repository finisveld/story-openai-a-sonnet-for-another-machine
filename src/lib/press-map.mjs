import { spliceFrames } from './film-splice.mjs';

function requireFrame(name, value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative safe integer`);
  }
}

// Check original intervals before shortening or skipping any of them.
function* checkedIntervals(entries, name, field = 'text') {
  if (!Array.isArray(entries)) throw new TypeError(`${name} must be an array`);
  let previousEnd = 0;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const path = `${name}[${i}]`;
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new TypeError(`${path} must be an object`);
    }
    const { start, end } = entry;
    const text = entry[field];
    if (typeof text !== 'string') throw new TypeError(`${path}.${field} must be a string`);
    requireFrame(`${path}.start`, start);
    requireFrame(`${path}.end`, end);
    if (start >= end || start < previousEnd) {
      throw new RangeError(`${path} must be non-empty, ordered and non-overlapping`);
    }
    previousEnd = end;
    yield { start: start === 0 ? 0 : start, end, text };
  }
}

function forEachCue(cues, visit) {
  let i = 0;
  for (const { start, end, text } of checkedIntervals(cues, 'cues')) {
    visit(start, end, text, i++);
  }
}

// Only titles are capped; merge message cues on the source timeline afterwards.
export function titleCards(sections, maxFrames = 120) {
  if (!Number.isSafeInteger(maxFrames) || maxFrames <= 0) {
    throw new RangeError('maxFrames must be a positive safe integer');
  }
  const cards = [];
  for (const { start, end, text } of checkedIntervals(sections, 'sections', 'title')) {
    if (!text.trim()) continue;
    // Bound the duration before addition so the last safe frame stays exact.
    const duration = Math.min(maxFrames, end - start);
    cards.push({ start, end: start + duration, text });
  }
  return cards;
}

// Resolve conflicts before cutting or inserting frames. Each list advances once.
export function prioritizeMessages(cards, messages) {
  const titles = checkedIntervals(cards, 'cards');
  let card = titles.next().value;
  const result = [];
  for (const message of checkedIntervals(messages, 'messages')) {
    // A card starting before this message ends either fits entirely before
    // the message or intersects it. Discard the latter, including any tail.
    while (card && card.start < message.end) {
      if (card.end <= message.start) result.push(card);
      card = titles.next().value;
    }
    result.push(message);
  }
  while (card) {
    result.push(card);
    card = titles.next().value;
  }
  return result;
}

// Cut a non-empty [from, to) from the source. All input positions are absolute;
// returned cues use the cut's local output frames, including any ident gap.
export function mapCaptions(cues, from, to, insertAt, count) {
  requireFrame('from', from);
  requireFrame('to', to);
  requireFrame('insertAt', insertAt);
  requireFrame('count', count);
  if (from >= to) throw new RangeError('from must precede to');

  // Rebase before adding frames: the local length, not to + count, must fit.
  const length = to - from;
  const insert = count > 0 && from <= insertAt && insertAt < to;
  const split = insert ? insertAt - from : length;
  const frames = spliceFrames(length, split, insert ? count : 0);
  const result = [];

  function append(first, limit, text) {
    // Map the last covered frame, not the exclusive limit: a cue ending at
    // the split must stop before the ident, even though the next frame moves.
    result.push({ start: frames.output(first), end: frames.output(limit - 1) + 1, text });
  }

  forEachCue(cues, (start, end, text) => {
    const first = Math.max(start, from) - from;
    const limit = Math.min(end, to) - from;
    if (first >= limit) return;
    if (first < split && split < limit) {
      append(first, split, text);
      append(split, limit, text);
    } else {
      append(first, limit, text);
    }
  });
  return result;
}

function frameMilliseconds(frame, fps) {
  // At integer rates even a safe millisecond result can have an unsafe
  // intermediate frame * 1000. Round half up before converting back to Number.
  let ms;
  if (Number.isInteger(fps)) {
    const rate = BigInt(fps);
    ms = Number((BigInt(frame) * 1000n + rate / 2n) / rate);
  } else {
    ms = Math.round(frame * 1000 / fps);
  }
  if (!Number.isSafeInteger(ms)) throw new RangeError('WebVTT timestamp exceeds the safe millisecond range');
  return ms;
}

function timestamp(ms) {
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor(ms / 60000) % 60;
  const seconds = Math.floor(ms / 1000) % 60;
  const clock = [hours, minutes, seconds].map(n => String(n).padStart(2, '0')).join(':');
  return `${clock}.${String(ms % 1000).padStart(3, '0')}`;
}

function vttPayload(text, i) {
  // Only tabs and line endings are permitted among C0/C1 controls.
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(text)) {
    throw new RangeError(`cues[${i}].text contains a control character`);
  }
  if (!text.trim()) throw new RangeError(`cues[${i}].text must not be blank`);
  return text.split(/\r\n|[\r\n\u2028\u2029]/u).map(line => {
    // A literal blank line would end the cue. Escape user content only,
    // including the '>' in '-->', so it can never become markup or timing.
    if (!line.trim()) return '&nbsp;';
    return line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  }).join('\n');
}

// Serialize plain-text cues at their absolute positions on the output timeline.
export function captionsVtt(cues, fps = 30) {
  if (!Number.isFinite(fps) || fps <= 0) throw new RangeError('fps must be positive and finite');
  const blocks = ['WEBVTT'];
  forEachCue(cues, (start, end, text, i) => {
    // Round endpoints, never durations: adjacent cues must share one timestamp.
    const from = frameMilliseconds(start, fps);
    const to = frameMilliseconds(end, fps);
    if (to <= from) throw new RangeError(`cues[${i}] collapses at millisecond precision`);
    blocks.push(`${timestamp(from)} --> ${timestamp(to)}\n${vttPayload(text, i)}`);
  });
  return blocks.join('\n\n') + '\n\n';
}
