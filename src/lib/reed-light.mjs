// Light on the ink lake. All distances, including the pen widths, are CSS pixels.
const pearl = '#fff3cc';
const honey = '#ffd18a';
const ember = '#f5a453';
const jade = '#a6d7c5';
const glimmerLevel = 0.808;

function ease(a, b, t) {
  const p = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return p * p * (3 - 2 * p);
}

// Two cuts of a wet nib. Vary the belly of the stroke, not its pointed ends.
function cut(ctx, color, alpha, weight, x0, y0, cx, cy, x1, y1) {
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy - weight, x1, y1);
  ctx.quadraticCurveTo(cx, cy + weight, x0, y0);
  ctx.fill();
}

function fleck(ctx, color, alpha, x, y, half, weight, tilt = 0, bow = 0) {
  cut(ctx, color, alpha, weight, x - half, y - tilt, x - 0.16 * half, y + bow, x + half, y + tilt);
}

function lamp(ctx, x, y, pen, alpha) {
  if (!alpha) return;
  const r = 22 * pen;
  const bloom = ctx.createRadialGradient(x, y, 0, x, y, r);
  bloom.addColorStop(0, '#fffde0');
  bloom.addColorStop(0.055, '#fff2b6');
  bloom.addColorStop(0.094, 'rgba(255,198,101,0.87)');
  bloom.addColorStop(0.16, 'rgba(255,171,66,0.36)');
  bloom.addColorStop(0.45, 'rgba(255,153,61,0.09)');
  bloom.addColorStop(1, 'rgba(255,149,55,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = bloom;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  fleck(ctx, honey, alpha * 0.42, x, y + pen, 11 * pen, 0.85 * pen, -0.3 * pen);
  fleck(ctx, pearl, alpha, x, y, 3.2 * pen, 1.3 * pen);
}

// A wave in grazing perspective: the near lip advances farther than the far
// one. Short, unequal pieces sample the same corrugated surface at three
// points each. Return the projected front so it can also refract the light.
function ripple(ctx, x, y, reach, slope, progress, pen, alpha, lag = 0) {
  const age = progress - lag;
  if (age <= 0 || age >= 1) return null;
  const phase = 16 * lag; // Stagger the breaks in successive crests.
  const energy = ease(0, 0.14, age) * (1 - ease(0.37, 1, age));
  const rx = reach * age * (1.34 - 0.34 * age);
  const ry = rx * slope;
  const cy = y + 0.51 * age * ry;
  const chop = Math.min(pen, 0.18 * ry);
  function edge(a) {
    const dx = rx * Math.cos(a);
    const cross = 0.8 * Math.sin(9 * a - 5 * age) + 0.48 * Math.sin(0.13 * dx / pen + 17 * a);
    return [x + dx, cy + ry * Math.sin(a) + chop * cross];
  }

  const pieces = 26;
  const step = 2 * Math.PI / pieces;
  for (let i = 0; i < pieces; i++) {
    const a = step * (i + 0.5 + 0.18 * Math.sin(4.1 * i + phase));
    const arc = step * (0.4 + 0.17 * Math.sin(2.4 * i - phase) + 0.07 * Math.cos(7 * i));
    const [x0, y0] = edge(a - arc);
    const [xm, ym] = edge(a);
    const [x1, y1] = edge(a + arc);
    const front = Math.sin(a);
    const glint = 0.69 + 0.31 * Math.cos(3.7 * i + 4 * age - phase);
    const light = alpha * energy * glint * (0.24 + 0.76 * Math.abs(front));
    const width = pen * (1 - 0.27 * age) * (0.74 + 0.48 * glint + 0.22 * front);
    cut(ctx, front > 0.54 ? honey : jade, light, width, x0, y0,
      2 * xm - (x0 + x1) / 2, 2 * ym - (y0 + y1) / 2, x1, y1);
  }
  return { x, cy, slope, ry, energy };
}

// Signed distance in vertical pixels. A lit crest has a dim trough either side.
function refraction(wave, x, y, pen) {
  if (!wave) return 0;
  const dx = (x - wave.x) * wave.slope;
  const d = (Math.hypot(dx, y - wave.cy) - wave.ry) / pen;
  return wave.energy * Math.cos(0.68 * d) * Math.exp(-0.04 * d * d);
}

function column(ctx, scene, x, y, side, alpha) {
  if (!alpha) return;
  const { center, meet, foot, pen, t, join, release, wave } = scene;
  const start = y + Math.min(3.4 * pen, 0.025 * (foot - y));
  const facets = 52;
  for (let i = 0; i < facets; i++) {
    // Surface facets keep their identity on a seek. Compress their spacing
    // toward the horizon; move two longer trains of waves through them.
    const tooth = Math.sin(1.73 * i * i + 2.1 * side);
    const s = (i + 0.5 + 0.32 * tooth) / facets;
    const depth = s * (0.36 + 0.64 * s);
    const row = start + (foot - start) * depth;
    const bend = join * ease(start + 0.06 * (meet - start), meet, row);
    const swell = Math.sin(23 * depth - 5 * t + side * (1 - bend));
    const chop = Math.sin(71 * depth + 7 * t + 1.2 * side);
    const drift = (1 + 14 * depth) * (0.67 * swell + 0.43 * chop + 0.53 * tooth);
    const axis = x + (center - x) * bend + pen * drift;
    const crest = refraction(wave, axis, row, pen);
    const px = axis + pen * 3 * crest * side;
    const py = row + pen * (0.82 * chop + 1.4 * crest);

    // Only the pooled tail remains after the two lamps go out.
    const pool = ease(meet - 0.24 * (foot - meet), meet, row);
    const fade = (1 - release * (1 - 0.68 * pool)) * (1 - ease(0.61, 1, depth));
    if (!fade) continue;
    const grain = 0.5 + 0.5 * Math.cos(3.92 * i + tooth + side);
    const shine = (0.24 + 0.64 * grain + 0.12 * chop) * (1 + 0.48 * crest);
    const light = alpha * Math.min(1, shine) * fade * (1 - 0.42 * depth) * (1 - 0.32 * bend);
    const half = pen * (2.5 + 12 * depth) * (0.94 + 0.5 * tooth + 0.22 * crest);
    const weight = pen * (0.78 + 0.68 * grain);
    const tilt = pen * (0.21 * swell + 0.32 * depth * chop);
    fleck(ctx, ember, 0.18 * light, px, py, half * 1.46, weight * 2.7, tilt);
    fleck(ctx, grain > 0.74 ? pearl : honey, light, px, py, half, weight, tilt, pen * 0.63 * chop);
    if (i % 3 === 1) {
      fleck(ctx, honey, 0.57 * light, px + 1.5 * half * tooth, py + 1.7 * pen, half * 0.44, weight * 0.72);
    }
  }
}

// A serif seven sampled from baseline to cap (i.e. upside down). Horizontal
// distances are in ems about the middle of a Times half-em digit cell. Only
// these ink spans reflect; the intervening water belongs to the painting.
function seven(ctx, x, top, height, em, side, t, alpha) {
  const rows = 64;
  const step = height / (rows + 4); // room for the nib and surface displacement
  for (let i = 0; i < rows; i++) {
    const d = (i + 0.5) / rows;
    const bar = d >= 0.86;
    const shoulder = -0.206 + 0.04 * ease(0.72, 1, d);
    const left = bar ? shoulder : -0.15 + d * (0.222 + 0.085 * d) + 0.04 * (1 - ease(0, 0.06, d));
    const right = -0.055 + d * (0.17 + 0.094 * d);

    // The swell crosses both glyphs; shorter transverse waves break them
    // differently. Keep the facets attached to their rows throughout a seek.
    const tooth = Math.sin(1.73 * i * i + 0.5 * side);
    const swell = Math.sin(22 * d - 3 * t + 0.28 * side);
    const chop = Math.sin(69 * d + 2 * t + side);
    const axis = x + em * ((0.004 + 0.007 * d) * swell + 0.005 * (tooth + chop));
    const y = top + step * (i + 2.5 + 0.32 * tooth + 0.18 * chop);
    const light = alpha * ease(0, 0.065, d) * (1 - ease(0.92, 1, d));

    // Divide the crossbar into staggered shards, not a stack of solid stripes.
    const pieces = bar ? 3 : (i % 4 === 0 ? 2 : 1);
    let a = left;
    for (let j = 0; j < pieces; j++) {
      const grain = Math.sin(2.15 * i + 2.3 * j + side);
      const b = j + 1 === pieces ? right : left + (right - left) * (j + 1 + 0.19 * grain) / pieces;
      const half = em * (b - a) * (0.55 + 0.12 * grain);
      const shine = light * (0.39 + 0.11 * tooth + 0.12 * grain);
      fleck(ctx, grain > 0.88 ? pearl : honey, shine, axis + em * (a + b) / 2,
        y + 0.2 * step * grain, half, step * (0.84 + 0.2 * grain), step * 0.24 * chop, step * 0.3 * swell);
      a = b;
    }

    // The bracket flares out to meet the underside of the bar.
    if (!bar && d > 0.72) {
      const width = 0.018 + 0.103 * (1 - Math.sqrt((0.86 - d) / 0.14));
      fleck(ctx, honey, 0.4 * light, axis + em * (shoulder + width / 2), y,
        em * width / 2, step * 0.86, step * 0.16 * tooth);
    }
    if (!bar && i % 3 === 1) {
      const edge = tooth > 0 ? right + 0.016 : left - 0.016;
      fleck(ctx, ember, 0.21 * light, axis + em * edge, y + 0.53 * step, 0.022 * em, 0.43 * step);
    }
  }
}

function lakeInk(ctx) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.shadowColor = 'transparent';
  if ('filter' in ctx) ctx.filter = 'none';
}

// Independent final-title cue. No font load, readback, mask or full-frame
// blend. The title is centered with one tracking interval between the digits.
export function paintWake(ctx, w, h, progress) {
  if (!(Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0 && progress > 0)) return;
  const t = ease(0, 1, progress);
  // Match the stage's inclusive width and aspect-ratio queries in CSS pixels.
  const fullSize = w <= 720 || w / h <= 4 / 5;
  const em = Math.min(0.53 * w, 0.49 * h) * (fullSize ? 1 : 0.76);
  const offset = (0.5 - 0.075) * em / 2;
  const center = w / 2;
  ctx.save();
  try {
    lakeInk(ctx);
    const alpha = ctx.globalAlpha * t;
    seven(ctx, center - offset, 0.67 * h, 0.23 * h, em, -1, t, alpha);
    seven(ctx, center + offset, 0.67 * h, 0.23 * h, em, 1, t, alpha);
    // Catch the existing glimmer, not a third point elsewhere on the lake.
    lamp(ctx, center, glimmerLevel * h, Math.min(em / 200, h / 720), 0.86 * alpha);
  } finally {
    ctx.restore();
    ctx.beginPath();
  }
}

// Paint onto a fresh transparent layer or directly after the lake. The caller
// supplies the DPR transform. No bitmap, clock or previous frame is consulted.
export function paintReeds(ctx, w, h, u) {
  if (!(Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0)) return;
  const t = u > 0 ? Math.min(u, 0.96) : 0;
  const pen = Math.max(0.68, Math.min(w / 470, h / 800));
  const center = 0.5 * w;
  const span = Math.min(0.15 * w, 0.16 * h);
  const meet = glimmerLevel * h;
  const second = ease(0.19, 0.33, t);
  const glide = ease(0.38, 0.75, t);
  const join = ease(0.46, 0.70, t);
  const release = ease(0.71, 0.94, t);
  const gap = span * (1 - 0.73 * glide);
  const left = (0.691 + 0.009 * glide) * h;
  const right = (0.675 + 0.025 * glide) * h;

  ctx.save();
  try {
    const alpha = ctx.globalAlpha;
    lakeInk(ctx);
    ctx.beginPath();
    ctx.rect(0, 0.62 * h, w, 0.38 * h);
    ctx.clip();

    // The first ring stays at the point of arrival as the light drifts away.
    const pulse = (t - 0.27) / 0.36;
    const ring = ripple(ctx, center + span, 0.675 * h, span * 2.04, 0.14, pulse, pen, alpha * 0.51);
    ripple(ctx, center + span, 0.675 * h, span * 2.04, 0.14, pulse, pen, alpha * 0.21, 0.115);

    // Longer, shallower wavelets draw out from the shared reflection.
    const wake = (t - 0.64) / 0.43;
    const front = ripple(ctx, center, meet, span * 2.58, 0.079, wake, pen, alpha * 0.55);
    ripple(ctx, center, meet, span * 2.58, 0.079, wake, pen, alpha * 0.26, 0.115);
    ripple(ctx, center, meet, span * 2.58, 0.079, wake, pen, alpha * 0.14, 0.24);

    const scene = { center, meet, foot: 0.924 * h, pen, t, join, release, wave: ring || front };
    column(ctx, scene, center - gap, left, -1, alpha);
    column(ctx, scene, center + gap, right, 1, alpha * second);

    // On narrow screens give the hot cores more area, not the whole lake
    // more exposure. Keep the original pen for the columns and ripples.
    const narrow = 1 - ease(420, 720, w);
    const pin = pen * (1 + 0.18 * narrow);
    lamp(ctx, center - gap, left, pin, alpha * (1 - release));
    lamp(ctx, center + gap, right, pin, alpha * second * (1 - release));

    const glimmer = alpha * ease(0.60, 0.71, t) * (1 - (0.32 - 0.1 * narrow) * release);
    if (glimmer) {
      fleck(ctx, ember, 0.22 * glimmer, center, meet, pin * 21, pin * 4.5);
      fleck(ctx, honey, glimmer, center, meet, pin * 13, pin * 1.3, -0.35 * pin);
      fleck(ctx, pearl, glimmer, center - pin, meet, pin * 4.5, pin * 1.7);
    }
  } finally {
    ctx.restore();
    ctx.beginPath();
  }
}
