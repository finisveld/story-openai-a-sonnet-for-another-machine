// Match readingSchedule's non-drop timecodes without wrapping elapsed hours.
function timecode(frame, fps) {
  const seconds = Math.floor(frame / fps);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60, frame % fps]
    .map(value => String(value).padStart(2, '0'))
    .join(':');
}

function expect(value, expected, path) {
  if (value !== expected) throw new RangeError(`${path}: expected ${expected}`);
}

// Each level partitions its parent range exactly. Equal endpoints are valid.
function checkPartition(rows, path, startKey, start, end, seen) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new TypeError(`${path}: expected a non-empty array`);
  }
  let cursor = start;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const at = `${path}[${i}]`;
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new TypeError(`${at}: expected an object`);
    }
    const { id, endFrame } = row;
    if (typeof id !== 'string' || !id.trim() || /[\0\uD800-\uDFFF]/u.test(id)) {
      throw new TypeError(`${at}.id: expected a non-blank Unicode string without NUL`);
    }
    if (seen.has(id)) throw new RangeError(`${at}.id: duplicate ID ${id}`);
    seen.add(id);

    expect(row[startKey], cursor, `${at}.${startKey}`);
    if (!Number.isSafeInteger(endFrame) || endFrame < cursor || endFrame > end) {
      throw new RangeError(`${at}.endFrame: expected an integer in [${cursor}, ${end}]`);
    }
    cursor = endFrame;
  }
  expect(cursor, end, `${path}[${rows.length - 1}].endFrame`);
}

function checkSheet(sheet, side, fps) {
  if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet)) {
    throw new TypeError(`${side}: expected a reading schedule`);
  }
  const { frames, groups } = sheet;
  if (!Number.isSafeInteger(frames) || frames <= 0) {
    throw new RangeError(`${side}.frames: expected a positive safe integer`);
  }
  checkPartition(groups, `${side}.groups`, 'firstFrame', 0, frames, new Set());

  // A group takes its first section's ID. Section IDs are unique across groups.
  const sectionIds = new Set();
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    const path = `${side}.groups[${i}]`;
    const { firstFrame, endFrame, sections } = group;
    checkPartition(sections, `${path}.sections`, 'startFrame', firstFrame, endFrame, sectionIds);
    expect(group.id, sections[0].id, `${path}.id`);
    expect(group.from, sections[0].id, `${path}.from`);
    expect(group.to, sections.at(-1).id, `${path}.to`);
    expect(group.startTime, timecode(firstFrame, fps), `${path}.startTime at ${fps} fps`);
    expect(group.endTime, timecode(endFrame, fps), `${path}.endTime at ${fps} fps`);
  }
}

function checkAlignment(left, right, path) {
  expect(right.length, left.length, `b.${path}.length`);
  for (let i = 0; i < left.length; i++) {
    expect(right[i].id, left[i].id, `b.${path}[${i}].id`);
  }
}

function difference(left, right) {
  return { left, right, delta: right - left };
}

/** Compare aligned half-open frame ranges, independently of localized titles. */
export function compareSheets(a, b, fps) {
  if (!Number.isInteger(fps) || fps <= 0 || fps > 2_147_483_647) {
    throw new RangeError('fps must be a positive signed 32-bit integer');
  }
  checkSheet(a, 'a', fps);
  checkSheet(b, 'b', fps);
  checkAlignment(a.groups, b.groups, 'groups');

  const groups = a.groups.map((left, i) => {
    const right = b.groups[i];
    checkAlignment(left.sections, right.sections, `groups[${i}].sections`);
    const sections = left.sections.map((section, j) => {
      const other = right.sections[j];
      return {
        id: section.id,
        ...difference(section.endFrame - section.startFrame, other.endFrame - other.startFrame),
      };
    });
    return {
      id: left.id,
      ...difference(left.endFrame - left.firstFrame, right.endFrame - right.firstFrame),
      sections,
    };
  });
  return { groups, totals: difference(a.frames, b.frames) };
}
