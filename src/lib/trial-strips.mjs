// Comparison of independent runs. Each separate mark has a categorical outcome.
export const cardWidth = 600;

function smoothstep(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

function checkProgress(progress) {
  if (!Number.isFinite(progress)) {
    throw new TypeError('progress must be a finite number');
  }
}

/**
 * One immutable SVG row per group, including empty groups. Counts are copied
 * at construction. sample returns lengths; sampleInk returns { base, accent }
 * opacities for two full-length strokes at the same x. Both return fresh
 * frames and hold the nearest endpoint outside [0, 1]. Use 1 for static views.
 */
export function createTrialStrips(totals, marked) {
  if (!Array.isArray(totals) || !Array.isArray(marked)) {
    throw new TypeError('totals and marked must be arrays');
  }
  const size = totals.length;
  if (size !== marked.length) {
    throw new RangeError('totals and marked must have the same length');
  }

  // Read each count once and validate every group before allocating the ticks.
  const groups = [];
  let largest = 0;
  let nonempty = 0;
  for (let i = 0; i < size; i++) {
    const total = totals[i];
    const hits = marked[i];
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(hits)) {
      throw new TypeError(`Group ${i}: counts must be safe integers`);
    }
    if (total < 0 || total > 0xffff_ffff || hits < 0 || hits > total) {
      throw new RangeError(`Group ${i}: total must be a valid array length and 0 <= marked <= total`);
    }
    groups.push({ total, hits, rank: nonempty });
    if (total > 0) nonempty++;
    largest = Math.max(largest, total);
  }

  // Center each line in a shared slot; shorter rows use the same left prefix.
  const pitch = cardWidth / Math.max(1, largest);
  const rows = groups.map(({ total, hits }) => {
    const row = Array.from({ length: total }, (_, j) =>
      Object.freeze({ x: (j + 0.5) * pitch, marked: j < hits }),
    );
    return Object.freeze(row);
  });
  Object.freeze(rows);

  // Spend at most a quarter of the shot on each stagger. A singleton uses
  // its unused stagger time to grow instead. Empty rows take no screen time.
  const groupSpan = nonempty > 1 ? 0.25 : 0;
  const groupStep = groupSpan / Math.max(1, nonempty - 1);
  function sample(progress) {
    checkProgress(progress);
    return rows.map((row, i) => {
      const local = progress - groups[i].rank * groupStep;
      const sweep = row.length > 1 ? 0.25 : 0;
      const tickStep = sweep / Math.max(1, row.length - 1);
      const duration = 1 - groupSpan - sweep;
      return row.map((_, j) => smoothstep((local - j * tickStep) / duration));
    });
  }

  // Fade in every trial together by halfway, then all hits together. A
  // left-to-right sweep would temporarily overrepresent the marked prefix.
  function sampleInk(progress) {
    checkProgress(progress);
    const base = smoothstep(2 * progress);
    const accent = smoothstep(2 * progress - 1);
    return rows.map(row => row.map(({ marked }) => ({
      base,
      accent: marked ? accent : 0,
    })));
  }

  return { rows, sample, sampleInk };
}
