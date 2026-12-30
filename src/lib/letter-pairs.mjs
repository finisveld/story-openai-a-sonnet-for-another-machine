// Seventeen correspondent dots. Two independent pairs move away from a shared table.
export const radius = 144; // SVG viewBox -320 -200 640 400

const TAU = 2 * Math.PI;
const rowY = [-78, 78];
const endX = 202;
const flightX = endX - 36; // room for the dot and half the envelope diagonal
const waveHeight = 8;

function readPair(value) {
  if (!Array.isArray(value) || value.length !== 2 ||
      !Object.hasOwn(value, 0) || !Object.hasOwn(value, 1)) {
    throw new TypeError('pairs must have the form [[a, b], [c, d]]');
  }
  return [value[0], value[1]];
}

function smooth(start, end, progress) {
  if (progress <= start) return 0;
  if (progress >= end) return 1;
  const t = (progress - start) / (end - start);
  return t * t * (3 - 2 * t);
}

function onCircle(index, count, r) {
  const theta = TAU * index / count;
  return { x: r * Math.sin(theta), y: -r * Math.cos(theta) };
}

function rotate({ x, y }, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return { x: c * x - s * y, y: s * x + c * y };
}

const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

// A straight morph can swap two dots through each other. Choose the smallest
// common turn of the starting quartet that keeps all six pairs apart.
function openingTurn(roles) {
  const blocked = [];
  const choices = [0];
  for (const [i, a] of roles.entries()) {
    for (const b of roles.slice(0, i)) {
      const sx = a.from.x - b.from.x, sy = a.from.y - b.from.y;
      const ex = a.to.x - b.to.x, ey = a.to.y - b.to.y;
      const distance = Math.hypot(sx, sy);
      const gap = Math.min(18, distance / 3);
      // The relative position traces a segment. Tangents to the gap disk
      // bound the unsafe turns around exact opposition. Each arc is < 53°,
      // so even six arcs leave a safe turn, either zero or an arc endpoint.
      const center = Math.atan2(-ey, -ex) - Math.atan2(sy, sx);
      const half = Math.asin(gap / distance) + Math.asin(gap / Math.hypot(ex, ey));
      blocked.push({ center, half });
      choices.push(center - half, center + half);
    }
  }
  return choices.map(wrap).sort((a, b) => Math.abs(a) - Math.abs(b))
    .find(turn => blocked.every(({ center, half }) => Math.abs(wrap(turn - center)) >= half - 1e-12));
}

function letter(y, start, end, progress) {
  const t = smooth(start, end, progress);
  const phase = TAU * t;
  return {
    x: flightX * (2 * t - 1),
    y: y - waveHeight * Math.sin(phase),
    angle: Math.atan2(-TAU * waveHeight * Math.cos(phase), 2 * flightX),
    opacity: smooth(0, 0.1, t) * (1 - smooth(0.9, 1, t)),
  };
}

/**
 * Snapshot zero-based pairs in [top, bottom], [left, right] order. Index 0
 * starts at twelve o'clock, counting clockwise. Sample finite scroll progress
 * (held outside 0..1); coordinates are SVG units and tangent angles are radians.
 */
export function createCorrespondence(count, pairs) {
  if (!Number.isInteger(count)) throw new TypeError('count must be an integer');
  if (count < 4 || count > 0xffffffff) throw new RangeError('count must be a valid array length >= 4');
  const [top, bottom] = readPair(pairs);
  const indices = [...readPair(top), ...readPair(bottom)];
  if (!indices.every(Number.isInteger)) throw new TypeError('indices must be integers');
  if (indices.some(i => i < 0 || i >= count)) throw new RangeError('index outside [0, count)');
  if (new Set(indices).size !== 4) throw new RangeError('indices must be distinct');

  const roles = indices.map((index, i) => ({
    from: onCircle(index, count, radius),
    to: { x: i % 2 ? endX : -endX, y: rowY[Math.floor(i / 2)] },
  }));
  const turn = openingTurn(roles);

  return progress => {
    if (!Number.isFinite(progress)) throw new TypeError('progress must be a finite number');
    const retreat = smooth(0.10, 0.22, progress);
    const swivel = turn * smooth(0.16, 0.30, progress);
    const move = smooth(0.22, 0.48, progress);
    const dots = Array.from({ length: count }, (_, index) => {
      const role = roles[indices.indexOf(index)];
      if (!role) {
        return { ...onCircle(index, count, radius + 40 * retreat), opacity: 1 - retreat };
      }
      // Overlap the turn and the move without changing the planned spacing:
      // both ends rotate in the same frame, which straightens before landing.
      const from = rotate(role.from, swivel);
      const to = rotate(role.to, swivel - turn);
      return {
        x: (1 - move) * from.x + move * to.x,
        y: (1 - move) * from.y + move * to.y,
        opacity: 1,
      };
    });
    const letters = [letter(rowY[0], 0.50, 0.78, progress), letter(rowY[1], 0.62, 0.90, progress)];
    return { dots, letters };
  };
}
