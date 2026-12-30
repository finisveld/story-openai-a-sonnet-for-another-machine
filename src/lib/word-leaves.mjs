// Each small slip stands for one glossary entry. A ledger spread fills from the gutter out.
export const spread = Object.freeze({width: 780, height: 420});
// (x, y) is the bottom-left corner. Draw the SVG rect at y - markHeight.
export const markHeight = 3;

const pageWidth = spread.width / 2;
const padding = 30;
const scrollHeight = 2 * spread.height;

function typeset(count, leftCount) {
  // Share a grid across the fold. At capacity each page has 10 columns
  // and 50 rows, with pitches of at least 33 and 7 respectively.
  const columns = Math.ceil(Math.sqrt(leftCount / 5));
  const rows = Math.ceil(leftCount / columns);
  const dx = Math.floor((pageWidth - 2 * padding) / columns);
  const dy = Math.floor((spread.height - 2 * padding) / rows);
  const maxWidth = Math.min(42, dx - 6);
  const firstX = Math.floor((pageWidth - (columns - 1) * dx - maxWidth) / 2);
  const firstY = Math.floor((spread.height - (rows - 1) * dy + markHeight) / 2);

  let seed = 1;
  const marks = [];
  for (let i = 0; i < count; i++) {
    const left = i < leftCount;
    const slot = left ? i : i - leftCount;
    const column = slot % columns;
    const x = firstX + (left ? (columns - 1 - column) * dx : pageWidth + column * dx);
    const y = firstY + Math.floor(slot / columns) * dy;

    // A local, fixed-seed LCG varies word lengths without shifting the column starts.
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const width = Math.round(maxWidth * (0.4 + 0.6 * seed / 2 ** 32));
    marks.push(Object.freeze({x, y, width}));
  }
  return {marks: Object.freeze(marks), columns, firstY, dy};
}

export function createLedger(count) {
  if (typeof count !== 'number') throw new TypeError('count must be a number');
  if (!Number.isInteger(count) || count < 1 || count > 1000) {
    throw new RangeError('count must be an integer in [1, 1000]');
  }

  const leftCount = Math.ceil(count / 2);
  const {marks, columns, firstY, dy} = typeset(count, leftCount);

  function sample(progress) {
    if (typeof progress !== 'number') throw new TypeError('progress must be a number');
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
      throw new RangeError('progress must be in [0, 1]');
    }

    // Recover exact row edges passed as pixel / scrollHeight, without
    // rounding fractional clips or counting a partially exposed row.
    const distance = Math.max(0, progress * scrollHeight);
    const pixel = Math.round(distance);
    const end = progress === pixel / scrollHeight ? pixel : distance;
    const left = Math.min(end, spread.height);
    const right = end - left;

    // Page then row order makes fully exposed marks a prefix, even at ties.
    let lo = 0;
    let hi = marks.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const clip = mid < leftCount ? left : right;
      if (marks[mid].y <= clip) lo = mid + 1;
      else hi = mid;
    }
    return Object.freeze({visible: lo, left, right});
  }

  // Hit-test in spread coordinates, including the outer edges and page margins.
  function atRow(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) ||
        x < 0 || x > spread.width || y < 0 || y > spread.height) return null;

    const right = x >= pageWidth;
    const start = right ? leftCount : 0;
    const end = right ? count : leftCount;
    if (start === end) return null;

    // Switch just past the midpoint between row bottoms (ties go up).
    // Clamp to this page's own last row, which can be shorter or missing.
    const nearest = Math.ceil((y - firstY - dy / 2) / dy);
    const lastRow = Math.floor((end - start - 1) / columns);
    const row = Math.max(0, Math.min(nearest, lastRow));
    const index = start + row * columns;

    // Divide once, after the page offset, to match sample's exact pixel test.
    const edge = (right ? spread.height : 0) + marks[index].y;
    return Object.freeze({
      progress: edge / scrollHeight,
      first: index + 1,
      last: Math.min(index + columns, end),
    });
  }

  return Object.freeze({marks, sample, atRow});
}
