// Two diagonal readings on a square poem, then the initials of the facing translation.

// Hold for the first and last 5% of each reading, including in focus mode.
const HOLD = 0.05;
const READINGS = ['down', 'up', 'initials'];

function smoothstep(value) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export function createGridReading(n) {
  if (!Number.isInteger(n) || n < 2 || n > 20) {
    throw new RangeError('n must be an integer from 2 to 20');
  }

  function reading(localTime) {
    // The integer part counts completed letters; the fraction fades in the next.
    const cursor = n * ((localTime - HOLD) / (1 - 2 * HOLD));
    return Array.from({ length: n }, (_, i) => smoothstep(cursor - i));
  }

  function reader(progress) {
    const phase = 3 * progress || 0;
    return {
      down: reading(phase),
      up: reading(phase - 1),
      initials: reading(phase - 2),
    };
  }

  // Focus uses the entire timeline without changing the three-part reader.
  reader.focus = (which, progress) => {
    if (!READINGS.includes(which)) {
      throw new RangeError('which must be down, up or initials');
    }
    const frame = {};
    for (const key of READINGS) {
      frame[key] = key === which ? reading(progress || 0) : Array(n).fill(0);
    }
    return frame;
  };

  reader.cells = () => {
    const cells = [];
    // Both reader and focus index intensities by row, top to bottom.
    // The historical 'up' key now reads from top right to bottom left.
    for (let i = 0; i < n; i++) {
      cells[i] = { which: 'down', row: i, column: i };
      cells[n + i] = { which: 'up', row: i, column: n - 1 - i };
      cells[2 * n + i] = { which: 'initials', row: i, column: n };
    }
    return cells;
  };

  reader.extract = (rows, initials) => {
    if (!Array.isArray(rows)) throw new TypeError('rows must be an array');
    if (rows.length !== n) throw new RangeError(`expected ${n} rows`);

    function codePoints(value, name) {
      if (typeof value !== 'string') throw new TypeError(`${name} must be a string`);
      const points = Array.from(value);
      if (points.length !== n) {
        throw new RangeError(`${name} must contain ${n} Unicode code points`);
      }
      return points;
    }

    // Add the translation as column n on a private grid, preserving each code point.
    const letters = codePoints(initials, 'initials');
    const grid = Array.from(rows, (line, i) => {
      const points = codePoints(line, `rows[${i}]`);
      points.push(letters[i]);
      return points;
    });
    const text = { down: '', up: '', initials: '' };
    for (const { which, row, column } of reader.cells()) {
      text[which] += grid[row][column];
    }
    return text;
  };

  reader.hit = (u, v, width, height, radiusPx) => {
    if (![u, v, width, height, radiusPx].every(Number.isFinite) ||
        width <= 0 || height <= 0 || radiusPx < 0 ||
        u < 0 || u > 1 || v < 0 || v > 1) {
      return null;
    }

    let nearest = null;
    let bestDistance = Infinity;
    // Each call gets fresh cells. Strict comparison preserves their order on ties.
    for (const cell of reader.cells()) {
      const x = (cell.which === 'initials' ? 44.7 : 5 + 4.64 * cell.column) / 100;
      const y = (26.25 + 6.93 * cell.row) / 100;
      const distance = Math.hypot((u - x) * width, (v - y) * height);
      if (distance < bestDistance) {
        nearest = cell;
        bestDistance = distance;
      }
    }

    // Allow for rounding at the inclusive pixel boundary after normalization.
    const rounding = Number.EPSILON * Math.max(width, height);
    return bestDistance <= radiusPx + rounding ? nearest : null;
  };

  return reader;
}
