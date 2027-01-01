// A self-contained Canvas2D plate study. Coordinates inside the die are a
// deliberately stable 1000 by 650 drawing, so the camera can seek freely
// without accumulating transforms or regenerating any stochastic detail.

const DIE_W = 1000;
const DIE_H = 650;
const TAU = Math.PI * 2;
const MEMORY_BOUNDARY_PHASE = 5 / 9;
const BOUNDARY_TIME = 0.35;
const REST_TIME = 0.48;
const PULLBACK_END = 0.78;

const COLORS = Object.freeze({
  night: '#061512',
  pine: '#09211c',
  pineMid: '#103029',
  pineLight: '#21453a',
  ink: '#07120f',
  stage: '#07110f',
  copperDeep: '#442d25',
  copper: '#9b5c42',
  copperBright: '#d08a60',
  copperPale: '#edb07c',
  patina: '#6f9c83',
  patinaBright: '#b9d1af',
  quiet: '#040f0d',
});

let detailCache;

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function finiteProgress(value) {
  return Number.isFinite(value) ? clamp(value, 0, 1) : 0;
}

function smoothstep(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function easeOutCubic(value) {
  const t = clamp(value, 0, 1);
  return 1 - (1 - t) ** 3;
}

function easeInOut(value) {
  const t = clamp(value, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
}

function mix(a, b, amount) {
  return a + (b - a) * amount;
}

function pointMix(a, b, amount) {
  return [mix(a[0], b[0], amount), mix(a[1], b[1], amount)];
}

function pointOnPolyline(points, amount) {
  if (points.length === 0) return [0, 0];
  if (points.length === 1) return [points[0][0], points[0][1]];
  const t = clamp(amount, 0, 1) * (points.length - 1);
  const index = Math.min(points.length - 2, Math.floor(t));
  return pointMix(points[index], points[index + 1], t - index);
}

function routePhase(progress) {
  if (progress <= BOUNDARY_TIME) {
    return MEMORY_BOUNDARY_PHASE * easeOutCubic(progress / BOUNDARY_TIME);
  }
  if (progress <= REST_TIME) {
    return MEMORY_BOUNDARY_PHASE + 0.012 * smoothstep(
      (progress - BOUNDARY_TIME) / (REST_TIME - BOUNDARY_TIME),
    );
  }
  return (MEMORY_BOUNDARY_PHASE + 0.012) +
    (1 - MEMORY_BOUNDARY_PHASE - 0.012) *
      easeInOut((progress - REST_TIME) / (PULLBACK_END - REST_TIME));
}

function makeEmberRoute() {
  // The first six vertices are the source-to-memory physical bus. The
  // remaining vertices continue into the array after the memory boundary.
  return [
    [112, 325],
    [150, 325],
    [190, 325],
    [225, 325],
    [255, 325],
    [285, 325],
    [330, 325],
    [380, 325],
    [440, 325],
    [510, 325],
  ];
}

function makeDetailPlan() {
  const banks = [];
  const traces = [];
  const highlights = [];
  const microRoutes = [];
  const microEtches = [];
  const bankX = 292;
  const bankY = 92;
  const bankW = 142;
  const bankH = 92;
  const gapX = 16;
  const gapY = 16;

  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      const x = bankX + column * (bankW + gapX);
      const y = bankY + row * (bankH + gapY);
      const index = row * 4 + column;
      banks.push({
        x,
        y,
        w: bankW,
        h: bankH,
        row,
        column,
        index,
        // Crop patterns are fixed masks, not random decoration: each bank
        // has a different lithography grammar while the array stays coherent.
        pattern: (row * 3 + column * 2) % 6,
        tone: (index * 5 + row) % 4,
        light: [x + 72 + (column % 2 ? 5 : -3) + ((row + column) % 3) * 2,
          y + 47 + (row % 2 ? -4 : 3) + (column % 3) - 1],
      });

      // Short, nonuniform photolithography cuts make every bank related but
      // not mechanically identical. All values are fixed, never random.
      for (let cut = 0; cut < 4; cut += 1) {
        const inset = 14 + cut * 8 + ((index + cut) % 3) * 2;
        traces.push({
          x1: x + inset,
          y1: y + 19 + cut * 14,
          x2: x + bankW - inset - ((index + cut) % 2) * 5,
          y2: y + 19 + cut * 14,
          index,
          cut,
        });
      }

      highlights.push({
        x: x + 12 + ((index * 17) % 91),
        y: y + 12 + ((index * 29) % 58),
        length: 7 + (index % 4) * 2,
        lean: index % 3 === 0 ? 3 : -2,
        index,
      });
    }
  }

  // Macro camera positions need a second, finer register of metal. These
  // routes sit around the source and memory boundary and remain legible when
  // the camera is still several times larger than the printed plate.
  for (let lane = 0; lane < 16; lane += 1) {
    const y = 264 + lane * 7.25;
    const jog = (lane % 4) * 5;
    microRoutes.push({
      points: [
        [54 + (lane % 3) * 5, y],
        [92 + (lane % 5) * 4, y],
        [112 + jog, y + (lane % 2 ? 4 : -4)],
        [188 + (lane % 4) * 7, y + (lane % 3 ? 0 : 5)],
        [226 + jog, y + (lane % 2 ? -3 : 3)],
        [300 + (lane % 5) * 8, y + (lane % 3 ? 2 : -2)],
      ],
      index: lane,
    });
  }
  for (let mark = 0; mark < 72; mark += 1) {
    const x = 48 + ((mark * 43) % 390);
    const y = 214 + ((mark * 31) % 245);
    microEtches.push({
      x,
      y,
      length: 3 + (mark % 5) * 1.7,
      rise: mark % 2 ? -1.5 : 1.5,
      index: mark,
    });
  }

  const rowBuses = [];
  for (let row = 0; row < 4; row += 1) {
    const y = bankY + row * (bankH + gapY) + bankH / 2;
    rowBuses.push({ y, notch: 5 + row * 2 });
  }

  const columnBuses = [];
  for (let column = 0; column < 4; column += 1) {
    const x = bankX + column * (bankW + gapX) + bankW / 2;
    columnBuses.push({ x, jog: 4 + column * 3 });
  }

  return Object.freeze({
    banks: Object.freeze(banks),
    traces: Object.freeze(traces),
    highlights: Object.freeze(highlights),
    microRoutes: Object.freeze(microRoutes),
    microEtches: Object.freeze(microEtches),
    rowBuses: Object.freeze(rowBuses),
    columnBuses: Object.freeze(columnBuses),
    emberRoute: Object.freeze(makeEmberRoute()),
  });
}

// Geometry is cached, rather than a canvas or an image, so it remains valid
// for every host canvas and every seek position. It is also cheap to inspect
// in a Node test without requiring a browser.
function getDetailPlan() {
  if (!detailCache) detailCache = makeDetailPlan();
  return detailCache;
}

function layoutFor(width, height) {
  const portrait = height > width * 1.08;
  let dieWidth;
  let centerX;
  let centerY;

  if (portrait) {
    dieWidth = Math.min(width * 0.86, height * 0.75);
    centerX = width * 0.50;
    centerY = height * 0.66;
  } else {
    dieWidth = Math.min(width * 0.52, height * 0.90);
    centerX = width * 0.70;
    centerY = height * 0.50;
  }

  return {
    portrait,
    dieWidth,
    dieHeight: dieWidth * DIE_H / DIE_W,
    centerX,
    centerY,
  };
}

/**
 * Pure scene geometry used by paintDie and by the deterministic Node test.
 * The returned coordinates are in canonical die units.
 */
export function dieGeometry(width, height, value = 0) {
  const valid = Number.isFinite(width) && width > 0 &&
    Number.isFinite(height) && height > 0;
  if (!valid) {
    return {
      progress: 0,
      portrait: false,
      center: [0, 0],
      die: [0, 0],
      zoom: 1,
      reveal: 0,
      emberPhase: 0,
      ember: [112, 325],
      target: [112, 325],
      boundary: [285, 325],
      banks: [],
      lights: [],
      source: { x: 72, y: 248, w: 150, h: 155 },
    };
  }

  const progress = finiteProgress(value);
  const layout = layoutFor(width, height);
  const plan = getDetailPlan();
  const emberPhase = routePhase(progress);
  const ember = pointOnPolyline(plan.emberRoute, emberPhase);
  const reveal = smoothstep(progress / PULLBACK_END);
  const settle = smoothstep((progress - BOUNDARY_TIME) / (PULLBACK_END - BOUNDARY_TIME));
  const target = pointMix(ember, [DIE_W / 2, DIE_H / 2], settle);
  const zoom = 1 + 3.4 * (1 - reveal);

  return {
    progress,
    portrait: layout.portrait,
    center: [layout.centerX, layout.centerY],
    die: [layout.dieWidth, layout.dieHeight],
    zoom,
    reveal,
    emberPhase,
    ember,
    target,
    boundary: [285, 325],
    banks: plan.banks,
    lights: plan.banks.map((bank) => bank.light),
    source: { x: 72, y: 248, w: 150, h: 155 },
  };
}

function makeGradient(ctx, kind, values, stops, fallback) {
  const creator = kind === 'radial' ? ctx.createRadialGradient : ctx.createLinearGradient;
  if (typeof creator !== 'function') return fallback;
  const gradient = kind === 'radial'
    ? creator.call(ctx, values[0], values[1], values[2], values[3], values[4], values[5])
    : creator.call(ctx, values[0], values[1], values[2], values[3]);
  if (!gradient || typeof gradient.addColorStop !== 'function') return fallback;
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  return gradient;
}

function roundedPath(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fillRound(ctx, x, y, width, height, radius, fill) {
  roundedPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRound(ctx, x, y, width, height, radius, stroke, lineWidth = 1) {
  roundedPath(ctx, x, y, width, height, radius);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function polyline(ctx, points, close = false) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  if (close) ctx.closePath();
}

function drawGround(ctx) {
  // The host may already own an opaque stage behind this canvas. Drawing the
  // perimeter destination-over leaves that background untouched, while a
  // local radial falloff prevents a canvas-sized rectangle on tall phones.
  const ground = makeGradient(ctx, 'radial', [500, 325, 110, 500, 325, 720], [
    [0, COLORS.stage],
    [0.42, 'rgba(7, 17, 15, 0.82)'],
    [0.70, 'rgba(7, 17, 15, 0.46)'],
    [0.90, 'rgba(7, 17, 15, 0.14)'],
    [1, 'rgba(7, 17, 15, 0)'],
  ], null);
  if (!ground) return;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.arc(500, 325, 720, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawPlate(ctx, progress, reveal, plan) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.46)';
  ctx.shadowBlur = 17;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 7;
  fillRound(ctx, 16, 16, 968, 618, 15, COLORS.ink);
  ctx.restore();

  const plate = makeGradient(ctx, 'linear', [0, 0, 1000, 650], [
    [0, '#0c2922'],
    [0.34, '#12372e'],
    [0.72, '#0c2721'],
    [1, '#071914'],
  ], COLORS.pine);
  fillRound(ctx, 18, 18, 964, 614, 15, plate);
  strokeRound(ctx, 18, 18, 964, 614, 15, COLORS.copperDeep, 3.2);
  strokeRound(ctx, 28, 28, 944, 594, 10, 'rgba(208, 138, 96, 0.42)', 1.2);
  strokeRound(ctx, 39, 39, 922, 572, 8, 'rgba(185, 209, 175, 0.18)', 0.8);

  // Etched strata in the silicon, clipped to the plate so they never turn
  // into a rectangular UI background at the camera edge.
  ctx.save();
  roundedPath(ctx, 40, 40, 920, 570, 12);
  ctx.clip();
  for (let i = 0; i < 9; i += 1) {
    ctx.globalAlpha = 0.035 + (i % 3) * 0.012;
    ctx.fillStyle = i % 2 ? COLORS.copperBright : COLORS.patinaBright;
    ctx.fillRect(55 + i * 91, 44, 2, 565);
  }
  ctx.globalAlpha = 0.11;
  ctx.strokeStyle = COLORS.copper;
  ctx.lineWidth = 1;
  for (let i = 0; i < 7; i += 1) {
    const y = 58 + i * 87;
    ctx.beginPath();
    ctx.moveTo(48, y);
    ctx.lineTo(952, y + (i % 2 ? 8 : -5));
    ctx.stroke();
  }
  ctx.restore();

  // Delicate registration corners and small irregular copper wear keep the
  // object tactile without adding symbols or interface marks.
  ctx.save();
  ctx.globalAlpha = 0.52;
  ctx.strokeStyle = COLORS.copperBright;
  ctx.lineWidth = 1.2;
  const cornerMarks = [
    [52, 66, 25, 0, 0, 22],
    [948, 66, -25, 0, 0, 22],
    [52, 584, 25, 0, 0, -22],
    [948, 584, -25, 0, 0, -22],
  ];
  for (const mark of cornerMarks) {
    ctx.beginPath();
    ctx.moveTo(mark[0], mark[1]);
    ctx.lineTo(mark[0] + mark[2], mark[1] + mark[3]);
    ctx.moveTo(mark[0], mark[1]);
    ctx.lineTo(mark[0] + mark[4], mark[1] + mark[5]);
    ctx.stroke();
  }
  ctx.restore();

  drawRouting(ctx, plan);
  drawMicrostructure(ctx, plan, reveal);
  drawSource(ctx, progress, reveal);
  for (const bank of plan.banks) drawBank(ctx, bank, reveal);
  drawFineRouting(ctx, plan, reveal);
  drawPlateGlints(ctx, progress);
}

function drawMicrostructure(ctx, plan, reveal) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.28 + reveal * 0.12;
  ctx.strokeStyle = COLORS.copperBright;
  ctx.lineWidth = 1.15;
  for (const route of plan.microRoutes) {
    polyline(ctx, route.points);
    ctx.stroke();
  }

  // Broken patina cuts and tiny registration scars stop the macro view from
  // reading as a clean rounded panel. Their spacing is fixed for seek safety.
  ctx.globalAlpha = 0.34 + reveal * 0.14;
  ctx.strokeStyle = COLORS.patinaBright;
  ctx.lineWidth = 0.62;
  for (const mark of plan.microEtches) {
    ctx.beginPath();
    ctx.moveTo(mark.x, mark.y);
    ctx.lineTo(mark.x + mark.length, mark.y + mark.rise);
    ctx.lineTo(mark.x + mark.length + 2, mark.y + mark.rise * 0.4);
    ctx.stroke();
  }

  ctx.globalAlpha = 0.34;
  ctx.strokeStyle = COLORS.copperPale;
  ctx.lineWidth = 0.8;
  for (let via = 0; via < 7; via += 1) {
    const x = 228 + (via % 4) * 19;
    const y = 278 + Math.floor(via / 4) * 92;
    ctx.beginPath();
    ctx.arc(x, y, 4 + (via % 2), 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 1.3, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRouting(ctx, plan) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // A broader oxidized under-route gives the hairline buses a physical depth.
  ctx.globalAlpha = 0.62;
  ctx.strokeStyle = COLORS.copperDeep;
  ctx.lineWidth = 5;
  polyline(ctx, [[208, 325], [260, 325], [260, 70], [936, 70]]);
  ctx.stroke();
  for (const bus of plan.rowBuses) {
    polyline(ctx, [[260, bus.y], [944, bus.y + bus.notch]]);
    ctx.stroke();
  }
  for (const bus of plan.columnBuses) {
    polyline(ctx, [[bus.x, 70], [bus.x + bus.jog, 548]]);
    ctx.stroke();
  }

  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = COLORS.copper;
  ctx.lineWidth = 1.4;
  polyline(ctx, [[208, 325], [260, 325], [260, 70], [936, 70]]);
  ctx.stroke();
  for (const bus of plan.rowBuses) {
    polyline(ctx, [[260, bus.y], [944, bus.y + bus.notch]]);
    ctx.stroke();
  }
  for (const bus of plan.columnBuses) {
    polyline(ctx, [[bus.x, 70], [bus.x + bus.jog, 548]]);
    ctx.stroke();
  }

  // Thin patina returns are deliberately offset from the copper buses.
  ctx.globalAlpha = 0.38;
  ctx.strokeStyle = COLORS.patina;
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 6; i += 1) {
    const y = 82 + i * 91;
    polyline(ctx, [[250, y], [275, y], [286 + i * 7, y + 15], [930, y + 15]]);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSource(ctx, progress, reveal) {
  const alpha = 0.58 + 0.42 * smoothstep((progress - 0.03) / 0.52);
  ctx.save();
  ctx.globalAlpha = alpha;
  const sourceGradient = makeGradient(ctx, 'linear', [72, 248, 222, 403], [
    [0, '#17382f'],
    [0.45, '#0b251e'],
    [1, '#091b17'],
  ], COLORS.pineMid);
  fillRound(ctx, 72, 248, 150, 155, 10, sourceGradient);
  strokeRound(ctx, 72, 248, 150, 155, 10, COLORS.copper, 2.5);
  strokeRound(ctx, 82, 258, 130, 135, 6, 'rgba(185, 209, 175, 0.34)', 1);

  ctx.globalAlpha = 0.72;
  ctx.strokeStyle = COLORS.copperBright;
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i += 1) {
    const x = 93 + i * 22;
    ctx.beginPath();
    ctx.moveTo(x, 271 + (i % 2) * 4);
    ctx.lineTo(x + 9, 271 + (i % 2) * 4);
    ctx.lineTo(x + 14, 286 + (i % 3) * 5);
    ctx.lineTo(x + 28, 286 + (i % 3) * 5);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.38;
  ctx.strokeStyle = COLORS.patinaBright;
  ctx.lineWidth = 0.62;
  for (let i = 0; i < 7; i += 1) {
    const y = 302 + i * 10;
    ctx.beginPath();
    ctx.moveTo(88 + (i % 2) * 5, y);
    ctx.lineTo(106 + (i % 3) * 6, y);
    ctx.lineTo(113 + (i % 4) * 5, y + 5);
    ctx.lineTo(202 - (i % 3) * 4, y + 5);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.32;
  for (let i = 0; i < 9; i += 1) {
    const x = 88 + i * 13;
    ctx.beginPath();
    ctx.moveTo(x, 365 + (i % 3) * 3);
    ctx.lineTo(x + 5, 369 + (i % 2) * 3);
    ctx.lineTo(x + 11, 365 + (i % 4));
    ctx.stroke();
  }

  ctx.globalAlpha = 0.52 + reveal * 0.28;
  for (let i = 0; i < 3; i += 1) {
    const x = 94 + i * 40;
    fillRound(ctx, x, 324 + (i % 2) * 4, 27, 45 - (i % 2) * 7, 3,
      i === 1 ? COLORS.copperDeep : COLORS.pineLight);
    strokeRound(ctx, x, 324 + (i % 2) * 4, 27, 45 - (i % 2) * 7, 3,
      'rgba(208, 138, 96, 0.8)', 1);
  }
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = COLORS.patinaBright;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(91, 383);
  ctx.lineTo(112, 383);
  ctx.lineTo(119, 372);
  ctx.lineTo(145, 372);
  ctx.lineTo(155, 383);
  ctx.lineTo(205, 383);
  ctx.stroke();
  ctx.restore();
}

function drawBankPattern(ctx, bank) {
  const { x, y, w, h, pattern, tone } = bank;
  ctx.save();
  ctx.globalAlpha = 0.48 + tone * 0.035;
  ctx.strokeStyle = tone % 2 ? COLORS.patinaBright : COLORS.copperBright;
  ctx.lineWidth = pattern === 4 ? 0.65 : 0.82;

  if (pattern === 0) {
    for (let i = 0; i < 5; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x + 15 + i * 15, y + 18);
      ctx.lineTo(x + 15 + i * 15, y + 31 + (i % 2) * 5);
      ctx.lineTo(x + 28 + i * 15, y + 43);
      ctx.lineTo(x + 28 + i * 15, y + 73);
      ctx.stroke();
    }
  } else if (pattern === 1) {
    for (let i = 0; i < 4; i += 1) {
      const yy = y + 17 + i * 16;
      ctx.beginPath();
      ctx.moveTo(x + 13, yy);
      ctx.lineTo(x + 33, yy);
      ctx.lineTo(x + 40, yy + 7);
      ctx.lineTo(x + 81, yy + 7);
      ctx.lineTo(x + 91, yy - 2);
      ctx.lineTo(x + 126, yy - 2);
      ctx.stroke();
    }
  } else if (pattern === 2) {
    for (let i = 0; i < 5; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x + 14 + i * 23, y + 18);
      ctx.lineTo(x + 30 + i * 23, y + 35);
      ctx.lineTo(x + 14 + i * 23, y + 52);
      ctx.lineTo(x + 30 + i * 23, y + 73);
      ctx.stroke();
    }
  } else if (pattern === 3) {
    const brackets = [[14, 15, 29, 20], [99, 15, 28, 20], [14, 58, 31, 20], [96, 58, 31, 20]];
    for (const [bx, by, bw, bh] of brackets) {
      ctx.beginPath();
      ctx.moveTo(x + bx, y + by + bh);
      ctx.lineTo(x + bx, y + by);
      ctx.lineTo(x + bx + bw, y + by);
      ctx.moveTo(x + bx + bw, y + by + bh);
      ctx.lineTo(x + bx + bw, y + by + 5);
      ctx.stroke();
    }
  } else if (pattern === 4) {
    for (let row = 0; row < 3; row += 1) {
      for (let column = 0; column < 5; column += 1) {
        const px = x + 17 + column * 24 + (row % 2) * 6;
        const py = y + 17 + row * 24;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + 8, py);
        ctx.lineTo(px + 12, py + 5);
        ctx.lineTo(px + 4, py + 5);
        ctx.closePath();
        ctx.stroke();
      }
    }
  } else {
    for (let i = 0; i < 3; i += 1) {
      strokeRound(ctx, x + 16 + i * 8, y + 16 + i * 7,
        w - 32 - i * 16, h - 32 - i * 14, 2, COLORS.copperBright, 0.72);
    }
    ctx.beginPath();
    ctx.moveTo(x + 19, y + 72);
    ctx.lineTo(x + 42, y + 52);
    ctx.lineTo(x + 120, y + 20);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBank(ctx, bank, reveal) {
  const { x, y, w, h, index, light, pattern, tone } = bank;
  ctx.save();
  const blockFills = ['#12362e', '#0d2d26', '#173b31', '#102d29', '#18372e', '#0b2923'];
  const edge = pattern % 3 === 0 ? COLORS.copper : pattern % 3 === 1 ? COLORS.patina : COLORS.copperBright;
  fillRound(ctx, x, y, w, h, 4, blockFills[tone + pattern % 2]);
  strokeRound(ctx, x, y, w, h, 4, edge, 1.35 + (tone % 2) * 0.35);
  strokeRound(ctx, x + 8, y + 8, w - 16, h - 16, 3,
    pattern % 2 ? 'rgba(185, 209, 175, 0.33)' : 'rgba(208, 138, 96, 0.36)', 0.8);

  // Each bank has a different crop window before its fixed routing grammar.
  const wells = [
    [47, 29, 47, 34], [31, 34, 66, 27], [55, 22, 38, 43],
    [24, 29, 54, 38], [37, 22, 70, 34], [58, 35, 40, 26],
  ];
  const [wx, wy, ww, wh] = wells[pattern];
  ctx.globalAlpha = 0.58;
  fillRound(ctx, x + wx, y + wy, ww, wh, 2, COLORS.ink);
  strokeRound(ctx, x + wx, y + wy, ww, wh, 2, COLORS.copperBright, 0.85);
  drawBankPattern(ctx, bank);

  ctx.globalAlpha = 0.64;
  ctx.strokeStyle = COLORS.copperBright;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(x + 12, y + 75);
  ctx.lineTo(x + 31 + (pattern % 3) * 3, y + 75);
  ctx.lineTo(x + 39, y + 68 - (pattern % 2) * 3);
  ctx.lineTo(x + 104 - (pattern % 4) * 4, y + 68);
  ctx.lineTo(x + 125, y + 78 - (tone % 2) * 3);
  ctx.stroke();
  ctx.restore();

  drawLight(ctx, light[0], light[1], reveal, index);
}

function drawLight(ctx, x, y, reveal, index) {
  const intensity = 0.10 + 0.86 * reveal;
  ctx.save();
  ctx.globalAlpha = intensity;
  const glow = makeGradient(ctx, 'radial', [x, y, 2, x, y, 23 + (index % 3) * 4], [
    [0, 'rgba(245, 194, 132, 0.95)'],
    [0.22, 'rgba(216, 135, 83, 0.62)'],
    [1, 'rgba(184, 105, 65, 0)'],
  ], COLORS.copper);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 24 + (index % 3) * 4, 0, TAU);
  ctx.fill();

  ctx.globalAlpha = 0.72 + reveal * 0.28;
  ctx.fillStyle = COLORS.copperPale;
  ctx.beginPath();
  ctx.arc(x, y, 4.5 + (index % 2) * 0.7, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = COLORS.patinaBright;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, 9 + (index % 2) * 2, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawFineRouting(ctx, plan, reveal) {
  ctx.save();
  ctx.lineCap = 'square';
  ctx.globalAlpha = 0.72;
  ctx.strokeStyle = COLORS.patinaBright;
  ctx.lineWidth = 0.75;
  for (const trace of plan.traces) {
    ctx.beginPath();
    ctx.moveTo(trace.x1, trace.y1);
    ctx.lineTo(trace.x2, trace.y2);
    ctx.stroke();
  }

  // Small branch traces terminate in the bank edge rather than floating as
  // decoration. Their copper and patina alternation reads like a real die.
  ctx.globalAlpha = 0.46 + reveal * 0.36;
  ctx.strokeStyle = COLORS.copperBright;
  ctx.lineWidth = 1;
  for (const bank of plan.banks) {
    const y = bank.y + 24 + (bank.index % 4) * 10;
    const x = bank.x;
    ctx.beginPath();
    ctx.moveTo(x - 18 - (bank.column % 2) * 7, y + 6);
    ctx.lineTo(x - 7, y + 6);
    ctx.lineTo(x, y);
    ctx.moveTo(x + bank.w, y + 12);
    ctx.lineTo(x + bank.w + 13, y + 12);
    ctx.lineTo(x + bank.w + 21, y + 5);
    ctx.stroke();
  }

  ctx.globalAlpha = 0.52 + reveal * 0.3;
  for (const highlight of plan.highlights) {
    ctx.strokeStyle = highlight.index % 2 ? COLORS.copperPale : COLORS.patinaBright;
    ctx.lineWidth = highlight.index % 4 === 0 ? 1.4 : 0.8;
    ctx.beginPath();
    ctx.moveTo(highlight.x, highlight.y);
    ctx.lineTo(highlight.x + highlight.length, highlight.y + highlight.lean);
    ctx.lineTo(highlight.x + highlight.length + 3, highlight.y + highlight.lean - 3);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPlateGlints(ctx, progress) {
  const alpha = 0.22 + 0.25 * smoothstep((progress - 0.55) / 0.45);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = COLORS.copperPale;
  ctx.lineWidth = 1.2;
  const glints = [
    [246, 58, 18, -4],
    [738, 574, 24, 5],
    [906, 210, 13, -3],
    [116, 526, 17, 4],
  ];
  for (const [x, y, length, lean] of glints) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + length, y + lean);
    ctx.lineTo(x + length + 4, y + lean - 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEmber(ctx, geometry, plan) {
  const { ember, emberPhase, reveal } = geometry;
  const trailAlpha = 0.82 * (1 - reveal) + 0.08;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = trailAlpha;
  ctx.strokeStyle = COLORS.copperBright;
  ctx.lineWidth = 3.4;
  const trail = plan.emberRoute.slice(0, Math.floor(emberPhase * (plan.emberRoute.length - 1)) + 1);
  trail.push(ember);
  polyline(ctx, trail);
  ctx.stroke();
  ctx.globalAlpha = Math.min(1, trailAlpha + 0.1);
  ctx.strokeStyle = COLORS.copperPale;
  ctx.lineWidth = 0.9;
  polyline(ctx, trail);
  ctx.stroke();

  const radius = 18 + 4 * (1 - reveal);
  const glow = makeGradient(ctx, 'radial', [ember[0], ember[1], 1, ember[0], ember[1], radius], [
    [0, 'rgba(255, 222, 156, 1)'],
    [0.18, 'rgba(238, 151, 82, 0.9)'],
    [1, 'rgba(190, 89, 53, 0)'],
  ], COLORS.copper);
  ctx.globalAlpha = 0.92 * (1 - reveal) + 0.18;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(ember[0], ember[1], radius, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 0.98;
  ctx.fillStyle = COLORS.copperPale;
  ctx.beginPath();
  ctx.arc(ember[0], ember[1], 3.4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * Paint one seekable frame in CSS-pixel coordinates. The host owns canvas
 * allocation, device-pixel-ratio scaling and any caption typography.
 */
export function paintDie(ctx, width, height, value = 0) {
  const valid = ctx && Number.isFinite(width) && width > 0 &&
    Number.isFinite(height) && height > 0;
  if (!valid) return;

  const geometry = dieGeometry(width, height, value);
  const plan = getDetailPlan();
  ctx.save();
  try {
    // Do not inherit an accidental alpha or leave styles behind for a host
    // that captures several different seek positions on one context.
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // Ground is local to the plate and destination-over, so an opaque
    // caller-owned stage is never repainted outside the artwork.
    ctx.save();
    ctx.translate(geometry.center[0], geometry.center[1]);
    const scale = (geometry.die[0] / DIE_W) * geometry.zoom;
    ctx.scale(scale, scale);
    ctx.translate(-geometry.target[0], -geometry.target[1]);
    drawGround(ctx);
    ctx.restore();

    ctx.save();
    ctx.translate(geometry.center[0], geometry.center[1]);
    ctx.scale(scale, scale);
    ctx.translate(-geometry.target[0], -geometry.target[1]);
    drawPlate(ctx, geometry.progress, geometry.reveal, plan);
    drawEmber(ctx, geometry, plan);
    ctx.restore();
  } finally {
    ctx.restore();
  }
}
