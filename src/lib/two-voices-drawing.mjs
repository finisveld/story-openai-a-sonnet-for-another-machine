// Silent ink traces from two correspondents meet in a reflection.

const SEGMENTS = 192;
const MOON_RADIUS = 105;
const VOICE_END = 0.76;
const REPLY_DELAY = 0.04;
const REST_START = VOICE_END + REPLY_DELAY;

function ease(start, end, time) {
  const t = Math.max(0, Math.min(1, (time - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

function makeStroke(index, count, side) {
  const layer = count === 1 ? 0 : (2 * index) / (count - 1) - 1;
  const phase = 2 * layer + side;
  const seed = 2.4 * index + side;

  // Keep the grain attached to the ink, not the clock. Whole harmonics
  // give both ends the same displacement and tangent when the arc closes.
  const grain = Array.from({ length: SEGMENTS + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / SEGMENTS;
    return 0.85 * Math.sin(2 * a + phase)
      + 0.4 * Math.sin(5 * a - 2 * phase)
      + 0.14 * Math.sin(11 * a + seed);
  });

  return { layer, grain, reach: 15 * Math.sin(seed), drift: 10 * Math.cos(seed) };
}

function makeVoice(count, side) {
  const strokes = Array.from({ length: count }, (_, i) => makeStroke(i, count, side));

  return (time) => {
    const travel = ease(0, 0.68, time);
    const center = {
      x: 400 - side * (190 - 120 * travel),
      y: 190 + side * 70 * (1 - travel),
    };
    const open = 1 - ease(0.04, VOICE_END, time);
    const turn = (Math.PI / 2) * ease(0.16, VOICE_END, time);

    // A shallow arc starts with about 140 units of ink on either side.
    // Increase its sweep while bringing the radius down to the moon's.
    const halfSweep = Math.PI - (Math.PI - 0.14) * open;
    const radius = MOON_RADIUS + (125 * open * open) / halfSweep;
    const spread = 9 + 19 * open * open;

    // Pivot halfway between the chord and the crown, not about the
    // distant center of the shallow circle. The pivot becomes the moon center.
    const offset = radius * (1 + Math.cos(halfSweep)) / 2;
    const ox = center.x + side * offset * Math.sin(turn);
    const oy = center.y - side * offset * Math.cos(turn);

    const traces = strokes.map(({ layer, grain, reach, drift }) => {
      const sweep = halfSweep + (reach * open) / radius;
      const rotation = turn + (drift * open) / radius;
      const base = radius + layer * spread;
      let path = '';
      for (let i = 0; i <= SEGMENTS; i++) {
        const angle = (2 * i / SEGMENTS - 1) * sweep - rotation;
        const r = side * (base + grain[i]);
        const x = ox + r * Math.sin(angle);
        const y = oy + r * Math.cos(angle);
        path += `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
      }
      return path;
    });
    return { center, traces };
  };
}

/**
 * Sample a silent duet in an 800 x 380 viewBox. The left voice gets the
 * first ceil(count / 2) paths. Both voices rest from progress 0.8 onward.
 */
export function createDuet(count) {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer');
  }
  const lead = makeVoice(Math.ceil(count / 2), 1);
  const reply = makeVoice(Math.floor(count / 2), -1);

  function sample(progress) {
    const left = lead(progress);
    const right = reply(progress - REPLY_DELAY);
    return { traces: left.traces.concat(right.traces), left: left.center, right: right.center };
  }

  let resting;
  return (progress = 0) => {
    if (!Number.isFinite(progress)) throw new RangeError('progress must be finite');
    if (progress < REST_START) return sample(progress);

    // Keep one private frame per duet. Only the immutable path strings are shared.
    resting ??= sample(REST_START);
    return {
      traces: resting.traces.slice(),
      left: { ...resting.left },
      right: { ...resting.right },
    };
  };
}
