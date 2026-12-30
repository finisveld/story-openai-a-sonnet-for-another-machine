// No browser dependencies. The same diagnostics run on browser measurements and test fixtures.
const defaultViewports = ['1280x720', '390x844', '320x568'];
const choices = {
  lang: ['zh', 'en'],
  viewport: [...defaultViewports, '568x320', '768x1024'],
  mode: ['scroll', 'reduced', 'studio'],
};

export function plan(argv) {
  const filters = new Map();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] === '--reduced-motion' ? '--mode=reduced' : argv[i];
    const match = /^--(lang|viewport|mode|motion)(?:=(.*))?$/.exec(arg);
    if (!match) throw new Error(`Unknown option at argument ${i + 1}`);
    const [, key, inline] = match;
    const values = (inline ?? argv[++i] ?? '').split(',');
    if (values.some(v => !v || v.startsWith('--') || (key !== 'motion' && !choices[key].includes(v)))) {
      throw new Error(`Invalid --${key}; expected ${choices[key]?.join(', ') ?? 'data-motion names'}`);
    }
    filters.set(key, [...new Set([...(filters.get(key) ?? []), ...values])]);
  }
  const selected = key => filters.get(key) ?? (key === 'viewport' ? defaultViewports : choices[key]);
  const runs = [];
  for (const lang of selected('lang')) {
    for (const size of selected('viewport')) {
      const [width, height] = size.split('x').map(Number);
      for (const mode of selected('mode')) {
        runs.push({ lang, width, height, mobile: size !== '1280x720', mode, name: `${lang}-${size}-${mode}` });
      }
    }
  }
  return { runs, motions: filters.get('motion') ?? [] };
}

// Use a numeric prefix even when names collide after sanitizing (also avoids Windows device names).
export function token(value) {
  return String(value ?? '').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 48) || 'missing';
}

export function inventory(rows, motions = []) {
  const scenes = [], issues = [], first = new Map();
  if (!rows.length) issues.push('No .class-trip elements found');
  rows.forEach(({ motion, travel, stages }, index) => {
    const label = `${String(index + 1).padStart(3, '0')}-${token(motion)}`;
    if (!motion?.trim() || motion !== motion.trim()) issues.push(`${label}: missing or invalid data-motion`);
    else if (first.has(motion)) issues.push(`${label}: duplicate data-motion (also ${first.get(motion)})`);
    else first.set(motion, label);
    const travelMs = Number(travel);
    if (!/^\s*\d+\s*$/.test(travel) || !Number.isSafeInteger(travelMs) || travelMs <= 0) {
      issues.push(`${label}: expected positive integer data-travel in milliseconds`);
    }
    if (stages !== 1) issues.push(`${label}: expected one :scope > figure.class-stage; found ${stages}`);
    else if (!motions.length || motions.includes(motion)) scenes.push({ index, motion, travelMs, label });
  });
  for (const motion of motions) {
    if (!first.has(motion)) issues.push(`No scene for --motion ${token(motion)}`);
  }
  return { scenes, issues };
}

// The same reader must not lose, add or reorder shots in a mobile, static or studio layout.
export function orderIssues(expected, actual) {
  const issues = [];
  if (expected.length !== actual.length) issues.push(`scene count ${actual.length}, expected ${expected.length}`);
  const index = expected.findIndex((motion, i) => actual[i] !== motion);
  if (index >= 0) issues.push(`scene ${index + 1}: ${token(actual[index])}, expected ${token(expected[index])}`);
  return issues;
}

export function linkIssues(ids, references) {
  const seen = new Map(), issues = [];
  ids.forEach((id, index) => {
    if (seen.has(id)) issues.push(`Duplicate #${token(id)} at [id] ${seen.get(id) + 1} and ${index + 1}`);
    else seen.set(id, index);
  });
  for (const { at, id } of references) {
    if (!seen.has(id)) issues.push(`${at}: missing target #${token(id)}`);
  }
  return issues;
}

export const scrollSteps = [
  { name: 'start', p: 0 }, { name: 'middle', p: 0.5 }, { name: 'end', p: 1 },
  { name: 'back-middle', p: 0.5 }, { name: 'back-start', p: 0 },
];

// Serialized by Playwright. Read the browser's media result and the reader's class separately.
export function motionState(win = globalThis) {
  return {
    width: win.innerWidth, height: win.innerHeight,
    reduced: win.matchMedia('(prefers-reduced-motion: reduce)').matches,
    motionMedia: win.matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 535px) and (min-width: 320px)').matches,
    movingClass: win.document.documentElement.classList.contains('moving'),
  };
}

// Choose samples from the requested profile only. Neither a missing class, a failed
// media query nor a collapsed sticky range may downgrade a motion regression to static.
export function samplingPlan({ width, height, mode }, actual) {
  const reduced = mode === 'reduced';
  const moving = !reduced && height >= 535 && width >= 320;
  const issues = [];
  if (actual.width !== width || actual.height !== height || actual.reduced !== reduced) {
    issues.push(`unexpected viewport/media: ${actual.width}x${actual.height} reduce=${actual.reduced}, expected ${width}x${height} reduce=${reduced}`);
  }
  if (actual.motionMedia !== moving) issues.push(`motion media matches=${actual.motionMedia}, expected ${moving}`);
  if (actual.movingClass !== moving) issues.push(moving ? 'missing .moving on document root' : 'unexpected .moving on static reader');
  if (mode === 'studio' && !moving) {
    const unsupported = `studio travel verification unsupported at ${width}x${height}: static layout has no scene travel ` +
      '(requires width >= 320px and height >= 535px); use --mode scroll,reduced';
    return { issues, unsupported };
  }
  return { issues, moving, steps: moving ? scrollSteps : [{ name: 'static' }] };
}

// reading.mjs measures progress against the sticky height, not necessarily innerHeight.
// p is absent for a centered static sample (reduced motion or below the size threshold).
export function frameIssues(frame, { p, y }, previous) {
  const { width, height, docWidth, scrollY, start, distance, box, position } = frame;
  const issues = [];
  const px = n => Math.round(n * 10) / 10;
  if (![width, height, docWidth, scrollY, start, distance, y, box.left, box.top, box.width, box.height,
    frame.ratio].every(Number.isFinite)) return ['Non-finite viewport, position or bounds'];
  if (Math.abs(scrollY - y) > 2) issues.push(`scrollY=${px(scrollY)}, expected ${px(y)}`);
  if (docWidth > width + 3) issues.push(`document width ${docWidth} > viewport ${width}`);
  const bounds = `x=${px(box.left)} y=${px(box.top)} ${px(box.width)}x${px(box.height)}`;
  if (!frame.visible || frame.ratio < 0.85 || box.width < 16 || box.height < 16) {
    issues.push(`stage hidden, clipped or tiny (${bounds}, intersection=${px(frame.ratio * 100)}%)`);
  }
  // Allow small bleeds and subpixel rounding; don't fail on intentionally clipped inner layers.
  const dx = Math.max(5, width * 0.05), dy = Math.max(5, height * 0.07);
  if (box.left < -dx || box.left + box.width > width + dx || box.top < -dy || box.top + box.height > height + dy) {
    issues.push(`stage overflow (${bounds}, viewport ${width}x${height})`);
  }
  if (frame.spill) issues.push(`unclipped content overflow (${frame.spill})`);
  if (!frame.visibleArt) issues.push(frame.artCount ? `no visible graphic out of ${frame.artCount}` : 'empty stage');
  for (const index of frame.brokenImages) issues.push(`stage img ${index}: not loaded or broken`);
  if (p === undefined) {
    if (distance > height * 0.5) issues.push(`static layout still has ${px(distance)}px of travel`);
    if (frame.moving) issues.push(`static stage has ${frame.moving} running animations`);
  } else {
    if (position !== 'sticky') issues.push(`stage position=${position}, expected sticky`);
    if (distance < 3) issues.push(`no usable scroll travel (${px(distance)}px)`);
    else if (Math.abs(scrollY - start - distance * p) > 2) {
      issues.push(`progress=${px(100 * (scrollY - start) / distance)}%, expected ${p * 100}% (start=${px(start)}, travel=${px(distance)})`);
    }
    if (previous) {
      if ((scrollY - previous.scrollY) * (p - previous.p) <= 0) {
        issues.push(`wrong scroll direction: ${px(previous.scrollY)} -> ${px(scrollY)}`);
      }
      for (const key of ['left', 'top', 'width', 'height']) {
        if (Math.abs(previous.box[key] - box[key]) > 3) {
          issues.push(`sticky ${key} moved ${px(previous.box[key])} -> ${px(box[key])}`);
        }
      }
    }
  }
  return issues;
}

// These browser probes are serialized by Playwright; keep them independent of module scope.
export function studioIssues(win = globalThis) {
  const issues = [];
  if (win.location.protocol !== 'file:' || !new URLSearchParams(win.location.search).has('studio')) {
    issues.push('studio requires the offline file: reader with ?studio');
  }
  if (!win.document.documentElement.classList.contains('recording')) issues.push('reader did not enter recording mode');
  for (const key of ['sonnetDirectorFrame', 'sonnetShot']) {
    if (typeof win[key] !== 'function') issues.push(`missing window.${key}`);
  }
  return issues;
}

// Only return 1-based DOM ordinals, never button text, HTML, labels or blocker details.
export function blockedControls(stage) {
  const doc = stage.ownerDocument, view = doc.defaultView;
  const controls = stage.querySelectorAll('button,[role="button"],a[href],input:is([type="button"],[type="submit"],[type="reset"],[type="image"])');
  const visible = el => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, contentVisibilityAuto: true });
  const blocked = [];
  controls.forEach((control, i) => {
    if (control.matches(':disabled') || control.closest('[inert],[aria-disabled="true"]') ||
        view.getComputedStyle(control).pointerEvents === 'none' || !visible(control)) return;
    const { left, top, width, height } = control.getBoundingClientRect();
    const x = left + width / 2, y = top + height / 2;
    if (width <= 0 || height <= 0 || x < 0 || y < 0 || x >= view.innerWidth || y >= view.innerHeight) return;
    // Require a real hit area (not clipped away). Ignore transparent layers and intentional
    // marker-on-marker overlap inside this stage, but not a panel or a different stage.
    const layers = doc.elementsFromPoint(x, y);
    const front = layers.find(visible);
    if (front && !stage.contains(front) && layers.some(el => control.contains(el))) blocked.push(i + 1);
  });
  return blocked;
}

// Read-only browser probe. Walk just this trip; a Range is local to the probe, not the selection.
// Only HTML tag names leave the page. No text, labels, attributes or character offsets are returned.
export function settingsOverlaps(scene) {
  const doc = scene.ownerDocument, view = doc.defaultView;
  const gear = doc.getElementById('settings');
  const visible = el => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, contentVisibilityAuto: true });
  if (!gear || !visible(gear) || gear.closest('[hidden],[aria-hidden="true"]')) return [];
  const box = gear.getBoundingClientRect();
  const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
  // Use the live 44px button, including any scaling. Ignore a 1px graze at the circular rim.
  const radius = Math.min(box.width, box.height) / 2 - 1;
  const viewport = { left: 0, top: 0, right: view.innerWidth, bottom: view.innerHeight };
  function intersects(rect, clip, glyph = false) {
    // Trim a little font leading, but never treat the unused end of a line as ink.
    const inset = glyph ? rect.height * 0.1 : 0;
    const l = Math.max(rect.left, clip.left), r = Math.min(rect.right, clip.right);
    const t = Math.max(rect.top + inset, clip.top), b = Math.min(rect.bottom - inset, clip.bottom);
    if (r - l < 1 || b - t < 1) return null;
    const x = Math.max(l + 0.5, Math.min(cx, r - 0.5));
    const y = Math.max(t + 0.5, Math.min(cy, b - 0.5));
    return (x - cx) ** 2 + (y - cy) ** 2 < radius ** 2 ? { x, y } : null;
  }
  // A caption can extend past its wrapper; only the viewport and real clipping ancestors bound it.
  if (radius <= 0 || !intersects(box, viewport)) return [];
  const gearInteractive = view.getComputedStyle(gear).pointerEvents !== 'none';
  const range = doc.createRange(), tags = new Set();
  function rects(node, start, end) {
    range.setStart(node, start);
    range.setEnd(node, end);
    return range.getClientRects();
  }
  function covered(node, el) {
    // Reject far-away runs by line fragments before style walks or per-character geometry.
    const near = (a, b) => Array.from(rects(node, a, b)).some(r => intersects(r, viewport));
    if (!node.length || !near(0, node.length)) return false;
    const style = view.getComputedStyle(el);
    // display:contents has no hit box of its own, but its text can still be visible.
    let owner = el;
    while (owner && view.getComputedStyle(owner).display === 'contents') owner = owner.parentElement;
    if (!owner || !visible(owner) || style.visibility === 'hidden') return false;
    const fill = style.webkitTextFillColor || style.color;
    if (style.backgroundClip !== 'text' && /^(?:transparent|rgba\(.*,\s*0\))$/.test(fill)) return false;
    const clip = { ...viewport };
    // Range rectangles are NOT clipped by scroll containers, line clamps or overflow:hidden.
    for (let parent = owner; parent && parent !== doc.scrollingElement; parent = parent.parentElement) {
      const css = view.getComputedStyle(parent);
      if (css.display === 'contents' || (css.overflowX === 'visible' && css.overflowY === 'visible')) continue;
      const bounds = parent.getBoundingClientRect();
      if (css.overflowX !== 'visible') {
        clip.left = Math.max(clip.left, bounds.left);
        clip.right = Math.min(clip.right, bounds.right);
      }
      if (css.overflowY !== 'visible') {
        clip.top = Math.max(clip.top, bounds.top);
        clip.bottom = Math.min(clip.bottom, bounds.bottom);
      }
    }
    if (!intersects(clip, viewport)) return false;
    // Inspect one UTF-16 unit at a time only to skip spaces and avoid splitting surrogate pairs.
    const unit = i => node.substringData(i, 1).charCodeAt(0);
    const trail = i => (unit(i) & 0xfc00) === 0xdc00;
    // Split long runs so only short spans near the gear need individual glyph ranges.
    function scan(start, end) {
      if (end - start > 16) {
        let mid = Math.floor((start + end) / 2);
        if (trail(mid)) mid--;
        return (near(start, mid) && scan(start, mid)) || (near(mid, end) && scan(mid, end));
      }
      for (let i = start, next; i < end; i = next) {
        const code = unit(i);
        next = i + 1;
        if ((code & 0xfc00) === 0xd800 && next < end && trail(next)) next++;
        if (code <= 32 || code === 160 || (code >= 0x2000 && code <= 0x200f) || code === 0x3000) continue;
        for (const rect of rects(node, i, next)) {
          const point = intersects(rect, clip, true);
          if (!point) continue;
          // Also respect clip paths, stacking order and rounded corners. Non-interactive
          // captions can still be painted even though they do not participate in hit testing.
          const hits = doc.elementsFromPoint(point.x, point.y);
          if (gearInteractive && !gear.contains(hits.find(visible) ?? null)) continue;
          if (style.pointerEvents !== 'none' && !hits.some(hit => owner.contains(hit))) continue;
          return true;
        }
      }
      return false;
    }
    return scan(0, node.length);
  }
  function walk(el) {
    if (el === gear || el.matches('svg,script,style,template,noscript,[hidden],[aria-hidden="true"],.sr-only,.visually-hidden')) return;
    for (const node of el.childNodes) {
      if (node.nodeType === 1) walk(node);
      else if (node.nodeType === 3 && !tags.has(el.localName) && covered(node, el)) tags.add(el.localName);
    }
  }
  walk(scene);
  return [...tags];
}

// Serialized directly by Playwright: keep this function self-contained. Find the cut spanning
// the midpoint, then bisect index/holding boundaries, NOT y plateaus (easing/rounding/holds).
export function traceTravel({ start, distance, travelMs, durationMs }, shot = globalThis.sonnetShot) {
  const issues = [], frames = [];
  const result = { issues, frames };
  const fail = message => { issues.push(message); return result; };
  const fmt = n => Math.round(n * 100) / 100;
  if (typeof shot !== 'function') return fail('window.sonnetShot is missing');
  if (![start, distance, durationMs].every(Number.isFinite) || distance < 3 || durationMs <= 0 ||
      !Number.isSafeInteger(travelMs) || travelMs <= 0) {
    return fail(`Invalid director range: start=${start}, travel=${distance}px, data-travel=${travelMs}ms, duration=${durationMs}ms`);
  }
  let at;
  function pose(ms) {
    at = ms;
    const point = shot(ms);
    if (!Number.isFinite(point?.y) || !Number.isInteger(point.index) || point.index < 0) throw new Error();
    return point;
  }
  function first(test) {
    let lo = 0, hi = durationMs;
    for (let i = 0; i < 60 && hi - lo > 0.001; i++) {
      const mid = (lo + hi) / 2;
      if (test(pose(mid))) hi = mid;
      else lo = mid;
    }
    return hi;
  }
  try {
    const middle = start + distance / 2;
    if (pose(0).y > middle || pose(durationMs).y < middle) return fail(`Director cannot reach y=${fmt(middle)}`);
    const mid = first(s => s.y >= middle);
    const center = pose(mid);
    const index = center.index;
    if (center.holding) return fail(`Director holds at midpoint (cut ${index}, ${fmt(mid)}ms)`);
    const begin = first(s => s.index > index || (s.index === index && !s.holding));
    const end = first(s => s.index > index);
    const span = end - begin;
    const cut = `cut ${index} [${fmt(begin)}, ${fmt(end)}]ms`;
    if (!(begin < mid && mid < end)) return fail(`${cut}: no continuous travel through midpoint`);
    // data-travel and the director clock are both milliseconds. Do not scale the tolerance with duration.
    if (Math.abs(span - travelMs) > 2) {
      issues.push(`${cut}: travel ${fmt(span)}ms, expected ${travelMs}ms from data-travel`);
    }
    let lastY = pose(begin).y;
    for (let i = 1; i <= 32; i++) {
      const ms = begin + span * i / 32;
      const s = pose(ms);
      if (s.y < lastY - 0.01 || (i < 32 && (s.holding || s.index !== index))) {
        issues.push(`${cut}: reversed or interrupted at ${fmt(ms)}ms, y=${fmt(lastY)} -> ${fmt(s.y)}`);
        break;
      }
      lastY = s.y;
    }
    for (const [name, ms, p] of [['start', begin, 0], ['middle', mid, 0.5], ['end', end, 1]]) {
      const y = pose(ms).y, target = start + distance * p;
      if (Math.abs(y - target) > 2) issues.push(`${cut} ${name}: sonnetShot y=${fmt(y)}, expected ${fmt(target)}`);
      frames.push({ name, ms, p, y });
    }
    return result;
  } catch {
    return fail(`Invalid or throwing sonnetShot at ${fmt(at)}ms (expected finite y and integer index)`);
  }
}
