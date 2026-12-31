// Compare an already-rendered chapter timeline with the planned global sheet.
// No insertion or normalization is performed: frame ranges and Unicode strings
// are compared exactly as supplied.

function isText(value) {
  return typeof value === 'string' && value.trim() !== '' && !/[\0\uD800-\uDFFF]/u.test(value);
}

function isFrame(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function addIssue(issues, message) {
  issues.push(message);
}

function appendFrame(offset, value) {
  if (!isFrame(offset) || !isFrame(value) || !Number.isSafeInteger(offset + value)) return undefined;
  return offset + value;
}

function flattenParts(parts, issues, offsets) {
  const chapters = [];
  if (!Array.isArray(parts) || parts.length === 0) {
    addIssue(issues, 'parts must be a non-empty array');
    return { chapters, frames: undefined };
  }

  let partOffset = 0;
  let totalSafe = true;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const label = `parts[${i}]`;
    if (!isObject(part)) {
      addIssue(issues, `${label} must be an object`);
      continue;
    }

    if (!isText(part.file)) addIssue(issues, `${label}.file must be a non-blank Unicode string`);
    const validFrames = isFrame(part.frames) && part.frames > 0;
    if (!validFrames) addIssue(issues, `${label}.frames must be a positive safe integer`);
    const count = validFrames ? part.frames : undefined;
    const local = part.chapters;
    if (!Array.isArray(local) || local.length === 0) {
      addIssue(issues, `${label}.chapters must be a non-empty array`);
      if (validFrames) {
        const next = appendFrame(partOffset, count);
        if (next === undefined) totalSafe = false;
        else partOffset = next;
      }
      continue;
    }

    let cursor = 0;
    for (let j = 0; j < local.length; j++) {
      const chapter = local[j];
      const chapterLabel = `${label}.chapters[${j}]`;
      if (!isObject(chapter)) {
        addIssue(issues, `${chapterLabel} must be an object`);
        continue;
      }
      const { id, title, start, end } = chapter;
      if (!isText(id)) addIssue(issues, `${chapterLabel}.id must be a non-blank Unicode string`);
      if (!isText(title)) addIssue(issues, `${chapterLabel}.title must be a non-blank Unicode string`);

      const validRange = isFrame(start) && isFrame(end) && end > start;
      if (!validRange) {
        addIssue(issues, `${chapterLabel} must be a positive integer frame range`);
      } else {
        if (start !== cursor) addIssue(issues, `${chapterLabel} is not continuous at frame ${cursor}`);
        if (count !== undefined && end > count) {
          addIssue(issues, `${chapterLabel} ends beyond ${label}.frames`);
        }
      }

      const globalStart = appendFrame(partOffset, start);
      const globalEnd = appendFrame(partOffset, end);
      if (globalStart !== undefined) offsets.push(globalStart);
      chapters.push({
        id, title, start: globalStart, end: globalEnd, part: i,
      });
      if (validRange) cursor = end;
    }
    if (count !== undefined && cursor !== count) {
      addIssue(issues, `${label}.chapters must cover [0, ${count})`);
    }

    if (validFrames) {
      const next = appendFrame(partOffset, count);
      if (next === undefined) totalSafe = false;
      else partOffset = next;
    }
  }
  return { chapters, frames: totalSafe ? partOffset : undefined };
}

function flattenMaster(master, issues) {
  if (!isObject(master)) {
    addIssue(issues, 'master must be an object');
    return { chapters: [], frames: undefined };
  }
  const { frames, chapters: source } = master;
  const validFrames = isFrame(frames) && frames > 0;
  if (!validFrames) addIssue(issues, 'master.frames must be a positive safe integer');
  if (!Array.isArray(source) || source.length === 0) {
    addIssue(issues, 'master.chapters must be a non-empty array');
    return { chapters: [], frames: validFrames ? frames : undefined };
  }

  const chapters = [];
  let cursor = 0;
  for (let i = 0; i < source.length; i++) {
    const chapter = source[i];
    const label = `master.chapters[${i}]`;
    if (!isObject(chapter)) {
      addIssue(issues, `${label} must be an object`);
      continue;
    }
    const { id, title, start, end } = chapter;
    if (!isText(id)) addIssue(issues, `${label}.id must be a non-blank Unicode string`);
    if (!isText(title)) addIssue(issues, `${label}.title must be a non-blank Unicode string`);
    const validRange = isFrame(start) && isFrame(end) && end > start;
    if (!validRange) {
      addIssue(issues, `${label} must be a positive integer frame range`);
    } else {
      if (start !== cursor) addIssue(issues, `${label} is not continuous at frame ${cursor}`);
      if (validFrames && end > frames) addIssue(issues, `${label} ends beyond master.frames`);
      cursor = end;
    }
    chapters.push({ id, title, start, end });
  }
  if (validFrames && cursor !== frames) {
    addIssue(issues, `master.chapters must cover [0, ${frames})`);
  }
  return { chapters, frames: validFrames ? frames : undefined };
}

function compareChapterLists(actual, expected, issues) {
  const length = Math.max(actual.length, expected.length);
  for (let i = 0; i < length; i++) {
    const got = actual[i];
    const want = expected[i];
    if (!got) {
      addIssue(issues, `Missing chapter ${i}: expected ${String(want.id)}`);
      continue;
    }
    if (!want) {
      addIssue(issues, `Unexpected chapter ${i}: got ${String(got.id)}`);
      continue;
    }
    if (got.id !== want.id) {
      addIssue(issues, `Chapter ${i} ID mismatch: expected ${String(want.id)}, got ${String(got.id)}`);
    }
    if (got.title !== want.title) {
      addIssue(issues, `Chapter ${i} title mismatch for ${String(got.id)}`);
    }
    if (got.start !== want.start || got.end !== want.end) {
      addIssue(issues, `Chapter ${i} boundary mismatch for ${String(got.id)}: expected [${String(want.start)}, ${String(want.end)}), got [${String(got.start)}, ${String(got.end)})`);
    }
  }
}

// Check the decoded ranges independently of the editing plan. A stale print
// can have matching frame totals and still cut the quotation in half.
export function seriesIssues(chapters, expectedStart) {
  const issues = [];
  const matches = chapters.filter(chapter => chapter.id === 'ident');
  if (matches.length !== 1) {
    addIssue(issues, `ident must occur exactly once; found ${matches.length}`);
    return issues;
  }
  const [ident] = matches;
  if (ident.part !== undefined && ident.part !== 0) addIssue(issues, 'ident must be in the first part');
  if (ident.end - ident.start !== 48) addIssue(issues, 'ident must span exactly 48 frames');
  if (expectedStart !== undefined && ident.start !== expectedStart) {
    addIssue(issues, 'ident must begin on the first frame of the reader ident');
  }
  const position = chapters.indexOf(ident);
  const title = chapters[position - 1], next = chapters[position + 1];
  if (title?.id !== 'report-title' || title.end !== ident.start ||
      next?.id !== 'textbook' || next.start !== ident.end ||
      chapters.some(c => c.id === 'reply-resume')) {
    addIssue(issues, 'expected a continuous report-title, ident, textbook sequence');
  }
  return issues;
}

/**
 * Compare flattened print chapters with an existing global master sheet.
 * offsets contains the global start of every print chapter, in print order.
 */
export function comparePrints(parts, master) {
  const issues = [];
  const offsets = [];
  const actual = flattenParts(parts, issues, offsets);
  const expected = flattenMaster(master, issues);

  if (actual.frames !== undefined && expected.frames !== undefined && actual.frames !== expected.frames) {
    addIssue(issues, `Frame total mismatch: expected ${expected.frames}, got ${actual.frames}`);
  }
  compareChapterLists(actual.chapters, expected.chapters, issues);
  issues.push(...seriesIssues(actual.chapters));
  return { issues, offsets };
}
