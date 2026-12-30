// Playwright serializes this function alone. Take one synchronous, read-only sample.
export function probe() {
  const wraps = Array.from(document.querySelectorAll('.post-wrap'));
  const wrap = wraps.find(el => el.getClientRects().length) || wraps[0];
  if (!wrap) return {found: false, issues: [], metrics: {}};

  const names = ['mail', 'flap', 'wax', 'pocket', 'pocket-face'];
  const nodes = Object.fromEntries(names.map(name => [name, wrap.querySelector(`.${name}`)]));
  const missing = names.filter(name => !nodes[name]);
  if (missing.length) {
    return {found: false, issues: missing.map(name => `Missing .${name}`), metrics: {missing}};
  }
  const {mail, flap, wax, 'pocket-face': face} = nodes;
  const issues = [];
  const css = el => getComputedStyle(el);

  // Computed transform excludes the individual CSS rotate property. Chrome
  // serializes the latter as an optional axis and an angle in degrees.
  function matrix(el) {
    const {transform, rotate} = css(el);
    const base = transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(transform);
    if (!rotate || rotate === 'none') return base;
    const parts = rotate.split(/\s+/);
    const degrees = parseFloat(parts.pop());
    const axis = parts.length === 3 ? parts.map(Number) :
      parts[0] === 'x' ? [1, 0, 0] : parts[0] === 'y' ? [0, 1, 0] : [0, 0, 1];
    return new DOMMatrixReadOnly().rotateAxisAngle(...axis, degrees).multiply(base);
  }

  function chain(el, stop) {
    let m = new DOMMatrixReadOnly();
    for (; el && el !== stop; el = el.parentElement) m = matrix(el).multiply(m);
    return m;
  }

  // The local Y axis rotates into Z. A negative rotateX also opens the flap;
  // use the fold magnitude, preserving the distinction between 0 and 180.
  const fold = matrix(flap);
  const flapAngle = Math.atan2(Math.abs(fold.m23), fold.m22) * 180 / Math.PI;

  // Work in wrap coordinates, not viewport bounds. Subtracting centres removes
  // scroll and transform-origin translations. Undo the common tilt before
  // comparing edges: a tilted wide flap has a very misleading client height.
  const origin = wrap.getBoundingClientRect();
  const stage = {x: 0, y: 0, width: wrap.offsetWidth, height: wrap.offsetHeight};
  const {a, b, c, d} = chain(wrap, null);
  const measurable = stage.width > 0 && stage.height > 0 && Math.abs(a * d - b * c) > 1e-9;
  const inverse = measurable ? new DOMMatrixReadOnly([a, b, c, d, 0, 0]).inverse() : null;
  function overlaps(p, q, tolerance = 0) {
    return Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x) > tolerance &&
      Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y) > tolerance;
  }

  const viewport = wrap.closest('.post-stage').getBoundingClientRect();
  function measure(el) {
    const rect = el.getBoundingClientRect();
    const centre = inverse?.transformPoint({
      x: rect.left + rect.width / 2 - origin.left - origin.width / 2,
      y: rect.top + rect.height / 2 - origin.top - origin.height / 2,
    });
    const m = chain(el, wrap);
    const w = el.offsetWidth ?? el.clientWidth, h = el.offsetHeight ?? el.clientHeight;
    const width = Math.abs(m.a) * w + Math.abs(m.c) * h;
    const height = Math.abs(m.b) * w + Math.abs(m.d) * h;
    const box = {
      x: centre ? (stage.width - width) / 2 + centre.x : null,
      y: centre ? (stage.height - height) / 2 + centre.y : null,
      width, height,
    };
    let opacity = 1;
    for (let p = el; p; p = p.parentElement) opacity *= Number(css(p).opacity);
    const visible = measurable && opacity > 0.001 && css(el).visibility === 'visible' &&
      rect.width > 0 && rect.height > 0 && overlaps(rect, viewport, 1);
    return {...box, opacity, visible, z: css(el).zIndex};
  }

  const layers = Object.fromEntries(names.map(name => [name, measure(nodes[name])]));
  const {mail: sheet, wax: seal, flap: lid} = layers;

  // inset() uses the *untransformed* border box. Expand CSS shorthand, including
  // percentages and the optional rounded corners. Unknown shapes stay unknown.
  const clipPath = css(mail).clipPath;
  const mailHeight = mail.offsetHeight, mailWidth = mail.offsetWidth;
  function lengthPx(token, size) {
    // Chrome can retain a mixed-unit calc(100% - 42px) in computed style.
    const calc = /^calc\((-?[\d.]+)% ([+-]) ([\d.]+)px\)$/.exec(token);
    if (calc) return Number(calc[1]) * size / 100 + Number(calc[2] + calc[3]);
    if (!/^-?[\d.]+(?:px|%)?$/.test(token)) return NaN;
    return parseFloat(token) * (token.endsWith('%') ? size / 100 : 1);
  }
  function insets() {
    if (clipPath === 'none') return [0, 0, 0, 0];
    const match = /^inset\((.*)\)(?: border-box)?$/.exec(clipPath);
    if (!match) return null;
    const parts = match[1].split(/\s+round\s+/)[0].match(/calc\([^)]+\)|\S+/g);
    if (!parts || parts.length > 4) return null;
    const [top, right = top, bottom = top, left = right] = parts;
    const px = [top, right, bottom, left].map((s, i) => lengthPx(s, i % 2 ? mailWidth : mailHeight));
    return px.every(Number.isFinite) ? px : null;
  }
  const inset = insets();
  const visibleHeight = inset && Math.max(0, mailHeight - Math.max(0, inset[0]) - Math.max(0, inset[2]));
  let inert = false;
  for (let p = mail; p; p = p.parentElement) inert ||= p.inert === true;

  // Pointer-transparent decorations and inert paper need not appear in hit
  // tests. Compare their stacking branches, breaking z-index ties by DOM order.
  function above(front, back) {
    if (front.contains(back)) return false;
    if (back.contains(front)) return true;
    let common = front.parentElement;
    while (!common.contains(back)) common = common.parentElement;
    function branch(el) {
      let layer = el;
      for (let p = el.parentElement; p !== common; p = p.parentElement) {
        const s = css(p);
        if (s.zIndex !== 'auto' || s.transform !== 'none' || s.clipPath !== 'none' ||
            s.isolation === 'isolate' || Number(s.opacity) < 1) layer = p;
      }
      return layer;
    }
    const x = branch(front), y = branch(back);
    const delta = (Number(css(x).zIndex) || 0) - (Number(css(y).zIndex) || 0);
    return delta ? delta > 0 : Boolean(y.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING);
  }

  const covers = ['flap', 'pocket', 'pocket-face'];
  function blockers(target, box) {
    if (!box.visible) return [];
    return covers.filter(name => layers[name].visible && overlaps(layers[name], box, 2) &&
      above(nodes[name], target));
  }
  const waxBlockers = blockers(wax, seal);
  // Only the exposed part of the translated paper can be obstructed.
  const exposed = {...sheet};
  if (inset && mailHeight && mailWidth) {
    const [top, right, bottom, left] = inset.map(n => Math.max(0, n));
    exposed.x += left * sheet.width / mailWidth;
    exposed.y += top * sheet.height / mailHeight;
    exposed.width *= Math.max(0, 1 - (left + right) / mailWidth);
    exposed.height *= Math.max(0, 1 - (top + bottom) / mailHeight);
  }
  const mailBlockers = blockers(mail, exposed);
  const lidMatrix = chain(flap, wrap);
  const lidHeight = flap.offsetHeight ?? flap.clientHeight;
  const tipOffset = seal.visible && lid.visible ? {
    x: seal.x + seal.width / 2 - (lid.x + lid.width / 2 + lidMatrix.c * lidHeight / 2),
    y: seal.y + seal.height / 2 - (lid.y + lid.height / 2 + lidMatrix.d * lidHeight / 2),
  } : null;

  // Infer only endpoint checks. A zero inset can precede the last few frames
  // of the sleeve's exit; a reset transform of 'none' is NOT proof of closure.
  // The pocket now leaves the sticky stage, which is taller than the
  // letter on portrait screens. A fully visible sheet can still be moving.
  const gone = covers.every(name => !layers[name].visible);
  const clipped = visibleHeight !== null && visibleHeight <= 1;
  const clear = inset !== null && inset.every(n => n <= 1);
  const sealed = !gone && flapAngle < 1 && (clipped || inert || seal.visible);
  const reading = measurable && !sealed && (gone || (clear && (!inert || clipPath === 'none')));
  const phase = !measurable ? 'unmeasurable' : sealed ? 'sealed' : reading ? 'reading' : 'opening';

  if (!inset) issues.push(`Unsupported .mail clip-path: ${clipPath}`);
  if (sealed) {
    if (!clipped && sheet.visible) issues.push('Sealed: .mail is not fully clipped');
    if (!inert) issues.push('Sealed: .mail is not inert');
    if (!lid.visible || !layers['pocket-face'].visible) issues.push('Sealed: flap or front pocket missing');
    if (layers['pocket-face'].visible && overlaps(lid, layers['pocket-face'], 2) && above(face, flap)) {
      issues.push('Sealed: .pocket-face covers .flap');
    }
    const pocket=layers.pocket;
    if (!pocket.height || Math.abs(pocket.width / pocket.height - 1.7) > .02) issues.push('Sealed: incorrect envelope aspect ratio');
    if (!seal.visible) issues.push('Sealed: .wax is not visible');
    else {
      if (waxBlockers.length) issues.push(`Sealed: .wax covered by ${waxBlockers.join(', ')}`);
      if (tipOffset && Math.hypot(tipOffset.x, tipOffset.y) > Math.max(3, seal.width / 4)) {
        issues.push('Sealed: .wax is not centred on the flap tip');
      }
      if (flap.contains(wax) || face.contains(wax)) issues.push('Sealed: .wax nested in flap or pocket face');
    }
  }
  if ((reading || flapAngle >= 90) && seal.visible) issues.push('Wax still visible after release');
  if (reading) {
    if (inert) issues.push('Reading: .mail is still inert');
    if (!clear || !sheet.visible) issues.push('Reading: .mail is clipped or hidden');
    if (mailBlockers.length) issues.push(`Reading: .mail covered by ${mailBlockers.join(', ')}`);
  }

  return {found: true, issues, metrics: {
    phase, stage, layers, flapAngle, flapTransform: css(flap).transform, flapBehind: above(mail, flap),
    waxVisible: seal.visible, waxOpacity: seal.opacity, waxBlockers, tipOffset,
    clipPath, clipBottom: inset && inset[2], mailHeight, visibleHeight,
    inert, mailInert: mail.inert === true, mailBlockers,
  }};
}
