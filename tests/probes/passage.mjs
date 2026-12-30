/**
 * page.evaluate(probe, index). Grade only a pinned frame (metrics.fullViewport).
 * Rects and samples: viewport CSS px; cx/cy/r and length: local SVG units.
 * For pan comparisons image.crop is the visible fraction of the ORIGINAL
 * bitmap (top-left = 0,0). Matrices are [a,b,c,d,e,f]: image.matrix is the
 * local CSS transform before origin adjustment; image.sourceToViewport maps
 * intrinsic image coordinates to viewport CSS px including fit and layout.
 *
 * Browser controls, applied EXTERNALLY to a pinned, paused scene:
 * - On a pan independently set overflow:visible on the stage, or give the
 *   image a centered origin, scale(2,3), or enough translation to show a gap.
 * - Move just the final wrapped span line or the rotated seal out of frame.
 * - Translate only path 3 in a letterboxed SVG; the dot must lose contact.
 * - Use contain with a mismatched aspect ratio, or rotate a 100% x 100%
 *   unscaled image: the element's bounding rect can cover but the paint can't.
 * - Replace a trace by M1 1L1 1 or M1 1L50 50LNaN 2 (valid prefix).
 * Controls that should pass: horizontal wires, closed loops, mobile SVG bleed,
 * the short-screen hidden seal, and text overhanging a non-clipping wrapper.
 */
export async function probe(index) {
  const issues = [], metrics = {};
  const result = { found: false, issues, metrics };
  function fail(message) {
    issues.push(message);
    return result;
  }
  if (!Number.isInteger(index) || index < 0 || index > 7) return fail('invalid passage index');
  const roots = document.querySelectorAll(`[data-passage="${index}"]`);
  if (!roots.length) return fail('passage not found');
  result.found = true;
  if (roots.length !== 1) return fail('duplicate passage');
  const root = roots[0];
  const pan = metrics.pan = [0, 1, 7].includes(index);
  if (root.hasAttribute('data-pan') !== pan) issues.push('data-pan does not match scene');
  function one(parent, selector) {
    const list = parent.querySelectorAll(selector);
    return list.length === 1 ? list[0] : null;
  }
  const stage = one(root, ':scope > figure:only-child');
  if (!stage) return fail('expected a single figure');
  const image = one(stage, ':scope > img');
  const caption = one(stage, ':scope > figcaption');
  if (!image || !caption) return fail('expected img and figcaption');
  if (pan && (stage.children.length !== 2 || stage.querySelector('svg'))) {
    issues.push('pan: expected only img and figcaption, no SVG');
  }
  const svg = pan ? null : one(stage, ':scope > svg');
  const paths = svg ? [...svg.querySelectorAll('path')] : [];
  const dot = svg && one(svg, 'circle');
  if (!pan && (paths.length !== 5 || !dot)) return fail('expected SVG with five paths and one circle');
  const seal = one(caption, ':scope > i');
  const title = one(caption, ':scope > span');
  if (!seal || !title) return fail('expected seal and title');

  // Do not start a load, wait for a lazy image, or mix two animation frames
  // across an await. Take ALL geometry synchronously after the decode check.
  let decoded = false;
  if (image.complete && image.naturalWidth && image.naturalHeight) {
    const source = image.currentSrc;
    try {
      await image.decode();
      decoded = image.complete && image.currentSrc === source;
    } catch { /* A complete image may still have failed decoding. */ }
  }
  if (!stage.isConnected || image.parentElement !== stage) return fail('passage changed during decode');

  const styles = new Map();
  function css(el) {
    if (!styles.has(el)) styles.set(el, getComputedStyle(el));
    return styles.get(el);
  }
  function rect({ left, top, right, bottom }) {
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }
  const box = el => rect(el.getBoundingClientRect());
  const vp = window.visualViewport;
  const left = vp?.offsetLeft ?? 0, top = vp?.offsetTop ?? 0;
  const viewport = metrics.viewport = rect({ left, top,
    right: left + (vp?.width ?? document.documentElement.clientWidth),
    bottom: top + (vp?.height ?? document.documentElement.clientHeight) });
  metrics.scroll = { x: window.scrollX, y: window.scrollY };
  metrics.track = box(root);
  metrics.stage = box(stage);
  metrics.svg = svg ? box(svg) : null;
  metrics.paths = [];
  metrics.dot = null;
  metrics.caption = box(caption);
  metrics.captionOpacity = Number(css(caption).opacity);
  metrics.seal = box(seal);
  const picture = metrics.image = {
    complete: image.complete, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
    decoded, rect: box(image), opacity: Number(css(image).opacity), covered: null
  };

  const slack = 1; // CSS pixel, for layout/viewport rounding
  const contains = (a, b, e = slack) => b.left >= a.left - e && b.top >= a.top - e &&
    b.right <= a.right + e && b.bottom <= a.bottom + e;
  metrics.fullViewport = contains(metrics.stage, viewport);
  function check(ok, issue) {
    if (metrics.fullViewport && !ok) issues.push(issue);
  }
  function visible(el) {
    if (css(el).visibility !== 'visible') return false;
    for (let p = el; p; p = p.parentElement) {
      const s = css(p);
      if (s.display === 'none' || s.contentVisibility === 'hidden' || Number(s.opacity) === 0) return false;
    }
    return true;
  }
  // In rgb(255, 0, 0) the last zero is blue, not alpha.
  const painted = color => color !== 'none' && color !== 'transparent' &&
    !/(?:^rgba\([^)]*,|\/)\s*0(?:\.0+)?%?\s*\)$/.test(color);

  // Intersect only real clips. A Range is not obliged to fit its inline box,
  // and the wide mobile SVG explicitly allows overflow.
  function clip(el) {
    const area = { ...viewport };
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const s = css(p);
      const x = p === stage || s.overflowX !== 'visible';
      const y = p === stage || s.overflowY !== 'visible';
      if (!x && !y) continue;
      const r = box(p);
      if (x) { area.left = Math.max(area.left, r.left); area.right = Math.min(area.right, r.right); }
      if (y) { area.top = Math.max(area.top, r.top); area.bottom = Math.min(area.bottom, r.bottom); }
    }
    return rect(area);
  }
  check(visible(stage) && contains(clip(stage), viewport), 'stage hidden or clipped');

  function lines(el, name) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange(), fragments = [];
    let clipped = false;
    for (let node; (node = walker.nextNode());) {
      const parent = node.parentElement;
      if (!node.data.trim() || !visible(parent) || !painted(css(parent).color)) continue;
      range.selectNodeContents(node);
      const area = clip(parent);
      // Font fallback (notably CJK) can add small ascent/descent overhangs.
      const tolerance = Math.max(slack, Math.min(3, parseFloat(css(parent).fontSize) * .1));
      for (const r of range.getClientRects()) {
        if (r.width <= 0 || r.height <= 0) continue;
        fragments.push(rect(r));
        if (!contains(area, r, tolerance)) clipped = true;
      }
    }
    check(fragments.length, `${name}: no visible text`);
    check(!clipped, `${name}: line clipped`);
    return fragments;
  }
  metrics.titleLines = lines(title, 'title');
  const omitSeal = css(seal).display === 'none' && matchMedia('(max-height: 520px)').matches;
  metrics.sealLines = omitSeal ? [] : lines(seal, 'seal');
  if (!omitSeal) check(contains(clip(caption), metrics.seal), 'seal: rotated box clipped');

  // Resolved object-position uses two length-percentages. Percentages apply
  // to LEFTOVER space, which can be negative (cover). Handle simple calc sums.
  function offset(value, space) {
    if (value === 'left' || value === 'top') return 0;
    if (value === 'right' || value === 'bottom') return space;
    if (value === 'center') return space / 2;
    const expr = value.replace(/^calc\((.*)\)$/, '$1').replace(/\s/g, '');
    const terms = expr.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:%|px)/gi);
    if (!terms || terms.join('') !== expr) return NaN;
    return terms.reduce((n, term) => n + parseFloat(term) * (term.endsWith('%') ? space / 100 : 1), 0);
  }

  const components = m => [m.a, m.b, m.c, m.d, m.e, m.f];
  const terms = value => value.match(/calc\([^()]*\)|\S+/g);
  function transform(s, w, h) {
    let m = new DOMMatrix();
    // The individual properties precede transform, in this order. Ancestor
    // translations need not be reconstructed: layout supplies the center.
    if (w && s.translate && s.translate !== 'none') {
      const [x, y = '0px', z = '0px'] = terms(s.translate);
      if (parseFloat(z) !== 0) return null;
      m = m.translate(offset(x, w), offset(y, h));
    }
    if (s.rotate && s.rotate !== 'none') {
      if (!/^(?:z )?[+-]?[\d.]+deg$/.test(s.rotate)) return null;
      m = m.rotate(parseFloat(s.rotate.replace(/^z /, '')));
    }
    if (s.scale && s.scale !== 'none') {
      const [x, y = x] = s.scale.split(' ').map(Number);
      m = m.scale(x, y);
    }
    if (s.transform !== 'none') m = m.multiply(new DOMMatrix(s.transform));
    // Some engines serialize translate3d(x,y,0) as a planar matrix3d.
    if (!m.is2D) {
      if (m.m13 || m.m14 || m.m23 || m.m24 || m.m31 || m.m32 || m.m34 || m.m43 ||
          m.m33 !== 1 || m.m44 !== 1) return null;
      m = new DOMMatrix(components(m));
    }
    return components(m).every(Number.isFinite) ? m : null;
  }

  // A rotated bounding rect alone is not evidence of coverage. Rebuild the
  // affine axes; measured bounds account for origin, positioning and CSS zoom.
  function frame(el) {
    const s = css(el), r = box(el);
    const px = key => parseFloat(s[key]);
    const inset = side => px(`border${side}Width`) + px(`padding${side}`);
    const l = inset('Left'), t = inset('Top'), right = inset('Right'), bottom = inset('Bottom');
    const w = px('width') + (s.boxSizing === 'border-box' ? 0 : l + right);
    const h = px('height') + (s.boxSizing === 'border-box' ? 0 : t + bottom);
    const content = rect({ left: l, top: t, right: w - right, bottom: h - bottom });
    const padding = rect({ left: px('borderLeftWidth'), top: px('borderTopWidth'),
      right: w - px('borderRightWidth'), bottom: h - px('borderBottomWidth') });
    if (!(content.width > 0 && content.height > 0 && r.width > 0 && r.height > 0)) return null;
    const local = transform(s, w, h);
    if (!local) return null;
    let axes = local;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const m = transform(css(p));
      if (!m) return null;
      axes = m.multiply(axes);
    }
    const sx = r.width / (Math.abs(axes.a) * w + Math.abs(axes.c) * h);
    const sy = r.height / (Math.abs(axes.b) * w + Math.abs(axes.d) * h);
    const a = axes.a * sx, b = axes.b * sy, c = axes.c * sx, d = axes.d * sy;
    const toScreen = new DOMMatrix([a, b, c, d, (r.left + r.right - a*w - c*h) / 2,
      (r.top + r.bottom - b*w - d*h) / 2]);
    const inverse = toScreen.inverse();
    if (!components(inverse).every(Number.isFinite)) return null;
    return { local, toScreen, inverse, content, padding };
  }

  const iw = picture.naturalWidth, ih = picture.naturalHeight;
  function fittedBitmap(content) {
    if (!iw || !ih) return null;
    const s = css(image), { width, height } = content;
    const contain = Math.min(width / iw, height / ih);
    const scale = { cover: Math.max(width / iw, height / ih), contain, none: 1,
      'scale-down': Math.min(1, contain) }[s.objectFit];
    const ow = s.objectFit === 'fill' ? width : iw * scale;
    const oh = s.objectFit === 'fill' ? height : ih * scale;
    const pos = terms(s.objectPosition);
    if (pos?.length !== 2) return null;
    const x = content.left + offset(pos[0], width - ow);
    const y = content.top + offset(pos[1], height - oh);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return rect({ left: x, top: y, right: x + ow, bottom: y + oh });
  }
  function intersection(a, b) {
    return rect({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
      right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
  }
  // Bounds of all four transformed corners. For containment we map the
  // target INTO the paint's coordinates, not the other way around.
  function mapped(m, r) {
    const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
    const u = m.a*x + m.c*y + m.e, v = m.b*x + m.d*y + m.f;
    const dx = (Math.abs(m.a)*r.width + Math.abs(m.c)*r.height) / 2;
    const dy = (Math.abs(m.b)*r.width + Math.abs(m.d)*r.height) / 2;
    return rect({ left: u - dx, top: v - dy, right: u + dx, bottom: v + dy });
  }
  function covers(bounds, target, inverse, tolerance = slack) {
    const ex = tolerance * Math.hypot(inverse.a, inverse.c), ey = tolerance * Math.hypot(inverse.b, inverse.d);
    return bounds.width > 0 && bounds.height > 0 && target.left >= bounds.left - ex &&
      target.right <= bounds.right + ex && target.top >= bounds.top - ey && target.bottom <= bounds.bottom + ey;
  }

  const art = frame(stage), img = frame(image);
  check(art && covers(art.padding, mapped(art.inverse, viewport), art.inverse),
    'stage: viewport corners not covered or unsupported transform');
  check(picture.decoded, 'image: not decoded');
  picture.matrix = img ? components(img.local) : null;
  const bitmap = img && fittedBitmap(img.content);
  const paint = bitmap && intersection(bitmap, img.content);
  if (paint && art) {
    // The pan must cover the whole overflow clip, even if larger than the viewport.
    const target = pan ? mapped(img.inverse.multiply(art.toScreen), art.padding) : mapped(img.inverse, viewport);
    // Do not let a one-pixel exposed strip pass as viewport rounding.
    const tolerance = pan ? .5 / Math.max(1, window.devicePixelRatio) : slack;
    picture.covered = visible(image) && covers(paint, target, img.inverse, tolerance);
  }
  check(picture.covered, picture.covered === null ? 'image: unavailable fit or transform' : 'image: coverage gap or hidden');

  if (pan) {
    const s = css(stage), i = css(image);
    const clips = value => value === 'hidden' || value === 'clip';
    const positioned = i.position === 'absolute' || i.position === 'fixed';
    const expandedClip = (s.overflowX === 'clip' || s.overflowY === 'clip') &&
      parseFloat(s.overflowClipMargin?.split(' ').pop()) > 0;
    // An out-of-flow descendant can escape overflow when its containing
    // block is outside the stage. Here the img must be a direct child.
    metrics.stageClips = clips(s.overflowX) && clips(s.overflowY) && !expandedClip &&
      (!positioned || image.offsetParent === stage);
    check(metrics.stageClips, 'pan: image not clipped by stage overflow');
    const origin = i.transformOrigin.split(' ').map(parseFloat);
    picture.origin = origin.every(Number.isFinite) ? origin : null;
    check(picture.origin && origin.length >= 2 && origin.every(n => Math.abs(n) < .01),
      'pan: expected top-left origin');
    picture.crop = picture.sourceToViewport = null;
    if (!paint) return result;
    const m = img.local;
    const aligned = t => t.a > 0 && t.d > 0 && Math.max(Math.abs(t.b), Math.abs(t.c)) < 1e-6 * Math.max(t.a, t.d);
    check(aligned(m) && Math.abs(m.a - m.d) <= 1e-5 * Math.max(m.a, m.d),
      'pan: expected translation and positive uniform scale');
    const source = img.toScreen.translate(bitmap.left, bitmap.top).scale(bitmap.width / iw, bitmap.height / ih);
    picture.sourceToViewport = components(source);
    // Catch object-fit:fill distortion even with a perfectly uniform CSS matrix.
    picture.proportional = aligned(source) && Math.abs(source.a - source.d) * Math.min(iw, ih) <= slack;
    check(picture.proportional, 'pan: bitmap stretched or rotated');
    // Normalize only AFTER checking the unclamped coverage. For cover, pixels
    // cropped by the img content box are not available to fill a pan gap.
    const area = clip(stage);
    if (aligned(source) && area.width > 0 && area.height > 0) {
      const seen = intersection(paint, mapped(img.inverse, area));
      if (seen.width > 0 && seen.height > 0) picture.crop = rect({
        left: (seen.left - bitmap.left) / bitmap.width, top: (seen.top - bitmap.top) / bitmap.height,
        right: (seen.right - bitmap.left) / bitmap.width, bottom: (seen.bottom - bitmap.top) / bitmap.height
      });
    }
    check(picture.crop, 'pan: no measurable crop');
    return result;
  }

  // Per-element screen CTMs include preserveAspectRatio letterboxing, the
  // viewBox origin, CSS transforms, and any intermediate SVG group transforms.
  function matrix(el) {
    const m = el.getScreenCTM();
    if (!m || !components(m).every(Number.isFinite) || m.a * m.d === m.b * m.c) {
      throw new Error('invalid CTM');
    }
    return m;
  }
  function project(m, { x, y }) {
    const p = new DOMPoint(x, y).matrixTransform(m);
    if (![p.x, p.y].every(Number.isFinite)) throw new Error('invalid point');
    return { x: p.x, y: p.y };
  }
  const hasStroke = s => painted(s.stroke) && Number(s.strokeOpacity) > 0 && parseFloat(s.strokeWidth) > 0;
  const canParse = CSS.supports('offset-path', 'path("M0 0L1 1")');
  metrics.paths = paths.map((path, k) => {
    const label = `path ${k + 1}`;
    try {
      // getTotalLength alone can accept the valid prefix of a broken d.
      const d = path.getAttribute('d')?.trim().replace(/\s+/g, ' ');
      if (d != null) check(/^[Mm][MmZzLlHhVvCcSsQqTtAaEe0-9., +\-]+$/.test(d) &&
        (!canParse || CSS.supports('offset-path', `path("${d}")`)), `${label}: invalid data`);
      const m = matrix(path), length = path.getTotalLength(), bounds = box(path);
      // A flat wire has zero height; a bloom can have coincident endpoints.
      if (!Number.isFinite(length) || length <= 0 || Math.max(bounds.width, bounds.height) < .5) {
        throw new Error('degenerate');
      }
      const points = [0, .25, .5, .75, 1].map(f => project(m, path.getPointAtLength(length * f)));
      const area = clip(path.parentElement);
      check(visible(path) && hasStroke(css(path)), `${label}: hidden stroke`);
      check(bounds.right >= area.left && bounds.left <= area.right &&
        bounds.bottom >= area.top && bounds.top <= area.bottom, `${label}: entirely outside`);
      return { length, points };
    } catch {
      check(false, `${label}: invalid or degenerate geometry`);
      return null;
    }
  });

  try {
    const m = matrix(dot), b = dot.getBBox(), s = css(dot);
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2, r = b.width / 2;
    const { x, y } = project(m, { x: cx, y: cy });
    const rx = r * Math.hypot(m.a, m.c), ry = r * Math.hypot(m.b, m.d);
    if (![rx, ry].every(Number.isFinite) || Math.min(rx, ry) <= 0) throw new Error('invalid radius');
    const point = metrics.dot = { cx, cy, r, x, y, rx, ry, onThird: false };
    check(visible(dot) && painted(s.fill) && Number(s.fillOpacity) > 0, 'dot: hidden');
    check(contains(clip(dot.parentElement), { left: x - rx, right: x + rx, top: y - ry, bottom: y + ry }),
      'dot: outside frame');
    if (metrics.paths[2]) {
      const third = paths[2];
      // No nearest-sample guess: the paint loop chooses a vertex by progress,
      // not by arc length. Hit-test the actual stroke in its own user space.
      const local = project(matrix(third).inverse(), point);
      point.onThird = third.isPointInStroke(local) && contains(clip(third.parentElement),
        { left: x, right: x, top: y, bottom: y });
      check(point.onThird, 'dot: off third stroke');
    }
  } catch {
    check(false, 'dot: invalid geometry or stroke test');
  }
  return result;
}

/** Review one settled pan at one viewport, in capture order. No browser required.
 * Crops and targets use normalized source coordinates, NOT viewport pixels.
 * Samples 0..4 are forward; 5 is a separate replay of 2, not a sixth step.
 */
export function reviewPan(poses, targets) {
  const phases = [0, .25, .5, .75, 1, .5];
  if (!Array.isArray(poses) || poses.length !== phases.length) return ['pan: expected six poses'];
  const unit = n => Number.isFinite(n) && n >= 0 && n <= 1;
  // Spread also checks holes, which Array.prototype.every alone skips.
  const tuple = (v, size) => Array.isArray(v) && v.length === size && [...v].every(Number.isFinite);
  if (!Array.isArray(targets) || targets.length !== 2 ||
      ![...targets].every(t => tuple(t, 2) && t.every(unit))) {
    return ['pan: expected two normalized focal points'];
  }

  const issues = [];
  const rounding = 1e-6;
  function validCrop(r) {
    if (!r) return false;
    const { left, top, right, bottom, width, height } = r;
    return [left, top, right, bottom, width, height].every(Number.isFinite) &&
      left >= -rounding && top >= -rounding && right <= 1 + rounding && bottom <= 1 + rounding &&
      left < right && top < bottom && width > 0 && height > 0 &&
      Math.abs(right - left - width) <= rounding && Math.abs(bottom - top - height) <= rounding;
  }
  for (let k = 0; k < phases.length; k++) {
    const { f, alpha, crop, matrix } = poses[k] ?? {};
    // Entry/exit may be sampled just inside the sticky interval.
    if (!unit(f) || Math.abs(f - phases[k]) > .05 + rounding) issues.push(`pose ${k}: unexpected progress`);
    if (!unit(alpha)) issues.push(`pose ${k}: invalid alpha`);
    if (!validCrop(crop)) issues.push(`pose ${k}: invalid normalized crop`);
    if (!tuple(matrix, 6)) {
      issues.push(`pose ${k}: expected six finite matrix entries`);
    } else {
      const [a, b, c, d] = matrix, scale = Math.max(a, d);
      if (a <= 0 || d <= 0 || Math.abs(a - d) > 1e-5 * scale || Math.max(Math.abs(b), Math.abs(c)) >= 1e-6 * scale) {
        issues.push(`pose ${k}: expected translation and positive uniform scale`);
      }
    }
  }
  if (issues.length) return issues;

  // Tolerate 0.2% of the visible span per axis. Edge clamping can put a
  // target far from center, and the intermediate easing is not specified.
  const jitter = .002;
  for (const [k, [x, y]] of [[0, targets[0]], [4, targets[1]]]) {
    const r = poses[k].crop, dx = jitter * r.width, dy = jitter * r.height;
    if (x < r.left - dx || x > r.right + dx || y < r.top - dy || y > r.bottom + dy) {
      issues.push(`pose ${k}: focal point outside crop`);
    }
  }

  // Follow the view into the original image, not CSS tx (opposite sign
  // under a simple pan) or a single edge (moves under a centered zoom).
  const forward = poses.slice(0, 5).map(p => p.crop);
  const centers = forward.map(r => (r.left + r.right) / 2);
  const span = Math.max(...forward.map(r => r.width));
  if (centers[4] - centers[0] < .01 * span) issues.push('pan: insufficient net rightward travel');
  let peak = centers[0];
  for (let k = 1; k < centers.length; k++) {
    if (centers[k] < peak - jitter * span) {
      issues.push(`pose ${k}: pan reversed`);
      break; // A subsequent pause below the high point isn't another reversal.
    }
    peak = Math.max(peak, centers[k]);
  }

  const mid = poses[2], back = poses[5];
  if (Math.abs(mid.f - back.f) > .001) {
    issues.push('replay: different progress');
    return issues; // Cannot attribute differences between two frames to drift.
  }
  if (Math.abs(mid.alpha - back.alpha) > .01) issues.push('replay: alpha drift');
  const drift = (keys, size) => keys.some(key => Math.abs(mid.crop[key] - back.crop[key]) > jitter * size);
  if (drift(['left', 'right', 'width'], mid.crop.width) || drift(['top', 'bottom', 'height'], mid.crop.height)) {
    issues.push('replay: crop drift');
  }
  // Compare translations only at equal progress, allowing half a CSS pixel
  // for rounding. The linear terms are relative to the original scale.
  if (mid.matrix.some((v, k) => Math.abs(v - back.matrix[k]) > (k < 4 ? jitter * mid.matrix[0] : .5))) {
    issues.push('replay: matrix drift');
  }
  return issues;
}
