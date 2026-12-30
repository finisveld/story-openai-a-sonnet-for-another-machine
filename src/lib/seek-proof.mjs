// Sparse, absolute seek targets for comparing a film with its web playback.

function middle(start, end) {
  return start + Math.floor((end - start) / 2);
}

// Lower bound in [start, end), using the same sample times as press-cues.
// Inverting ms with ceil alone can move an exact sample across a cut.
function firstFrameAtOrAfter(ms, fps, start, end) {
  while (start < end) {
    const frame = middle(start, end);
    if ((frame * 1000) / fps < ms) start = frame + 1;
    else end = frame;
  }
  return start;
}

// Only a strictly longer run wins, so ties keep the earliest sampled run.
function longer(best, start, end) {
  const length = end - start;
  if (length <= (best?.length ?? 0)) return best;
  return { length, frame: middle(start, end) };
}

function appendPicks(result, { id, start, end }, held, moving) {
  const picks = [[start, 'start'], [middle(start, end), 'middle'], [end - 1, 'end']];
  if (held) picks.push([held.frame, 'hold']);
  if (moving) picks.push([moving.frame, 'motion']);

  // Stable sort preserves reason order when several picks hit the same frame.
  picks.sort(([a], [b]) => a - b);
  for (const [frame, reason] of picks) {
    const last = result[result.length - 1];
    if (last?.frame === frame) last.reason += `+${reason}`;
    else result.push({ id, frame, reason });
  }
}

/**
 * Sections are disjoint absolute frame ranges [start, end), in any order.
 * Holds are sorted, non-overlapping [start, end) ranges in milliseconds.
 * Pick at most five frames per nonempty section: first, middle, last, and
 * the middles of the longest local hold and longest run outside all holds.
 * Coincident picks share a '+'-joined reason. Neither input is modified.
 */
export function checkFrames(sections, holds, fps) {
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new RangeError('fps must be finite and positive');
  }
  if (!Array.isArray(sections)) throw new TypeError('sections must be an array');
  if (!Array.isArray(holds)) throw new TypeError('holds must be an array');
  let previousEnd = -Infinity;
  for (const { start, end } of holds) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < previousEnd || end < start) {
      throw new RangeError('Holds must be finite, sorted, non-overlapping ranges');
    }
    previousEnd = end;
  }

  const ordered = [];
  for (const section of sections) {
    const { start, end } = section;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start) {
      throw new RangeError('Section bounds must be nonnegative, ordered safe integers');
    }
    if (start < end) ordered.push(section);
  }
  ordered.sort((a, b) => a.start - b.start);

  const result = [];
  let holdIndex = 0;
  let previousStop = 0;
  for (const section of ordered) {
    const { start, end } = section;
    if (start < previousStop) throw new RangeError('Sections must not overlap');
    previousStop = end;

    let cursor = start;
    let held = null;
    let moving = null;
    while (holdIndex < holds.length) {
      const hold = holds[holdIndex];
      const first = firstFrameAtOrAfter(hold.start, fps, cursor, end);
      const stop = firstFrameAtOrAfter(hold.end, fps, first, end);
      // A hold between samples must not split a continuous moving run.
      if (first < stop) {
        moving = longer(moving, cursor, first);
        held = longer(held, first, stop);
        cursor = stop;
      }
      // The same hold may cover (or start in) a later section.
      if (stop === end) break;
      holdIndex++;
    }
    moving = longer(moving, cursor, end);
    appendPicks(result, section, held, moving);
  }
  return result;
}

// Give each eligible section one pick per round. For a partial round, take
// the centers of equal-sized bins instead of exhausting the budget at the front.
function spread(groups, remaining, reasons) {
  while (remaining > 0) {
    const eligible = [];
    let fewest = Infinity;
    for (const group of groups) {
      if (group.picks.size > fewest) continue;
      const choices = reasons.map(reason => group.tags.get(reason))
        .filter(sample => sample && !group.picks.has(sample));
      if (!choices.length) continue;
      // Global targets can give some sections a head start in this round.
      if (group.picks.size < fewest) {
        fewest = group.picks.size;
        eligible.length = 0;
      }
      eligible.push({ group, choices });
    }
    if (!eligible.length) break;
    const count = Math.min(remaining, eligible.length);
    for (let i = 0; i < count; i++) {
      const index = Math.floor(((i + 0.5) * eligible.length) / count);
      const { group, choices } = eligible[index];
      // Alternate when both edges or both kinds of activity are available.
      group.picks.add(choices[i % choices.length]);
    }
    remaining -= count;
  }
  return remaining;
}

/**
 * Select original checkFrames samples, in absolute frame order. Reserve a
 * slot per nonempty section, then cover film endpoints and both activity
 * types. Spend extra slots on local edges, activity and remaining middles.
 */
export function budgetFrames(samples, max) {
  if (!Array.isArray(samples)) throw new TypeError('samples must be an array');
  if (!Number.isSafeInteger(max) || max < 0) {
    throw new RangeError('max must be a nonnegative safe integer');
  }
  const ordered = samples.slice().sort((a, b) => a.frame - b.frame);
  if (max >= ordered.length) return ordered;

  const groups = [];
  for (const sample of ordered) {
    const reasons = sample.reason.split('+');
    let group = groups.at(-1);
    // The start tag also separates adjacent sections that reuse an id.
    if (!group || !Object.is(group.id, sample.id) || reasons.includes('start')) {
      group = { id: sample.id, tags: new Map(), picks: new Set() };
      groups.push(group);
    }
    for (const reason of reasons) group.tags.set(reason, sample);
  }
  if (max < groups.length) {
    throw new RangeError(`max (${max}) is below the section count (${groups.length})`);
  }

  let remaining = max - groups.length;
  function reserve(group, sample) {
    if (group.picks.has(sample)) return;
    // The first pick in each section uses its reserved slot, not an extra.
    if (group.picks.size) {
      if (!remaining) return;
      remaining--;
    }
    group.picks.add(sample);
  }
  reserve(groups[0], ordered[0]);
  reserve(groups.at(-1), ordered.at(-1));

  // Allocate the scarcer tag first so a flexible tag cannot take its only
  // free section. Recheck the free slots after the first assignment.
  const roles = ['hold', 'motion'].map(reason => {
    const options = groups.filter(group => group.tags.has(reason));
    const free = options.filter(group => !group.picks.size).length;
    return { reason, options, free };
  });
  roles.sort((a, b) => a.free - b.free || a.options.length - b.options.length);
  for (const { reason, options } of roles) {
    if (!options.length || options.some(group => group.picks.has(group.tags.get(reason)))) continue;
    const fewest = options.reduce((min, group) => Math.min(min, group.picks.size), Infinity);
    const pool = options.filter(group => group.picks.size === fewest);
    // Aim at opposite thirds of the eligible sections, not always the first.
    const index = Math.floor(pool.length * (reason === 'hold' ? 1 : 2) / 3);
    const group = pool[index];
    reserve(group, group.tags.get(reason));
  }

  // A section with no film-wide target uses its middle for a single pick,
  // or its two edges if it gets a second slot.
  const flexible = groups.filter(group => !group.picks.size);
  for (const group of flexible) group.picks.add(group.tags.get('start'));
  remaining = spread(groups, remaining, ['start', 'end']);
  for (const group of flexible) {
    if (group.picks.size === 1) {
      group.picks.clear();
      group.picks.add(group.tags.get('middle'));
    }
  }
  remaining = spread(groups, remaining, ['hold', 'motion']);
  spread(groups, remaining, ['middle']);

  const selected = new Set(groups.flatMap(group => [...group.picks]));
  return ordered.filter(sample => selected.has(sample));
}

/**
 * Insert count film-only frames immediately before web frame insertAt.
 * mapped keeps the input order and metadata: seek the film at frame and
 * the web at sourceFrame. The separate inserted targets have no web match.
 */
export function mapSamples(samples, insertAt, count) {
  if (!Array.isArray(samples)) throw new TypeError('samples must be an array');
  if (!Number.isSafeInteger(insertAt) || insertAt < 0) {
    throw new RangeError('insertAt must be a nonnegative safe integer');
  }
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError('count must be a nonnegative safe integer');
  }
  const end = insertAt + count;
  if (!Number.isSafeInteger(end)) {
    throw new RangeError('Insertion end exceeds the safe integer range');
  }

  const mapped = samples.map(sample => {
    const sourceFrame = sample.frame;
    if (!Number.isSafeInteger(sourceFrame) || sourceFrame < 0) {
      throw new RangeError('Sample frame must be a nonnegative safe integer');
    }
    const frame = sourceFrame < insertAt ? sourceFrame : sourceFrame + count;
    if (!Number.isSafeInteger(frame)) {
      throw new RangeError('Mapped frame exceeds the safe integer range');
    }
    return { ...sample, frame, sourceFrame };
  });

  // Only the edges of [insertAt, end) need review, even for a long insert.
  const inserted = [];
  if (count === 1) {
    inserted.push({ frame: insertAt, sourceFrame: null, reason: 'insert-start+insert-end' });
  } else if (count > 1) {
    inserted.push({ frame: insertAt, sourceFrame: null, reason: 'insert-start' });
    inserted.push({ frame: end - 1, sourceFrame: null, reason: 'insert-end' });
  }
  return { mapped, inserted };
}
