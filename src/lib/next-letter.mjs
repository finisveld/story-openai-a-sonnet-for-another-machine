// Reversible typesetting study for an interactive publication.
export function choicesAfter(lines, prefix) {
  if (typeof prefix !== 'string' || prefix.length === 0) {
    throw new TypeError('prefix must be a non-empty string');
  }

  const pattern = Array.from(prefix);
  const failure = new Array(pattern.length).fill(0);

  // KMP fallback keeps the longest suffix that still matches a prefix.
  function advance(matched, glyph) {
    while (matched > 0 && pattern[matched] !== glyph) {
      matched = failure[matched - 1];
    }
    return pattern[matched] === glyph ? matched + 1 : matched;
  }

  for (let i = 1; i < pattern.length; i++) {
    failure[i] = advance(failure[i - 1], pattern[i]);
  }

  const counts = new Map();
  let total = 0;
  for (const line of lines) {
    let matched = 0;
    for (const glyph of line) {
      if (glyph === '\n' || glyph === '\r' || glyph === '\u2028' || glyph === '\u2029') {
        matched = 0;
        continue;
      }

      // Count only when a successor arrives, then reuse it for overlapping matches.
      if (matched === pattern.length) {
        counts.set(glyph, (counts.get(glyph) ?? 0) + 1);
        total++;
        matched = failure[matched - 1];
      }
      matched = advance(matched, glyph);
    }
  }

  // Stable sorting preserves the Map's first-seen order for ties.
  return Array.from(counts, ([glyph, count]) => ({ glyph, count, share: count / total }))
    .sort((a, b) => b.count - a.count);
}

// The aggregate has no positions. Index the printed cells separately, once
// per prefix, keeping the prefix and successor inks independent on overlaps.
function indexInk(rows, prefix) {
  const key = Array.from(prefix);
  const borders = [0];
  function extend(size, glyph) {
    while (size && key[size] !== glyph) size = borders[size - 1];
    return key[size] === glyph ? size + 1 : 0;
  }
  for (let i = 1; i < key.length; i++) {
    borders.push(extend(borders[i - 1], key[i]));
  }

  const underlines = [];
  const circles = [];
  for (const cells of rows) {
    let size = 0;
    let covered = 0;
    for (let i = 0; i + 1 < cells.length; i++) {
      size = extend(size, cells[i].textContent);
      if (size !== key.length) continue;
      // Only visit newly covered cells, even for long runs of one glyph.
      for (let j = Math.max(covered, i + 1 - size); j <= i; j++) {
        underlines.push(cells[j]);
      }
      covered = i + 1;
      circles.push(cells[i + 1]);
      size = borders[size - 1];
    }
  }
  return { underlines, circles };
}

function tallyDensity(length) {
  if (!length) return 'empty';
  if (length <= 3) return 'normal';
  if (length <= 8) return 'compact';
  return 'dense';
}

// Only the disposer lives on the root; two books never share playback state.
const releaseChoices = Symbol('release choices');

export function mountChoices(root) {
  root[releaseChoices]?.();
  const output = root.querySelector('[data-choice-counts]');
  const buttons = Array.from(root.querySelectorAll('[data-choice-prefix]'))
    .filter((button) => button.getAttribute('data-choice-prefix'));
  if (!output || !buttons.length) return { paint() {}, destroy() {} };

  // LessonChoices prints one span per code point and splits hard line breaks.
  const rows = Array.from(root.querySelectorAll('[data-choice-line]'),
    (line) => Array.from(line.children));
  const lines = rows.map((cells) => cells.map((cell) => cell.textContent).join(''));
  const panels = root.querySelectorAll('[data-choice-panel]');
  const doc = root.ownerDocument;
  const entries = buttons.map((button, index) => {
    const prefix = button.getAttribute('data-choice-prefix');
    const counts = choicesAfter(lines, prefix);
    const items = counts.map(({ glyph, count }) => {
      const item = doc.createElement('li');
      const letter = doc.createElement('bdi');
      const times = doc.createElement('span');
      letter.textContent = glyph === ' ' ? '␣' : glyph;
      if (glyph === ' ') letter.title = output.getAttribute('data-space');
      times.textContent = `× ${count}`;
      item.append(letter, times);
      return item;
    });
    if (!items.length) {
      const empty = doc.createElement('li');
      empty.textContent = output.getAttribute('data-empty');
      items.push(empty);
    }
    return {
      button, items, ...indexInk(rows, prefix),
      density: tallyDensity(counts.length),
      choose: () => show(index, null),
    };
  });

  let current = null;
  let traced = null;
  let lastProgress = 0;
  let destroyed = false;

  function mark(entry, on) {
    entry.button.setAttribute('aria-pressed', String(on));
    for (const cell of entry.underlines) cell.toggleAttribute('data-underline', on);
    for (const cell of entry.circles) cell.toggleAttribute('data-circle', on);
  }

  function show(index, phase) {
    if (destroyed) return;
    const entry = entries[index];
    if (current !== entry) {
      if (current) mark(current, false);
      current = entry;
      mark(entry, true);
      output.setAttribute('data-density', entry.density);
      output.replaceChildren(...entry.items);
    }
    // The reading mark moves through real occurrences, not a sample or odds.
    const hits = entry.circles;
    const next = phase === null || !hits.length ? null
      : hits[Math.min(Math.floor(phase * hits.length), hits.length - 1)];
    if (next !== traced) {
      traced?.removeAttribute('data-trace');
      traced = next;
      traced?.setAttribute('data-trace', '');
    }
  }

  function paint(t) {
    if (destroyed || !Number.isFinite(t)) return;
    const progress = Math.max(0, Math.min(1, t));
    // A stationary host may repaint every frame after a manual selection.
    if (progress === lastProgress) return;
    lastProgress = progress;
    const position = progress * entries.length;
    const index = Math.min(Math.floor(position), entries.length - 1);
    show(index, position - index);
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    for (const { button, choose } of entries) button.removeEventListener('click', choose);
    for (const panel of panels) panel.hidden = true;
    traced?.removeAttribute('data-trace');
    if (current) mark(current, false);
    output.replaceChildren();
    output.removeAttribute('data-density');
    delete root[releaseChoices];
  }

  for (const { button, choose } of entries) button.addEventListener('click', choose);
  show(0, 0);
  for (const panel of panels) panel.hidden = false;
  root[releaseChoices] = destroy;
  return { paint, destroy };
}
