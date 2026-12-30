// Playwright serializes this function, not the surrounding module.
export function probe() {
  const issues = [];
  const dates = Array.from(document.querySelectorAll('.type-date'));
  if (!dates.length) return { found: false, issues, metrics: {} };

  const tolerance = 1; // Local CSS pixel, independent of the card's screen scale.
  const viewport = {
    top: 0, left: 0,
    bottom: document.documentElement.clientHeight,
    right: document.documentElement.clientWidth,
  };
  const painted = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });

  // An affine transform preserves the center of a rectangle, NOT the corners
  // of its screen bounding box. Build a local border-box -> screen map using
  // that center (including layout, scroll, transform origins and translations)
  // and the composed linear axes. Prefer fractional used sizes to rounded offsets.
  const frames = new Map();
  function frame(el) {
    if (frames.has(el)) return frames.get(el);
    const parent = el.parentElement && frame(el.parentElement);
    const css = getComputedStyle(el);
    const screen = el.getBoundingClientRect();
    const px = key => parseFloat(css[key]) || 0;
    function size(key, start, end, fallback) {
      const value = parseFloat(css[key]);
      if (!Number.isFinite(value)) return fallback;
      if (css.boxSizing === 'border-box') return value;
      const extra = side => px(`padding${side}`) + px(`border${side}Width`);
      return value + extra(start) + extra(end);
    }
    const width = size('width', 'Left', 'Right', el.offsetWidth);
    const height = size('height', 'Top', 'Bottom', el.offsetHeight);
    const clip = {
      left: px('borderLeftWidth'), right: width - px('borderRightWidth'),
      top: px('borderTopWidth'), bottom: height - px('borderBottomWidth'),
    };

    // Individual rotate and scale precede transform and aren't in its matrix.
    let axes = parent ? parent.map : new DOMMatrixReadOnly();
    if (css.rotate && css.rotate !== 'none') {
      axes = axes.rotate(parseFloat(css.rotate.split(' ').at(-1)));
    }
    if (css.scale && css.scale !== 'none') {
      const [x, y = x] = css.scale.split(' ').map(Number);
      axes = axes.scale(x, y);
    }
    if (css.transform !== 'none') axes = axes.multiply(new DOMMatrixReadOnly(css.transform));
    const map = new DOMMatrixReadOnly([
      axes.a, axes.b, axes.c, axes.d,
      (screen.left + screen.right) / 2, (screen.top + screen.bottom) / 2,
    ]).translate(-width / 2, -height / 2);
    const result = { el, parent, css, screen, width, height, clip, map, inverse: map.inverse() };
    frames.set(el, result);
    return result;
  }

  // Cancel shared transforms BEFORE taking extents. Compare i's in their span
  // and adjacent spans in the common date frame, never in screen axes.
  function bounds(item, reference) {
    const m = reference.inverse.multiply(item.map);
    const center = m.transformPoint({ x: item.width / 2, y: item.height / 2 });
    const width = Math.abs(m.a) * item.width + Math.abs(m.c) * item.height;
    const height = Math.abs(m.b) * item.width + Math.abs(m.d) * item.height;
    return { left: center.x - width / 2, right: center.x + width / 2,
      top: center.y - height / 2, bottom: center.y + height / 2, height };
  }

  // Check the stationary window against each outer clip in that clip's axes.
  // A moving i is supposed to extend beyond the window, even at rest.
  function cutOutside(cell) {
    function cut(r, box, x, y) {
      return (x && (r.left < box.left - tolerance || r.right > box.right + tolerance)) ||
        (y && (r.top < box.top - tolerance || r.bottom > box.bottom + tolerance));
    }
    if (cut(cell.screen, viewport, true, true)) return true;
    for (let p = cell.parent; p && p.el !== document.documentElement; p = p.parent) {
      if (p.el === document.body && p.parent.css.overflow === 'visible') break;
      const x = p.css.overflowX !== 'visible', y = p.css.overflowY !== 'visible';
      if ((x || y) && cut(bounds(cell, p), p.clip, x, y)) return true;
    }
    return false;
  }

  function measure(span, date, report) {
    const rows = Array.from(span.querySelectorAll('i'));
    const digits = rows.map(row => row.textContent.trim());
    const offset = getComputedStyle(span).getPropertyValue('--offset').trim();
    const pct = /^[+-]?(?:\d+|\d*\.\d+)(?:e[+-]?\d+)?%$/i.test(offset)
      ? Number(offset.slice(0, -1)) : NaN;
    const offsetPct = Number.isFinite(pct) ? pct : null;
    const col = { digits, offset, offsetPct, phase: null, visibleDigit: null, focused: false };
    if (offsetPct === null || Math.abs(pct) > 100) report(`--offset 百分数无效：${offset}`);
    if (rows.length !== 2 || !digits.every(d => /^\d$/.test(d))) {
      report(`应有两个单个数字的 i，读到 ${JSON.stringify(digits)}`);
      return col;
    }

    const cell = frame(span);
    const box = cell.clip;
    const height = box.bottom - box.top;
    if (!Number.isFinite(cell.inverse.a) || height <= 0 || box.right <= box.left || !painted(span)) {
      report('裁切框不可见或变换不可逆');
      return col;
    }
    const clipped = cell.css.overflowY !== 'visible';
    const cut = cutOutside(cell);
    if (!clipped) report('span 未裁切第二行');
    if (cut) report('数字格被外层或视口截断');
    const rects = rows.map(row => bounds(frame(row), cell));
    const [a, b] = rects;
    const visiblePx = rects.map((r, i) => {
      if (!painted(rows[i]) || Math.min(r.right, box.right) <= Math.max(r.left, box.left)) return 0;
      return Math.max(0, Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top));
    });
    col.visiblePx = visiblePx;
    if (!visiblePx[0] && !visiblePx[1]) {
      report('裁切框内没有可见数字');
      return col;
    }

    // Read the dominant row independently of --offset. At half a row choose
    // the later year; inverse projection can perturb a tie by sub-layout noise.
    const winner = visiblePx[1] + 0.001 >= visiblePx[0] ? 1 : 0;
    const center = (box.top + box.bottom) / 2;
    const shift = r => center - (r.top + r.bottom) / 2;
    col.visibleDigit = digits[winner];
    col.phase = shift(a) / height;
    col.focused = clipped && !cut && Math.abs(shift(rects[winner])) <= tolerance &&
      visiblePx[winner] >= height - tolerance && visiblePx[1 - winner] <= tolerance;
    const slot = bounds(cell, date);
    col.cell = { top: slot.top, height: slot.height, left: slot.left, right: slot.right };

    if (rects.some(r => Math.abs(r.height - height) > tolerance) ||
        Math.abs(a.bottom - b.top) > tolerance ||
        Math.abs(visiblePx[0] + visiblePx[1] - height) > tolerance) {
      report('两行未连续叠放或裁切高度不是一格');
    }
    if (Math.abs((a.left + a.right - b.left - b.right) / 2) > tolerance ||
        rects.some(r => r.left < box.left - tolerance || r.right > box.right + tolerance)) {
      report('数字横向错位或被截断');
    }
    // Both i's translate by a signed percentage of their own one-row height.
    if (offsetPct !== null && rects.some((r, i) =>
      Math.abs(r.top - box.top - (i + pct / 100) * height) > tolerance)) {
      report(`实际位移与 --offset ${offset} 不符`);
    }
    if (digits[0] === digits[1] && offsetPct !== null && pct !== 0) report('未进位的数字不应移动');
    if ((digits[0] === digits[1] || pct === 0 || Math.abs(pct) === 100) && !col.focused) {
      report('静止位未居中或仍有另一行露出');
    }
    return col;
  }

  function inspect(date, index) {
    const report = message => issues.push(`.type-date[${index}] ${message}`);
    const spans = Array.from(date.querySelectorAll('span'));
    if (spans.length !== 4) report(`应有四位，实际 ${spans.length} 位`);
    const reference = frame(date);
    const columns = spans.map((span, i) => measure(span, reference, msg => report(`第 ${i + 1} 位：${msg}`)));
    function read(getDigit) {
      const digits = columns.map(getDigit);
      return digits.length === 4 && digits.every(d => /^\d$/.test(d)) ? Number(digits.join('')) : null;
    }
    const currentYear = read(c => c.digits[0]);
    const nextYear = read(c => c.digits[1]);
    const year = read(c => c.visibleDigit);
    if ([year, currentYear, nextYear].some(y => y !== null && (y < 1949 || y > 2026))) {
      report(`年份超出 1949–2026：屏幕 ${year}，两行 ${currentYear} → ${nextYear}`);
    }
    if (currentYear !== null && nextYear !== null) {
      if (nextYear !== currentYear && nextYear !== currentYear + 1) {
        report(`进位交接错误：${currentYear} → ${nextYear}`);
      }
      if (year !== null && year !== currentYear && year !== nextYear) {
        report(`进位时混读出 ${year}，应为 ${currentYear} 或 ${nextYear}`);
      }
    }

    const changing = c => c.digits.length === 2 && c.digits[0] !== c.digits[1];
    for (let i = 1; i < columns.length; i++) {
      const left = columns[i - 1], right = columns[i];
      const a = left.cell, b = right.cell;
      if (a && b && (a.right > b.left + tolerance || Math.abs(a.top - b.top) > tolerance ||
          Math.abs(a.height - b.height) > tolerance)) {
        report(`第 ${i}、${i + 1} 位错位或重叠`);
      }
      // Check every boundary even when both columns still show the old year.
      // 1999 -> 2000 has three such boundaries, not just the last.
      if (changing(left) && changing(right)) {
        const cssDrift = left.offsetPct !== null && right.offsetPct !== null &&
          Math.abs(left.offsetPct - right.offsetPct) > 0.01;
        const localDrift = a && b &&
          Math.abs(left.phase - right.phase) * Math.min(a.height, b.height) > tolerance;
        if (cssDrift || localDrift) {
          report(`${currentYear} → ${nextYear} 第 ${i}、${i + 1} 位进位相位不同步`);
        }
      }
    }
    const focused = columns.length === 4 && columns.every(c => c.focused);
    return { year, currentYear, nextYear, digitCount: columns.length, focused, columns };
  }

  // Ignore hidden language/layout copies, but report a mounted, invisible scene.
  const visible = dates.filter(date => {
    const r = date.getBoundingClientRect();
    return painted(date) && r.right > 0 && r.left < viewport.right && r.bottom > 0 && r.top < viewport.bottom;
  });
  if (!visible.length) issues.push('.type-date 不在可见画面内');
  const [metrics, ...otherDates] = (visible.length ? visible : dates.slice(0, 1)).map(inspect);
  if (otherDates.length) metrics.otherDates = otherDates;
  return { found: true, issues, metrics };
}
