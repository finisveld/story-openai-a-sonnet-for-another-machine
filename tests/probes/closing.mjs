export function probe() {
  const leaf = document.querySelector('.last-leaf');
  if (!leaf) return { found: false, issues: [], metrics: {} };

  const issues = new Set();
  const page = leaf.getBoundingClientRect();
  const css = getComputedStyle(leaf);
  const left = page.left + leaf.clientLeft + parseFloat(css.paddingLeft);
  const right = page.left + leaf.clientLeft + leaf.clientWidth - parseFloat(css.paddingRight);
  const visibility = { opacityProperty: true, visibilityProperty: true };
  const range = document.createRange();
  const placed = [];
  const eps = 1; // Ignore subpixel contact between neighboring font boxes.
  const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > eps &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > eps;

  function checkEdges(n, rect, parent) {
    if (rect.left < left - eps || rect.right > right + eps) issues.add(`Line ${n}: outside leaf width`);
    // A scrollable page is not a vertical clip. Check actual clipping ancestors only.
    for (let el = parent; el && el !== document.body; el = el.parentElement) {
      const s = getComputedStyle(el);
      if (s.display === 'inline' || s.display === 'contents') continue;
      const clipX = s.overflowX === 'hidden' || s.overflowX === 'clip';
      const clipY = s.overflowY === 'hidden' || s.overflowY === 'clip';
      if (!clipX && !clipY) continue;
      const box = el.getBoundingClientRect();
      const x = box.left + el.clientLeft;
      const y = box.top + el.clientTop;
      if (clipX && (rect.left < x - eps || rect.right > x + el.clientWidth + eps))
        issues.add(`Line ${n}: text clipped horizontally by ${el.localName}`);
      if (clipY && (rect.top < y - eps || rect.bottom > y + el.clientHeight + eps))
        issues.add(`Line ${n}: text clipped vertically by ${el.localName}`);
    }
  }

  const lines = [...leaf.querySelectorAll('li')].map((li, index) => {
    const n = index + 1;
    const link = li.querySelector('a');
    const target = link || li;
    const matrix = new DOMMatrix();
    let opacity = 1;
    for (let el = target; el !== li.parentElement; el = el.parentElement) {
      const s = getComputedStyle(el);
      opacity *= Number(s.opacity);
      // Individual pixel translations and rotations are separate from CSS transform.
      const [dx, dy] = s.translate.split(' ').map(parseFloat);
      const local = new DOMMatrix().translateSelf(dx || 0, dy || 0).rotateSelf(parseFloat(s.rotate) || 0);
      if (s.transform !== 'none') local.multiplySelf(new DOMMatrix(s.transform));
      matrix.preMultiplySelf(local);
    }
    const { e: x, f: y } = matrix;
    const turn = Math.atan2(matrix.b, matrix.a) * 180 / Math.PI;
    const visible = target.checkVisibility(visibility);
    const settled = visible && opacity === 1 && Math.hypot(x, y) < 0.5 && Math.abs(turn) < 0.05;
    const inert = !!target.closest('[inert]');
    const clickable = !!link && !inert && link.checkVisibility({ visibilityProperty: true }) &&
      getComputedStyle(link).pointerEvents !== 'none' && [...link.getClientRects()].some(r => r.width && r.height);

    // Text nodes avoid counting enclosing inline boxes or the gaps between wrapped lines.
    const fragments = [];
    const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); visible && node; node = walker.nextNode()) {
      if (!node.data.trim() || !node.parentElement.checkVisibility(visibility)) continue;
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (!rect.width || !rect.height) continue;
        fragments.push(rect);
        if (settled) checkEdges(n, rect, node.parentElement);
      }
    }

    if (settled) {
      const box = li.getBoundingClientRect();
      for (const other of placed) {
        // Compare all pairs, including nonadjacent lines in different columns.
        const across = box.right <= other.box.left + eps || other.box.right <= box.left + eps;
        if (fragments.some(a => other.fragments.some(b => overlaps(a, b)))) {
          issues.add(`Lines ${other.n}/${n}: ${across ? 'cross-column ' : ''}text overlap`);
        } else if (across && (fragments.some(r => overlaps(r, other.box)) || other.fragments.some(r => overlaps(r, box)))) {
          issues.add(`Lines ${other.n}/${n}: text spills into the other column`);
        }
      }
      placed.push({ n, box, fragments });
    }
    const rects = fragments.map(r => [r.left, r.top, r.right, r.bottom]);
    return { n, x, y, turn, opacity, visible, settled, inert, clickable, rects };
  });

  if (lines.length !== 14) issues.add(`Expected 14 lines, found ${lines.length}`);
  const metrics = { left, right, width: right - left, height: page.height, settled: placed.length, lines };
  return { found: true, issues: [...issues], metrics };
}
