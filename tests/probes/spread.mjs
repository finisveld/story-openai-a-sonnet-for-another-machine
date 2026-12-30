// Pass the function itself to page.evaluate. No state is shared between frames.
export function probe() {
  const stack = document.querySelector('.folio-stack');
  const issues = [];
  if (!stack) return { found: false, issues, metrics: {} };

  // clip-path lengths refer to the untransformed border box. Use the rendered
  // rect only to map those lengths through translations and positive scales.
  function box(el) {
    const css = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    function size(axis, sides, fallback) {
      if (!css[axis]?.endsWith('px')) return fallback || rect[axis];
      let n = parseFloat(css[axis]);
      if (css.boxSizing !== 'border-box') {
        for (const side of sides) {
          n += parseFloat(css[`padding${side}`]) || 0;
          n += parseFloat(css[`border${side}Width`]) || 0;
        }
      }
      return n;
    }
    return {
      width: size('width', ['Left', 'Right'], el.offsetWidth),
      height: size('height', ['Top', 'Bottom'], el.offsetHeight),
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
    };
  }

  function opacity(el) {
    if (getComputedStyle(el).visibility !== 'visible') return 0;
    let alpha = 1;
    for (let node = el; node; node = node.parentElement) {
      const css = getComputedStyle(node);
      if (css.display === 'none' || css.contentVisibility === 'hidden') return 0;
      alpha *= Number(css.opacity);
    }
    return alpha;
  }

  const stage = box(stack);
  const { width: w, height: h, rect } = stage;
  const metrics = { stack: stage };
  const result = { found: true, issues, metrics };
  if (!(w && h && rect.width && rect.height)) return result;
  const sx = rect.width / w, sy = rect.height / h;
  const tolerance = 1.5 / Math.min(sx, sy);
  const ratio = poly => area(poly) / (w * h);
  const rectangle = (l, t, r, b) => l < r && t < b ? [[l, t], [r, t], [r, b], [l, b]] : [];
  const frame = rectangle(0, 0, w, h);
  const viewport = rectangle(-rect.left / sx, -rect.top / sy,
    (window.innerWidth - rect.left) / sx, (window.innerHeight - rect.top) / sy);

  // Computed lengths can still be percentages or mixed calc(% +/- px).
  function length(token, base) {
    const value = token.replace(/^calc\((.*)\)$/, '$1').replace(/\s/g, '');
    let sum = 0;
    const rest = value.replace(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:px|%)?/gi, term => {
      sum += parseFloat(term) * (term.endsWith('%') ? base / 100 : 1);
      return '';
    });
    return rest || !value ? NaN : sum;
  }

  function parseClip(path, width, height) {
    if (path === 'none') return rectangle(0, 0, width, height);
    const match = /^(polygon|inset)\((.*)\)$/.exec(path.replace(/\bborder-box\b/g, '').trim());
    if (!match) return null;
    const tokens = str => str.match(/calc\([^)]*\)|[^\s]+/g) || [];
    if (match[1] === 'polygon') {
      const points = match[2].replace(/^\s*(evenodd|nonzero)\s*,/, '').split(',').map(pair => {
        const [x, y] = tokens(pair);
        return [length(x || '', width), length(y || '', height)];
      });
      return points.every(p => p.every(Number.isFinite)) ? points : null;
    }
    const values = tokens(match[2]);
    if (!values.length || values.length > 4) return null;
    // Expand the shorthand before resolving percentages on each axis.
    const [top, right = top, bottom = top, left = right] = values;
    const [t, r, b, l] = [top, right, bottom, left].map((v, i) => length(v, i % 2 ? width : height));
    if (![t, r, b, l].every(Number.isFinite)) return null;
    return rectangle(l, t, width - r, height - b);
  }

  const cross = ([x, y], [u, v], [a, b]) => (u - x) * (b - y) - (v - y) * (a - x);
  function signed(poly) {
    let sum = 0;
    for (let i = 2; i < poly.length; i++) sum += cross(poly[0], poly[i - 1], poly[i]);
    return sum / 2;
  }
  const area = poly => Math.abs(signed(poly));

  // Convex sheet clips, in either winding. An empty mask hides the sheet.
  function intersect(poly, mask) {
    const sign = Math.sign(signed(mask));
    if (!sign || !area(poly)) return [];
    for (let i = 0; i < mask.length && poly.length; i++) {
      const side = p => sign * cross(mask[i], mask[(i + 1) % mask.length], p);
      const out = [];
      let a = poly[poly.length - 1], da = side(a);
      for (const b of poly) {
        const db = side(b);
        if (da * db < 0) {
          const t = da / (da - db);
          out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
        if (db >= 0) out.push(b);
        a = b;
        da = db;
      }
      poly = out;
    }
    return area(poly) ? poly : [];
  }

  function project(poly, { width, height, rect: r }) {
    if (!width || !height) return [];
    return poly.map(([x, y]) => [
      (r.left - rect.left + x * r.width / width) / sx,
      (r.top - rect.top + y * r.height / height) / sy
    ]);
  }

  // A nested leaf can itself be uncut but hidden by a clipped parent.
  function throughParents(poly, el) {
    for (let node = el.parentElement; node && poly.length; node = node.parentElement) {
      const css = getComputedStyle(node);
      if (css.clipPath && css.clipPath !== 'none') {
        const parent = box(node);
        const mask = parseClip(css.clipPath, parent.width, parent.height);
        if (!mask) return null;
        poly = intersect(poly, project(mask, parent));
      }
      if (node === stack) break;
      const clipX = css.overflowX !== 'visible', clipY = css.overflowY !== 'visible';
      if (clipX || clipY) {
        const r = node.getBoundingClientRect();
        poly = intersect(poly, rectangle(clipX ? (r.left - rect.left) / sx : 0,
          clipY ? (r.top - rect.top) / sy : 0, clipX ? (r.right - rect.left) / sx : w,
          clipY ? (r.bottom - rect.top) / sy : h));
      }
    }
    return poly;
  }

  // Sheet points, bounds and areas are in stack-local CSS pixels.
  function measure(el, layout = el && box(el)) {
    if (!el) return null;
    const { width, height, rect: r } = layout;
    const clipPath = getComputedStyle(el).clipPath || 'none';
    const alpha = opacity(el);
    const sheet = { clipPath, opacity: alpha, visible: false, points: [], bounds: null,
      clipRatio: 0, area: 0, ratio: 0, screenRatio: 0, overhang: 0 };
    if (!alpha || !width || !height || !r.width || !r.height) return sheet;
    const local = parseClip(clipPath, width, height);
    if (!local) return { ...sheet, clipRatio: null };
    const cut = intersect(local, rectangle(0, 0, width, height));
    sheet.clipRatio = area(cut) / (width * height);
    if (!cut.length) return sheet;
    // Check the clip itself before clamping it to the stage; descendants
    // such as .bleed can paint past their parent's original border box.
    const projected = throughParents(project(local, layout), el);
    if (!projected) return { ...sheet, clipRatio: null };
    for (const [x, y] of projected) {
      sheet.overhang = Math.max(sheet.overhang, -x, x - w, -y, y - h);
    }
    const points = intersect(intersect(projected, project(rectangle(0, 0, width, height), layout)), frame);
    if (!points.length) return sheet;
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    sheet.points = points;
    sheet.bounds = { left: Math.min(...xs), top: Math.min(...ys),
      right: Math.max(...xs), bottom: Math.max(...ys) };
    sheet.area = area(points);
    sheet.ratio = ratio(points);
    sheet.screenRatio = ratio(intersect(points, viewport));
    sheet.visible = sheet.screenRatio > 0;
    return sheet;
  }

  const frontEl = stack.querySelector('.front');
  const versoEl = stack.querySelector('.verso');
  const frontBox = frontEl && box(frontEl);
  const front = measure(frontEl, frontBox), verso = measure(versoEl);
  Object.assign(metrics, { front, verso, letter: measure(stack.querySelector('.letter')),
    titleLeaf: measure(stack.querySelector('.title-leaf')), carry: measure(stack.querySelector('.carry')) });
  for (const [name, sheet] of [['front', front], ['verso', verso]]) {
    if (!sheet) issues.push(`Missing .${name} in .folio-stack`);
    else if (sheet.clipRatio === null) issues.push(`Unsupported .${name} clip-path: ${sheet.clipPath}`);
  }
  if (!front || !verso) return result;

  // The back overlays the remaining front. Adding both areas would count
  // the overlap twice, and their union need not fill the original rectangle.
  const shared = intersect(verso.points, front.points);
  const overlap = ratio(shared);
  metrics.overlapRatio = overlap;
  metrics.exposedFrontRatio = Math.max(0, front.ratio - overlap);
  metrics.paperRatio = metrics.exposedFrontRatio + verso.ratio;
  metrics.screenPaperRatio = front.screenRatio + verso.screenRatio - ratio(intersect(shared, viewport));
  // Use the local cut (not the fraction scrolled into view) as a progress
  // proxy. Neither a resting dog-ear nor a retiring sliver is a mid-turn.
  metrics.midTurn = front.visible && front.clipRatio > 0.05 && front.clipRatio < 0.95;
  if (!metrics.midTurn) return result;

  for (const [name, sheet] of [['front', front], ['verso', verso]]) {
    if (sheet.overhang > tolerance) issues.push(`.${name} clipped paper exceeds .folio-stack bounds`);
  }
  if (!verso.visible) {
    // A partially off-screen stack can have a valid back outside the viewport.
    if (!verso.ratio && verso.clipRatio !== null) issues.push('No visible .verso during the turn');
    return result;
  }

  const bleed = versoEl.querySelector('.bleed');
  if (!bleed || !opacity(bleed)) {
    issues.push('Missing visible .verso .bleed during the turn');
  } else {
    const css = getComputedStyle(bleed);
    const m = css.transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(css.transform);
    const { a, b, c, d, e, f } = m;
    const determinant = a * d - b * c;
    // Normalize before testing orthogonality. Artwork may be scaled either
    // before or after reflection, so test columns and rows, not det === -1.
    const columns = Math.hypot(a, b) * Math.hypot(c, d);
    const rows = Math.hypot(a, c) * Math.hypot(b, d);
    const orthogonalityError = columns && rows
      ? Math.min(Math.abs(a * c + b * d) / columns, Math.abs(a * b + c * d) / rows) : null;
    const reflected = determinant < 0 && orthogonalityError !== null && orthogonalityError < 0.01;
    metrics.mirror = { transform: css.transform, origin: css.transformOrigin,
      matrix: [a, b, c, d, e, f], determinant, orthogonalityError, reflected };
    if (!reflected) issues.push('.verso .bleed matrix is not a reflection');
  }

  // Compare actual edges, not bounding boxes: even a detached back can lie
  // entirely inside the front. The one non-perimeter front edge is the fold.
  function distanceToEdge([x, y], [ax, ay], [bx, by]) {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy);
  }
  const edges = poly => poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);
  const frontEdges = edges(front.points), backEdges = edges(verso.points);
  const nearest = (p, segments) => Math.min(...segments.map(([a, b]) => distanceToEdge(p, a, b)));
  const uncut = project(rectangle(0, 0, frontBox.width, frontBox.height), frontBox);
  const perimeter = edges(intersect(uncut, frame));
  const crease = frontEdges.filter(([[x, y], [u, v]]) =>
    nearest([(x + u) / 2, (y + v) / 2], perimeter) > tolerance);
  if (crease.length === 1) {
    const [a, b] = crease[0];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    metrics.crease = [a, b];
    metrics.seamGap = Math.max(...[a, mid, b].map(p => nearest(p, backEdges)));
  } else {
    metrics.seamGap = overlap > 0 ? 0 : Math.min(
      ...front.points.map(p => nearest(p, backEdges)), ...verso.points.map(p => nearest(p, frontEdges)));
  }
  if (metrics.seamGap > tolerance) issues.push('Gap between .front and .verso at the crease');
  return result;
}
