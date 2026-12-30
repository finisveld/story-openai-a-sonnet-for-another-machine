export function probe() {
  const art = document.querySelector('.letters-art');
  if (!art) return { found: false, issues: [], metrics: {} };

  const issues = [], pairs = [];
  const frame = art.getBoundingClientRect();
  const edges = [([x]) => x - frame.left, ([x]) => frame.right - x,
    ([, y]) => y - frame.top, ([, y]) => frame.bottom - y];
  const screen = [([x]) => x, ([x]) => innerWidth - x, ([, y]) => y, ([, y]) => innerHeight - y];
  const style = getComputedStyle(art);
  if (style.overflowX !== 'visible') screen.push(edges[0], edges[1]);
  if (style.overflowY !== 'visible') screen.push(edges[2], edges[3]);

  function paint(color, opacity) {
    if (color === 'none' || color === 'transparent') return 0;
    const alpha = color.match(/(?:^rgba\(.*,|\/)\s*([\d.]+)\)$/);
    const value = opacity.endsWith('%') ? parseFloat(opacity) / 100 : Number(opacity);
    return value * Number(alpha?.[1] ?? 1);
  }

  function opacityOf(el) {
    const s = getComputedStyle(el);
    if (s.visibility !== 'visible' || el.closest('defs, symbol, clipPath, mask, marker, pattern')) return 0;
    let alpha = Math.max(paint(s.fill, s.fillOpacity),
      parseFloat(s.strokeWidth) > 0 ? paint(s.stroke, s.strokeOpacity) : 0);
    for (let node = el; node && alpha > 0; node = node.parentElement) {
      const css = getComputedStyle(node);
      if (css.display === 'none' || css.contentVisibility === 'hidden') return 0;
      alpha *= Number(css.opacity);
    }
    return alpha;
  }

  // Positive winding makes every inward edge distance non-negative inside.
  function area(poly) {
    return poly.reduce((sum, [x, y], i) => {
      const [u, v] = poly[(i + 1) % poly.length];
      return sum + x * v - y * u;
    }, 0) / 2;
  }

  function sides(poly) {
    return poly.flatMap(([x, y], i) => {
      const [u, v] = poly[(i + 1) % poly.length];
      const dx = u - x, dy = v - y, length = Math.hypot(dx, dy);
      if (!length) return []; // a clipped vertex can coincide with a viewport corner
      return ([a, b]) => (dx * (b - y) - dy * (a - x)) / length;
    });
  }

  function clip(poly, planes) {
    for (const side of planes) {
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const da = side(a), db = side(b);
        if (da >= 0) out.push(a);
        if (da * db < 0) out.push(a.map((x, j) => x + (b[j] - x) * da / (da - db)));
      }
      poly = out;
    }
    return poly;
  }

  function measure(tag) {
    const items = [];
    art.querySelectorAll(tag).forEach((el, index) => {
      const opacity = opacityOf(el);
      if (!(opacity > 0)) return;
      const m = el.getScreenCTM();
      if (!m) return;
      const { x, y, width: w, height: h } = el.getBBox();
      const quad = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([u, v]) =>
        [m.a * u + m.c * v + m.e, m.b * u + m.d * v + m.f]);
      if (area(quad) < 0) quad.reverse();
      const polygon = clip(quad, screen);
      const areaPx2 = area(polygon);
      if (!(areaPx2 > 1e-8)) return;
      const edgePx = Math.min(...edges.flatMap(side => quad.map(side)));
      items.push({ id: `${tag}${index}`, opacity, edgePx, areaPx2, polygon });
    });
    return items;
  }

  const names = measure('text'), letters = measure('path');
  const gap = (planes, poly) => Math.max(...planes.map(side => -Math.max(...poly.map(side))));
  function compare(a, b, bothNames) {
    const sa = sides(a.polygon), sb = sides(b.polygon);
    // Positive: separation lower bound. Negative: penetration depth, with sign.
    const axisGapPx = Math.max(gap(sa, b.polygon), gap(sb, a.polygon));
    const overlapPx2 = Math.abs(area(clip(a.polygon, sb)));
    const opacity = [a.opacity, b.opacity];
    pairs.push({ a: a.id, b: b.id, opacity, axisGapPx, overlapPx2 });
    if (bothNames && Math.min(...opacity) >= 0.5 && axisGapPx < -1 && overlapPx2 > 1) {
      issues.push(`Name overlap ${a.id}/${b.id}: ${overlapPx2.toFixed(2)} CSS px²`);
    }
  }
  names.forEach((a, i) => {
    for (const b of names.slice(i + 1)) compare(a, b, true);
    for (const b of letters) compare(a, b, false);
  });
  return { found: true, issues, metrics: { widthPx: frame.width, heightPx: frame.height, names, letters, pairs } };
}
