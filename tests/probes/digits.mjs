// Playwright serializes just this function for page.evaluate(probe).
export function probe() {
  const roots = [...document.querySelectorAll('.time-wheel')];
  if (!roots.length) return { found: false, issues: [], metrics: {} };

  const issues = [];
  const tolerancePx = 1; // Screen CSS pixels, including any scale on the scene.
  const viewport = {
    left: 0, top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };
  const width = r => Math.max(0, r.right - r.left);
  const height = r => Math.max(0, r.bottom - r.top);
  const visibleHeight = r => width(r) > 0 ? height(r) : 0;

  function box(el) {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    return { left, top, right, bottom };
  }

  // Overflow clips at the inner edge of the border, not the outer DOMRect.
  function aperture(el) {
    const r = box(el);
    if (!el.offsetWidth || !el.offsetHeight) return r;
    const sx = width(r) / el.offsetWidth;
    const sy = height(r) / el.offsetHeight;
    const left = r.left + el.clientLeft * sx;
    const top = r.top + el.clientTop * sy;
    return { left, top, right: left + el.clientWidth * sx, bottom: top + el.clientHeight * sy };
  }

  function intersect(a, b, x = true, y = true) {
    return {
      left: x ? Math.max(a.left, b.left) : a.left,
      right: x ? Math.min(a.right, b.right) : a.right,
      top: y ? Math.max(a.top, b.top) : a.top,
      bottom: y ? Math.min(a.bottom, b.bottom) : a.bottom,
    };
  }

  // Apply actual clipping first. Forcing the slot mask here would hide leaks.
  function onScreen(el) {
    let r = intersect(box(el), viewport);
    for (let node = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility !== 'visible' ||
          style.opacity === '0' || style.contentVisibility === 'hidden') {
        return { left: 0, top: 0, right: 0, bottom: 0 };
      }
      if (node === el || node === document.documentElement) continue;
      const x = style.overflowX !== 'visible';
      const y = style.overflowY !== 'visible';
      if (x || y) r = intersect(r, aperture(node), x, y);
    }
    return r;
  }

  // Prefer a rendered language variant, but report a present, broken clock.
  const rootIndex = Math.max(0, roots.findIndex(root =>
    [...root.querySelectorAll('i')].some(el => visibleHeight(onScreen(el)) > 0)));
  const cells = [...roots[rootIndex].querySelectorAll('i')];
  const metrics = { rootIndex, slotCount: cells.length, tolerancePx, wheels: [] };
  const result = { found: true, issues, metrics };
  if (cells.length !== 4) {
    issues.push(`Expected four MMSS slots, found ${cells.length}`);
    return result;
  }

  const slots = cells.map(aperture);
  metrics.wheels = cells.map((cell, i) => {
    const name = ['M10', 'M1', 'S10', 'S1'][i];
    const fail = message => issues.push(`${name}: ${message}`);
    const slot = slots[i];
    const pitch = height(slot);
    const spans = cell.querySelectorAll('span');
    const faces = [...cell.querySelectorAll('b')];
    if (spans.length !== 1 || faces.length !== 2 || !faces.every(b => spans[0].contains(b))) {
      fail('expected one strip containing two digits');
      return null;
    }
    if (!pitch || !width(slot)) {
      fail('empty slot');
      return null;
    }
    if (i && slot.left < slots[i - 1].right - tolerancePx) fail('overlapping or reversed slots');
    if (Math.abs(slot.top - slots[0].top) > tolerancePx ||
        Math.abs(slot.bottom - slots[0].bottom) > tolerancePx) fail('misaligned slot');

    const strip = box(spans[0]);
    const [a, b] = faces.map(box);
    const [current, next] = faces.map(face => {
      const text = face.textContent.trim().normalize('NFKC');
      return /^[0-9]$/.test(text) ? Number(text) : null;
    });
    const radix = i % 2 ? 10 : 6;
    if (current === null || next === null || current >= radix || next !== (current + 1) % radix) {
      fail(`invalid forward pair ${current} -> ${next}`);
    }

    // One cell of travel equals half a strip. Read the transformed boxes,
    // not inline CSS, which can disagree with the sampled animation frame.
    const shift = strip.top - slot.top;
    const translateYPercent = height(strip) ? 100 * shift / height(strip) : null;
    const offset = (slot.top - a.top) / pitch;
    if (shift > tolerancePx || shift < -height(strip) / 2 - tolerancePx) {
      fail('strip travel outside -50% to 0%');
    }
    const errors = [height(strip) - 2 * pitch, a.top - strip.top, height(a) - pitch,
      b.top - a.bottom, height(b) - pitch, b.bottom - strip.bottom];
    if (errors.some(d => Math.abs(d) > tolerancePx)) fail('strip is not two consecutive cell heights');

    // Only the viewport can reduce the expected coverage. A missing or clipped
    // face inside it must still leave a gap, even in a narrow entering strip.
    const inView = intersect(slot, viewport);
    const inViewPx = visibleHeight(inView);
    const offscreenPx = pitch - inViewPx;
    const painted = faces.map(onScreen);
    const slices = painted.map(r => intersect(r, inView));
    const visiblePx = slices.map(visibleHeight);
    const overlapPx = visibleHeight(intersect(slices[0], slices[1]));
    const gapPx = Math.max(0, inViewPx - visiblePx[0] - visiblePx[1] + overlapPx);
    if (gapPx > tolerancePx) fail('uncovered vertical gap');
    if (overlapPx > tolerancePx) fail('digits overlap');
    if (painted.some((r, j) => visibleHeight(r) > visiblePx[j] + tolerancePx ||
        (height(r) > tolerancePx && width(r) > width(slices[j]) + tolerancePx))) {
      fail('digit escapes its slot');
    }
    if (inViewPx > 0) {
      const slotLoss = width(inView) - width(intersect(onScreen(cell), inView));
      const digitClipped = [a, b].some((r, j) => visiblePx[j] > tolerancePx &&
        width(intersect(r, viewport)) - width(slices[j]) > tolerancePx);
      if (slotLoss > tolerancePx || digitClipped) fail('slot or digit clipped horizontally');
    }
    const dominant = Math.max(...visiblePx) === 0 ? null : visiblePx[0] > visiblePx[1] ? current : next;
    return { slot, current, next, offset, translateYPercent, dominant,
      inViewPx, offscreenPx, visiblePx, gapPx, overlapPx };
  });

  if (metrics.wheels.some(w => !w || w.current === null)) return result;
  const [m10, m1, tens, units] = metrics.wheels;
  const digits = metrics.wheels.map(w => w.dominant ?? '?');
  metrics.display = `${digits[0]}${digits[1]}:${digits[2]}${digits[3]}`;

  // Carry is a second view of the same fraction, not extra elapsed time.
  const f = Math.max(0, Math.min(1, units.offset));
  metrics.seconds = 600 * m10.current + 60 * m1.current + 10 * tens.current + units.current + f;
  metrics.expectedCarry = units.current === 9 ? f * f * (3 - 2 * f) : 0;
  metrics.toleranceSeconds = tolerancePx / height(units.slot);
  if (metrics.seconds > 36 + metrics.toleranceSeconds) issues.push('time exceeds 00:36');
  if ([m10, m1].some(w => w.current !== 0 || Math.abs(w.offset) * height(w.slot) > tolerancePx)) {
    issues.push('minutes must stay at 00');
  }
  if (Math.abs(tens.offset - metrics.expectedCarry) * height(tens.slot) > tolerancePx) {
    issues.push('S10: carry out of phase with S1');
  }
  // Both 35 + almost one cell and a rebased 36 + zero can look seated.
  metrics.atEnd = !issues.length && metrics.display === '00:36' &&
    Math.abs(36 - metrics.seconds) <= metrics.toleranceSeconds &&
    Math.min(...units.visiblePx) <= tolerancePx;
  return result;
}
