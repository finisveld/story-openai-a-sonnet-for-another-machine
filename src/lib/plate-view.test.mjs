import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPlateView } from './plate-view.mjs';

test('fit contains and centers both downscaled and upscaled artwork', () => {
  assert.deepEqual(createPlateView(1600, 900, 800, 600).fit, {
    x: 0, y: 75, width: 800, height: 450, scale: 1,
  });
  assert.deepEqual(createPlateView(50, 100, 400, 500).fit, {
    x: 75, y: 0, width: 250, height: 500, scale: 1,
  });
});

test('zoom uses an absolute fit multiplier and a viewport focus, even after a pan', () => {
  const { fit, zoom, pan } = createPlateView(1600, 900, 800, 600);
  const twice = zoom(Object.freeze(fit), 2, 200, 240);
  assert.deepEqual(twice, { x: -200, y: -90, width: 1600, height: 900, scale: 2 });

  const moved = pan(Object.freeze(twice), 40, -80);
  assert.deepEqual(moved, { x: -160, y: -170, width: 1600, height: 900, scale: 2 });
  const triple = zoom(Object.freeze(moved), 3, 240, 100);
  assert.deepEqual(triple, { x: -360, y: -305, width: 2400, height: 1350, scale: 3 });
  assert.deepEqual(zoom(triple, 2, 240, 100), moved);
});

test('each axis switches between centered, exact fit and bounded scrolling', () => {
  const { fit, zoom, pan } = createPlateView(1200, 300, 600, 450);
  assert.deepEqual(fit, { x: 0, y: 150, width: 600, height: 150, scale: 1 });
  const short = pan(zoom(fit, 2, 200, 50), -2000, 90);
  assert.deepEqual(short, { x: -600, y: 75, width: 1200, height: 300, scale: 2 });

  const exact = zoom(short, 3, 600, 450);
  assert.deepEqual(exact, { x: -1200, y: 0, width: 1800, height: 450, scale: 3 });
  assert.equal(pan(exact, 0, -123).y, 0);
  const large = zoom(exact, 4, 300, 225);
  assert.deepEqual(pan(large, 1e6, -1e6), {
    x: 0, y: -150, width: 2400, height: 600, scale: 4,
  });
  assert.deepEqual(pan(large, -1e6, 1e6), {
    x: -1800, y: 0, width: 2400, height: 600, scale: 4,
  });
  assert.deepEqual(zoom(large, 2, 0, 0), short);
});

test('zoom preserves the source aspect ratio for landscape and portrait artwork', () => {
  for (const [width, height] of [[1200, 300], [337, 991]]) {
    const { fit, zoom } = createPlateView(width, height, 600, 450);
    const aspect = width / height;
    let rect = fit;
    for (const scale of [1, 1.25, 2, 3, 4.7, 6, 2.3, 1]) {
      rect = zoom(rect, scale, 120, 340);
      assert.equal(rect.scale, scale);
      assert.ok(Math.abs(rect.width / rect.height - aspect) < 1e-12,
        `Aspect ratio changed for ${width}x${height} at ${scale}x`);
    }
  }
});

test('a one-pixel-wide portrait viewport keeps subpixel artwork centered vertically', () => {
  const { fit, zoom, pan } = createPlateView(1024, 256, 1, 1000);
  assert.deepEqual(fit, { x: 0, y: 499.875, width: 1, height: 0.25, scale: 1 });

  const enlarged = zoom(fit, 6, 0.5, 0);
  assert.deepEqual(enlarged, { x: -2.5, y: 499.25, width: 6, height: 1.5, scale: 6 });
  assert.deepEqual(pan(enlarged, -20, 1000), { ...enlarged, x: -5 });
  assert.deepEqual(pan(enlarged, 20, -1000), { ...enlarged, x: 0 });
  assert.deepEqual(zoom(enlarged, 1, 0, 0), fit);
});

test('zoom clamps the target before moving the origin and never exposes an edge', () => {
  const { fit, zoom } = createPlateView(200, 100, 400, 200);
  const max = zoom(fit, 20, 123, 40);
  assert.deepEqual(max, { x: -615, y: -200, width: 2400, height: 1200, scale: 6 });
  assert.deepEqual(zoom(max, 9, 400, 200), max);
  assert.deepEqual(zoom(max, -1, 0, 0), fit);

  const corner = zoom(fit, 6, 400, 200);
  assert.deepEqual(zoom(corner, 2, 0, 0), {
    x: -400, y: -200, width: 800, height: 400, scale: 2,
  });
});

test('extreme aspect ratios keep a nonzero short side centered at maximum zoom', () => {
  // The raw long-to-short ratio overflows, but both displayed lengths are representable.
  const long = 2 ** 1023;
  const wide = createPlateView(long, 0.5, 1024, 768);
  const tall = createPlateView(0.5, long, 1024, 768);
  assert.deepEqual(wide.pan(wide.zoom(wide.fit, 6, 0, 768), -1e9, 1e9), {
    x: -5120, y: 384, width: 6144, height: 3072 / long, scale: 6,
  });
  assert.deepEqual(tall.pan(tall.zoom(tall.fit, 6, 1024, 0), 1e9, -1e9), {
    x: 512, y: -3840, width: 2304 / long, height: 4608, scale: 6,
  });
});

test('fractional round trips preserve the origin and return exactly to fit', () => {
  const { fit, zoom } = createPlateView(1000, 750, 333, 211);
  const start = zoom(fit, 2.3, 166.5, 105.5);
  let rect = start;
  for (let i = 0; i < 50; i++) {
    rect = zoom(zoom(rect, 5.25, 97.25, 140.5), 2.3, 97.25, 140.5);
  }
  assert.ok(Math.abs(rect.x - start.x) < 1e-9);
  assert.ok(Math.abs(rect.y - start.y) < 1e-9);
  assert.equal(rect.width, start.width);
  assert.equal(rect.height, start.height);
  assert.deepEqual(zoom(rect, 1, 0, 0), fit);
});

test('reframing a fitted plate returns the exact new fit in both orientations', () => {
  const portrait = createPlateView(1600, 900, 375, 812);
  const landscape = createPlateView(1600, 900, 812, 375);
  const rotated = landscape.reframe(portrait.fit, 375, 812);
  assert.deepEqual(rotated, landscape.fit);
  assert.deepEqual(portrait.reframe(rotated, 812, 375), portrait.fit);
});

test('rotation preserves a panned reading position and fractional zoom on a round trip', () => {
  const landscape = createPlateView(2048, 1152, 1024, 768);
  const portrait = createPlateView(2048, 1152, 768, 1024);
  const enlarged = landscape.zoom(landscape.fit, 3.5, 512, 384);
  const reading = Object.freeze(landscape.pan(enlarged, 448, -252));

  // The viewport center is over (3/8, 5/8) of the artwork in both orientations.
  const rotated = portrait.reframe(reading, 1024, 768);
  assert.deepEqual(rotated, { x: -624, y: -433, width: 2688, height: 1512, scale: 3.5 });
  assert.deepEqual(landscape.reframe(rotated, 768, 1024), reading);
});

test('reframing corner zooms clamps only the axis that would expose an edge', () => {
  const wide = createPlateView(1000, 1000, 800, 400);
  const tall = createPlateView(1000, 1000, 400, 800);
  const topLeft = wide.zoom(wide.fit, 4, 200, 0);
  const bottomRight = wide.zoom(wide.fit, 4, 600, 400);
  assert.deepEqual(tall.reframe(topLeft, 800, 400), {
    x: -200, y: 0, width: 1600, height: 1600, scale: 4,
  });
  assert.deepEqual(tall.reframe(bottomRight, 800, 400), {
    x: -1000, y: -800, width: 1600, height: 1600, scale: 4,
  });
  const topRight = tall.zoom(tall.fit, 4, 400, 200);
  assert.deepEqual(wide.reframe(topRight, 400, 800), {
    x: -800, y: -200, width: 1600, height: 1600, scale: 4,
  });
});

test('a narrow plate recenters across its width without losing vertical progress', () => {
  const portrait = createPlateView(600, 3600, 360, 720);
  const landscape = createPlateView(600, 3600, 720, 360);
  const rightEdge = portrait.zoom(portrait.fit, 4, 240, 540);
  const rotated = landscape.reframe(rightEdge, 360, 720);
  assert.deepEqual(rotated, { x: 240, y: -810, width: 240, height: 1440, scale: 4 });
  // The center of the short axis, not the former right edge, is now in view.
  assert.deepEqual(portrait.reframe(rotated, 720, 360), {
    x: -60, y: -1620, width: 480, height: 2880, scale: 4,
  });
});

test('an ultra-wide panorama keeps horizontal progress at maximum zoom', () => {
  const landscape = createPlateView(48000, 600, 720, 360);
  const portrait = createPlateView(48000, 600, 360, 720);
  const reading = landscape.zoom(landscape.fit, 6, 468, 180);
  const rotated = portrait.reframe(reading, 720, 360);
  assert.deepEqual(rotated, { x: -1170, y: 346.5, width: 2160, height: 27, scale: 6 });
  assert.deepEqual(landscape.reframe(rotated, 360, 720), reading);
});

test('a subpixel axis retains its midpoint even when its offset rounds to the viewport center', () => {
  const long = 2 ** 1020;
  const screen = createPlateView(long, 1, 1024, 768);
  const strip = createPlateView(long, 1, long, 1);
  const reading = screen.pan(screen.zoom(screen.fit, 4, 512, 384), -512, 0);
  assert.equal(reading.y, 384);
  assert.ok(reading.height > 0);
  const projected = strip.reframe(reading, 1024, 768);
  assert.deepEqual(projected, { x: -2 * long, y: -1.5, width: 4 * long, height: 4, scale: 4 });
  assert.deepEqual(screen.reframe(projected, long, 1), reading);
});

test('pinch tracks a moving midpoint without clamping the intermediate zoom', () => {
  const { fit, pinch } = createPlateView(1600, 900, 800, 600);
  const a = Object.freeze({ x: 270, y: 60 });
  const b = Object.freeze({ x: 330, y: 140 });
  const c = Object.freeze({ x: 260, y: 30 });
  const d = Object.freeze({ x: 460, y: 30 });
  const result = pinch(Object.freeze(fit), a, b, c, d);

  // The 100px diagonal becomes 200px. Zoom alone would clamp y=50 to 0
  // before the -70px translation, losing the detail under the midpoint.
  assert.deepEqual(result, { x: -240, y: -20, width: 1600, height: 900, scale: 2 });
  assert.equal(result.x + (300 - fit.x) * 2, 360);
  assert.equal(result.y + (100 - fit.y) * 2, 30);
  assert.deepEqual(pinch(fit, b, a, c, d), result);
  assert.deepEqual(pinch(fit, a, b, d, c), result);
});

test('pinch constrains the artwork center independently at short and overflowing edges', () => {
  const { fit, pinch } = createPlateView(1200, 300, 600, 450);
  const short = pinch(fit, { x: 50, y: 225 }, { x: 150, y: 225 },
    { x: 300, y: 100 }, { x: 500, y: 100 });
  assert.equal(short.x + short.width / 2, 600);
  assert.equal(short.y + short.height / 2, 225);
  assert.equal(short.x, 0);

  const bottom = pinch(short, { x: 450, y: 300 }, { x: 550, y: 300 },
    { x: 0, y: 100 }, { x: 200, y: 100 });
  assert.deepEqual(bottom, { x: -900, y: -150, width: 2400, height: 600, scale: 4 });
  assert.equal(bottom.y + bottom.height, 450);
  assert.deepEqual(pinch(bottom, { x: 0, y: 100 }, { x: 200, y: 100 },
    { x: 430, y: 350 }, { x: 450, y: 350 }), fit);
});

test('pinch uses the capped zoom for anchoring, then hands off to one-finger pan', () => {
  const { fit, zoom, pinch, pan } = createPlateView(800, 600, 400, 300);
  const start = zoom(fit, 4, 200, 150);
  const a = { x: 130, y: 130 };
  const b = { x: 330, y: 130 };
  const capped = pinch(start, { x: 150, y: 150 }, { x: 250, y: 150 }, a, b);
  assert.deepEqual(capped, { x: -970, y: -770, width: 2400, height: 1800, scale: 6 });

  // Even as the fingers spread farther, the midpoint moves by (-10, 30).
  const remaining = { x: 90, y: 160 };
  const moved = pinch(capped, a, b, remaining, { x: 350, y: 160 });
  assert.deepEqual(moved, { ...capped, x: -980, y: -740 });
  assert.deepEqual(pan(moved, 0, 0), moved);
  const dragged = pan(moved, 102 - remaining.x, 151 - remaining.y);
  assert.deepEqual(dragged, { ...moved, x: -968, y: -749 });
});

test('pinch starts from new viewport coordinates after rotation and reframe', () => {
  const portrait = createPlateView(1600, 800, 400, 800);
  const landscape = createPlateView(1600, 800, 800, 400);
  const reading = portrait.pinch(portrait.fit, { x: 175, y: 400 }, { x: 225, y: 400 },
    { x: 200, y: 400 }, { x: 400, y: 400 });
  const rotated = landscape.reframe(reading, 400, 800);
  assert.deepEqual(rotated, { x: -1000, y: -600, width: 3200, height: 1600, scale: 4 });

  const a = { x: 400, y: 160 };
  const b = { x: 600, y: 160 };
  assert.deepEqual(landscape.pinch(rotated, a, b, a, b), rotated);
  const next = landscape.pinch(rotated, a, b, { x: 325, y: 180 }, { x: 475, y: 180 });
  assert.deepEqual(next, { x: -725, y: -390, width: 2400, height: 1200, scale: 3 });
});

test('pinch ignores coincident, missing, nonnumeric and nonfinite touches at either end', () => {
  const { fit, zoom, pinch } = createPlateView(800, 600, 400, 300);
  const rect = Object.freeze(zoom(fit, 2.5, 170, 120));
  const a = { x: 50, y: 100 };
  const b = { x: 170, y: 130 };
  for (const bad of [{ ...a }, null, undefined, {}, { x: '5', y: 0 },
    { x: NaN, y: 1 }, { x: 5, y: Infinity }]) {
    assert.deepEqual(pinch(rect, a, bad, a, b), rect);
    assert.deepEqual(pinch(rect, a, b, bad, a), rect);
  }
});
