// Reflection of a disk on a body of water. ViewBox 0 0 800 480. Water begins at y=230.

const VIEWBOX_WIDTH = 800;
const WATER_Y = 230;
const RADIUS = 64;
const TAU = 2 * Math.PI;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function clamp(value, min, max) {
  const n = Number(value);
  return Number.isNaN(n) ? min : Math.max(min, Math.min(max, n));
}

function normalizeBandCount(count) {
  return Math.trunc(clamp(count, 12, 160));
}

// Pass the displayed viewBox width in CSS pixels, assuming uniform scaling.
export function reflectionDetail(renderWidth, dpr, maxBands = 64) {
  const width = Number.isFinite(renderWidth) && renderWidth > 0 ? renderWidth : 0;
  const ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const limit = Number.isFinite(maxBands) ? maxBands : 64;

  // The settled disk is the shortest column. Budget two device pixels per
  // center-to-center interval, unless the 12-row minimum takes precedence.
  const heightPx = width * ratio * (2 * RADIUS) / VIEWBOX_WIDTH;
  const pitchPx = 2;
  // Round down in groups of four so a resize only changes texture every 50 device pixels.
  const step = 4;
  const budget = step * Math.floor(heightPx / (pitchPx * step));
  return normalizeBandCount(Math.min(limit, budget));
}

// Return a stateless SVG frame sampler. Each row keeps its identity on rewind.
export function createReflection(count) {
  const size = normalizeBandCount(count);
  const rows = Array.from({ length: size }, (_, i) => {
    // Sample chord midpoints so even the two polar slices have positive width.
    const u = (i + 0.5) / size;
    const chord = 2 * RADIUS * Math.sqrt(1 - (2 * u - 1) ** 2);
    const phase = (i + 1) * GOLDEN_ANGLE;
    const scatter = Math.sin(phase);
    return {
      u,
      chord,
      // Distant glints are closer together; outlying fragments are shorter.
      offset: (36 + 76 * u) * scatter,
      fraction: 0.63 - 0.48 * scatter ** 2,
      grain: Math.cos(3 * phase),
      wavePhase: TAU * u * (20 - 5 * u),
    };
  });

  return (progress) => {
    const p = clamp(progress, 0, 1);
    const t = p * p * (3 - 2 * p);
    const rough = 1 - t;
    const cx = 320 + 144 * t;
    const cy = 150 - 60 * t;

    // The stretched water column [236, 428] settles onto the mirrored disk.
    const top = 2 * WATER_Y - cy - RADIUS - 10 * rough;
    const span = (2 + rough) * RADIUS;
    const thickness = Math.min(4, span / size);
    const bands = rows.map(({ u, chord, offset, fraction, grain, wavePhase }) => {
      const wave = wavePhase - TAU * t;
      const light = 0.5 + 0.3 * Math.cos(wave) + 0.2 * grain;
      const drift = rough * offset + (2 + 8 * rough) * Math.sin(wave + grain);
      const width = chord * (rough * fraction + t * (0.94 + 0.06 * light));
      const height = thickness * (0.45 + 0.43 * light);
      return {
        x: cx + drift - width / 2,
        y: top + u * span - height / 2,
        width,
        height,
        opacity: (0.35 + 0.56 * light) * (0.7 + 0.3 * t),
      };
    });

    return { cx, cy, r: RADIUS, bands };
  };
}

// Compute once per layout. Subtract this distance from both the moon and the bands.
export function safeReflectionOffset(count, requested, padding = 4) {
  // The halo starts at x = 224 and moves right. Rows with offset >= 0
  // always start at x >= 320 - 10 - 64 = 246, even at full width.
  // For offset < 0, (1 - t) * offset moves right. Since sine is 1-Lipschitz,
  // the oscillation can lose at most (8 + 10 * TAU) * t from its initial value.
  // Half-width can grow by at most 64 * t. Together these cost less than the
  // center's 144 * t advance, so the global leftmost edge occurs at t = 0.
  const { cx, r, bands } = createReflection(count)(0);
  const left = bands.reduce((edge, band) => Math.min(edge, band.x), cx - 1.5 * r);

  // If the requested padding cannot fit even without a shift, leave the group in place.
  const margin = clamp(padding, 0, left);
  return clamp(requested, 0, left - margin);
}
