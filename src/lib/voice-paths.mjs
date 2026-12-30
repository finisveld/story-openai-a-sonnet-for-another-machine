// SVG score, viewBox 0 0 980 190. Each of two rails carries four colored blocks.
const STRANDS = 12;
const BLOCKS = 4;
const CELL = 980 / 8;
const INSET = 4; // Also the end margin of the original score.
const DX = 3;
const STEPS = (980 - 2 * INSET) / DX;
const PART = STEPS / BLOCKS; // 81 intervals, with a shared sample at each join.
const LIFT = 0.15;
const JOIN = 0.5;
const REFINE = 0.97;

// Sample the original score just once, independently of the buffer layout.
const arc = Array.from({ length: STEPS + 1 }, (_, x) => Math.sin(Math.PI * x / STEPS));
const commands = arc.map((_, x) => `${x ? ' L' : 'M'}${INSET + x * DX} `);
const lines = Array.from({ length: 2 * STRANDS }, (_, index) => {
  const row = Math.floor(index / STRANDS);
  const strand = index % STRANDS;
  const sign = row ? 1 : -1;
  const rail = 95 + sign * (16 + strand * 1.45);
  const wave = arc.map((a, x) => 95 + sign * (
    Math.sin(x * 0.049 + strand * 0.105 + row) * a * (66 - strand * 0.9)
    + 16 * (1 - a) + strand * 1.45
  ));
  // Round once for both the final SVG and its numeric guide coordinates.
  // Keep the unrounded wave for the existing morph frames.
  const fixed = wave.map(value => value.toFixed(2));
  const finalY = Float64Array.from(fixed, Number);
  const path = fixed.map((y, i) => commands[i] + y).join('');
  return { row, strand, rail, wave, finalY, path };
});

// Restart the stride at each seam, even when it does not divide 81.
function sampleGrid(stride) {
  if (!Number.isInteger(stride) || stride < 1 || stride > PART) {
    throw new RangeError(`Expected an integer stride in 1..${PART}`);
  }
  const joined = [];
  for (let first = 0; first < STEPS; first += PART) {
    for (let j = 0; j < PART; j += stride) joined.push(first + j);
  }
  joined.push(STEPS);
  return { joined, piece: joined.filter(i => i <= PART) };
}

const full = sampleGrid(1);
const tips = [0, PART];

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function draw({ row, strand, rail, wave }, p, paired, grid = full) {
  // Start pulling while flat; overlap the rise with the end of the pull.
  const rise = smooth(Math.max(0, p - LIFT) / (1 - LIFT));
  const base = rail * (1 - rise);
  const y = value => (base + rise * value).toFixed(2);
  let d = '';
  if (p >= JOIN) {
    // Reintroduce skipped vertices on their coarse chords before moving them
    // to the exact wave. This also prevents a snap when leaving p=1 in reverse.
    const detail = grid !== full && p > REFINE ? smooth((p - REFINE) / (1 - REFINE)) : 0;
    let prev = 0;
    for (const i of grid.joined) {
      if (detail) {
        for (let j = prev + 1; j < i; j++) {
          const chord = wave[prev] + (wave[i] - wave[prev]) * (j - prev) / (i - prev);
          d += commands[j] + y(chord + detail * (wave[j] - chord));
        }
        prev = i;
      }
      d += commands[i] + y(wave[i]);
    }
    return d;
  }

  // Fan out the tips slightly without changing either endpoint or overshooting.
  const t = smooth(p / JOIN);
  const pull = t + t * (1 - t) * (strand / (STRANDS - 1) - 0.5);
  const width = (1 - pull) * (CELL - 2 * INSET) + pull * PART * DX;
  const offsets = rise === 0 ? tips : grid.piece;
  for (let block = 0; block < BLOCKS; block++) {
    const cell = row + block * (paired ? 1 : 2);
    const first = block * PART;
    const left = INSET + (1 - pull) * cell * CELL + pull * first * DX;
    // Adjacent pieces use the same y at their facing tips. At JOIN their x
    // also agrees, so dropping the three extra moves changes no geometry.
    for (const j of offsets) {
      const x = left + width * j / PART;
      d += (j ? ' L' : block ? ' M' : 'M') + x.toFixed(2) + ' ' + y(wave[first + j]);
    }
  }
  return d;
}

const starts = [false, true].map(paired => Object.freeze(lines.map(line => draw(line, 0, paired))));
const end = Object.freeze(lines.map(line => line.path));

function clamp(progress) {
  return progress > 0 ? Math.min(progress, 1) : 0; // NaN falls back to the blocks.
}

// Two arguments retain the static edition's exact path, including formatting.
export function voicePath(row, strand, progress = 1, paired = false) {
  if ((row !== 0 && row !== 1) || !Number.isInteger(strand) || strand < 0 || strand >= STRANDS) {
    throw new RangeError('Expected row 0..1 and strand 0..11');
  }
  const index = row * STRANDS + strand;
  const p = clamp(progress);
  if (p === 0) return starts[paired ? 1 : 0][index];
  return p === 1 ? end[index] : draw(lines[index], p, paired);
}

// Reuse one sampler per layout. Frames are in row * 12 + strand order.
// stride=3 samples every third point in motion; all samplers share static frames.
export function createVoicePaths(paired = false, stride = 1) {
  const grid = stride === 1 ? full : sampleGrid(stride);
  const start = starts[paired ? 1 : 0];
  return (progress = 1) => {
    const p = clamp(progress);
    if (p === 0) return start;
    if (p === 1) return end;
    return lines.map(line => draw(line, p, paired, grid));
  };
}

function guideAt(row, x, i, t) {
  let min = Infinity, max = -Infinity;
  let minDy = 0, maxDy = 0;
  const side = t === 1 ? -1 : 1;
  const first = row * STRANDS;
  for (let n = first; n < first + STRANDS; n++) {
    // Interpolate each strand first: the outermost strands can change even
    // inside one SVG segment. At a tie, use the edge on the chosen side.
    const ys = lines[n].finalY;
    const dy = ys[i + 1] - ys[i];
    const y = ys[i] + t * dy;
    if (y < min || (y === min && side * dy < side * minDy)) {
      min = y;
      minDy = dy;
    }
    if (y > max || (y === max && side * dy > side * maxDy)) {
      max = y;
      maxDy = dy;
    }
  }
  const angle = Math.atan2((minDy + maxDy) / 2, DX) * 180 / Math.PI;
  return { x, y: (min + max) / 2, angle };
}

// Horizontal progress on the finished score, always in row order. Angles
// point toward +x in SVG degrees, using the outgoing tangent except at the end.
export function voiceGuides(progress) {
  const p = typeof progress === 'number' ? clamp(progress) : 0;
  const sample = p * STEPS;
  // A progress of k / STEPS can round just below k at a vertex.
  const nearest = Math.round(sample);
  const u = Math.abs(sample - nearest) <= STEPS * Number.EPSILON ? nearest : sample;
  const i = Math.min(Math.floor(u), STEPS - 1);
  const t = u - i;
  const x = INSET + u * DX;
  return [guideAt(0, x, i, t), guideAt(1, x, i, t)];
}
