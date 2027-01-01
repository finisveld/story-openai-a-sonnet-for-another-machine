import assert from 'node:assert/strict';
import test from 'node:test';
import { paintReeds, paintWake } from './reed-light.mjs';

// Record geometry and paint, not gradient object identity. Start with caller
// state that would be conspicuous if it leaked into or out of the overlay.
function sheet(painter = paintReeds) {
  const initial = {
    globalAlpha: 0.8, globalCompositeOperation: 'multiply', fillStyle: 'red',
    shadowColor: 'blue', filter: 'blur(4px)', clipBox: null,
  };
  const stack = [];
  let path, marks, height;
  const state = () => Object.fromEntries(Object.keys(initial).map(key => [key, ctx[key]]));
  const ctx = {
    ...initial,
    save() { stack.push(state()); },
    restore() { assert.ok(stack.length); Object.assign(this, stack.pop()); },
    beginPath() { path = []; },
    rect(...box) { path.push(...box); },
    clip() { this.clipBox = path; },
    moveTo(...p) { path.push(...p); },
    quadraticCurveTo(...p) { path.push(...p); },
    fill() { record(path); },
    fillRect(...box) { record(box); },
    createRadialGradient(...args) {
      const stops = [];
      return { data: { args, stops }, addColorStop(...stop) { stops.push(stop); } };
    },
  };

  function record(points) {
    if (painter === paintReeds) {
      assert.ok(ctx.clipBox[1] >= 0.62 * height);
      assert.ok(ctx.clipBox[1] + ctx.clipBox[3] >= 0.92 * height);
    } else {
      assert.equal(ctx.clipBox, null);
    }
    assert.equal(ctx.filter, 'none');
    assert.equal(ctx.shadowColor, 'transparent');
    assert.equal(ctx.globalCompositeOperation, 'source-over');
    assert.ok(points.length && points.every(Number.isFinite));
    assert.ok(ctx.globalAlpha >= 0 && ctx.globalAlpha <= initial.globalAlpha);
    const paint = ctx.fillStyle.data ?? ctx.fillStyle;
    marks.push({ points, paint, alpha: ctx.globalAlpha });
  }

  function frame(w, h, u, dpr = 1) {
    // Model the host after resizing and reinstalling the DPR transform.
    // We record the CSS commands handed to Canvas, before that transform.
    ctx.canvas = { width: Math.round(w * dpr), height: Math.round(h * dpr) };
    ctx.getTransform = () => ({ a: dpr, b: 0, c: 0, d: dpr, e: 0, f: 0 });
    height = h;
    marks = [];
    try {
      painter(ctx, w, h, u);
    } finally {
      assert.equal(stack.length, 0);
      assert.deepEqual(state(), initial);
    }
    assert.ok(marks.length < 400);
    return marks;
  }
  return { ctx, frame };
}

test('clamped endpoints retain light, with a still glimmer at the end', () => {
  const { frame } = sheet();
  const draw = u => frame(1440, 900, u);
  const first = draw(0);
  const last = draw(1);
  assert.ok(first.length > 0);
  assert.notDeepEqual(first, last);
  assert.deepEqual(draw(-0.4), first);
  assert.deepEqual(draw(NaN), first);
  assert.deepEqual(draw(1.4), last);
  assert.deepEqual(draw(0.98), last);
  assert.ok(last.some(({ points: [x, y], alpha }) =>
    Math.abs(x - 720) < 18 && Math.abs(y - 0.808 * 900) < 4 && alpha > 0.4));
});

test('seeking across a resize exactly recovers the surface', () => {
  const { frame } = sheet();
  for (const t of [0.12, 0.28, 0.44, 0.63, 0.76, 0.91]) {
    const forward = frame(390, 844, t);
    frame(1920, 1080, 1);
    frame(390, 844, 0);
    assert.deepEqual(frame(390, 844, t), forward);
  }
});

for (const [w, h] of [[1440, 900], [390, 844]]) {
  test(`single light, separate arrival and ring, joined tails at ${w}x${h}`, () => {
    const { frame } = sheet();
    const one = frame(w, h, 0.1);
    const two = frame(w, h, 0.35);
    const joined = frame(w, h, 0.7);
    const lamps = marks => marks.filter(m => m.paint.stops).map(m => m.paint.args[0]);
    assert.equal(lamps(one).length, 1);
    assert.ok(one.every(m => m.points[0] < w / 2));
    assert.equal(lamps(two).length, 2);
    const [left, right] = lamps(two);
    assert.ok(left < w / 2 && right > w / 2);
    assert.ok(two.some(({ points: [x, y] }) => y < 0.72 * h && x > right + 0.2 * (right - left)));

    function spread(marks) {
      const tail = marks.filter(m => m.points[1] > 0.84 * h);
      assert.ok(tail.length > 10);
      // Measure stroke midpoints so a wider nib doesn't count as drift.
      const distances = tail.map(({ points: p }) => Math.abs((p[0] + p[4]) / 2 - w / 2));
      return distances.reduce((sum, d) => sum + d, 0) / tail.length;
    }
    assert.ok(spread(joined) < 0.4 * spread(two));
  });
}

test('the narrow-screen lift is local to the lamp', () => {
  const { frame } = sheet();
  const radius = w => frame(w, 600, 0.1).find(m => m.paint.stops).paint.args[5];
  // These two layouts have the same unmodified water pen.
  assert.ok(radius(390) > radius(1024));
});

test('wake fades from clear, clamps and seeks across a portrait resize', () => {
  const { frame } = sheet(paintWake);
  const draw = t => frame(1280, 720, t);
  for (const t of [-1, 0, NaN]) assert.deepEqual(draw(t), []);
  const half = draw(0.5);
  const full = draw(1);
  assert.ok(full.length > 0);
  assert.equal(half.length, full.length);
  full.forEach(({ alpha }, i) => assert.ok(Math.abs(half[i].alpha - alpha / 2) < 1e-12));
  assert.deepEqual(draw(2), full);
  frame(390, 844, 0.82);
  assert.deepEqual(draw(0.5), half);
});

test('both layers redraw the same CSS geometry after a 2x resize', () => {
  for (const painter of [paintReeds, paintWake]) {
    const { frame } = sheet(painter);
    const css = frame(720, 480, 1);
    frame(1280, 720, 1, 2);
    // 720 CSS pixels select full size, but 1440 backing pixels would not.
    assert.deepEqual(frame(720, 480, 1, 2), css);
  }
});

for (const [w, h, scale] of [
  [1280, 720, 0.76], [390, 844, 1], [48, 640, 1],
  [720, 480, 1], [720.5, 480, 0.76], // width, including a fractional CSS resize
  [800, 1000, 1], [801, 1000, 0.76], [820, 1180, 1], // 4:5 boundary and tall tablet
]) {
  test(`wake stays local with two inverted stems and one shared lamp at ${w}x${h}`, () => {
    const { frame } = sheet(paintWake);
    const marks = frame(w, h, 1);
    const em = scale * Math.min(0.53 * w, 0.49 * h);
    const lamps = marks.filter(m => m.paint.stops);
    assert.equal(lamps.length, 1);
    const [cx, cy] = lamps[0].paint.args;
    assert.deepEqual([cx, cy], [w / 2, 0.808 * h]);
    // The central glimmer's tilted stroke must straddle the lamp at both
    // the join and the hold. Compare its two endpoints, not the nib controls.
    const reeds = sheet();
    for (const u of [0.7, 1]) {
      assert.ok(reeds.frame(w, h, u).some(({ points: p, paint, alpha }) =>
        !paint.stops && alpha > 0.4 && p[0] < cx && p[4] > cx &&
        Math.abs((p[0] + p[4]) / 2 - cx) < 1e-9 && Math.abs((p[1] + p[5]) / 2 - cy) < 1e-9));
    }
    for (const { points, paint } of marks) {
      const [x, y, dx, dy] = points;
      const coords = paint.stops ? [x, y, x + dx, y + dy] : points;
      for (let i = 0; i < coords.length; i += 2) {
        assert.ok(Math.abs(coords[i] - w / 2) < 0.5 * em);
        assert.ok(coords[i + 1] > 0.67 * h && coords[i + 1] < 0.9 * h);
      }
    }

    // In reflection each diagonal runs to the right as it approaches the bar.
    function stem(side, low, high) {
      const xs = [];
      for (const { points: p, paint } of marks) {
        if (paint.stops || p[1] < low * h || p[1] > high * h) continue;
        const x = ((p[0] + p[4]) / 2 - w / 2) / em;
        if (x * side > 0) xs.push(x);
      }
      assert.ok(xs.length);
      return xs.reduce((a, b) => a + b, 0) / xs.length;
    }
    const tips = [-1, 1].map(side => stem(side, 0.71, 0.73));
    assert.ok(Math.abs(tips[1] - tips[0] - 0.425) < 0.06);
    assert.ok(stem(-1, 0.815, 0.83) > tips[0] + 0.05);
    assert.ok(stem(1, 0.815, 0.83) > tips[1] + 0.05);
  });
}

test('empty layouts are inert and drawing failures unwind both painters', () => {
  for (const painter of [paintReeds, paintWake]) {
    const { ctx, frame } = sheet(painter);
    for (const size of [0, -1, NaN, Infinity]) {
      assert.deepEqual(frame(size, 600, 0.5), []);
      assert.deepEqual(frame(900, size, 0.5), []);
    }
    ctx.fill = () => { throw new Error('interrupted'); };
    assert.throws(() => frame(900, 600, 0.5), /interrupted/);
  }
});
