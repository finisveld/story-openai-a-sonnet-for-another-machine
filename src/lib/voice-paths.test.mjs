import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoicePaths, voiceGuides, voicePath } from './voice-paths.mjs';

const layouts = [
  { paired: false, cells: [[0, 2, 4, 6], [1, 3, 5, 7]] },
  { paired: true, cells: [[0, 1, 2, 3], [1, 2, 3, 4]] },
];

// Independent reference from the original static score.
function original(row, strand) {
  return Array.from({ length: 325 }, (_, x) => {
    const arc = Math.sin(Math.PI * x / 324);
    const y = 95 + (row ? 1 : -1) * (Math.sin(x * .049 + strand * .105 + row)
      * arc * (66 - strand * .9) + 16 * (1 - arc) + strand * 1.45);
    return (x ? 'L' : 'M') + (x * 3 + 4) + ' ' + y.toFixed(2);
  }).join(' ');
}

function pieces(d) {
  assert.equal(d[0], 'M');
  return d.slice(1).split(' M').map(part => part.split(' L').map(pair => {
    const [x, y] = pair.split(' ').map(Number);
    return { x, y };
  }));
}

function near(actual, expected, tolerance = 0.011) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`);
}

test('default and final paths match the static score byte for byte in row-major order', () => {
  const frame = createVoicePaths();
  assert.equal(frame(1).length, 24);
  for (const [i, d] of frame(1).entries()) {
    const row = Math.floor(i / 12);
    const strand = i % 12;
    assert.equal(d, original(row, strand));
    assert.equal(voicePath(row, strand), d);
  }
});

test('both layouts use eight full-width cells and twelve adjacent flat strands per rail', () => {
  for (const { paired, cells } of layouts) {
    const start = createVoicePaths(paired)(0);
    assert.equal(start.length, 24);
    for (const [i, d] of start.entries()) {
      const row = Math.floor(i / 12);
      const strand = i % 12;
      const blocks = pieces(d);
      assert.equal(blocks.length, 4);
      assert.equal(d, voicePath(row, strand, 0, paired));
      for (const [b, points] of blocks.entries()) {
        assert.equal(points.length, 2);
        const [left, right] = points;
        const cell = cells[row][b];
        assert.equal(left.x, cell * 122.5 + 4);
        assert.equal(right.x, (cell + 1) * 122.5 - 4);
        assert.equal(left.y, right.y);
        near(left.y, 95 + (row ? 1 : -1) * (16 + 1.45 * strand));
      }
    }
  }
});

test('progress clamps to frozen, full-precision endpoints shared across samplers', () => {
  const end = createVoicePaths()(1);
  assert.ok(Object.isFrozen(end));
  for (const { paired } of layouts) {
    const start = createVoicePaths(paired)(0);
    assert.ok(Object.isFrozen(start));
    for (const stride of [1, 2, 3]) {
      const frame = createVoicePaths(paired, stride);
      assert.strictEqual(frame(), end);
      for (const p of [-Infinity, -0.01, 0, NaN]) assert.strictEqual(frame(p), start);
      for (const p of [1, 1.1, Infinity]) assert.strictEqual(frame(p), end);
    }
  }
});

test('invalid row, strand or stride cannot alias another path or stall sampling', () => {
  for (const [row, strand] of [[-1, 0], [2, 0], [0, 12], [1, -1], [0, 0.5]]) {
    assert.throws(() => voicePath(row, strand), RangeError);
  }
  for (const stride of [0, -1, 1.5, 82, NaN, Infinity]) {
    assert.throws(() => createVoicePaths(false, stride), RangeError);
  }
});

test('seeking backwards reproduces each complete frame, including both transitions', () => {
  const times = [0, .1, .24, .499, .5, .72, .97, .985, 1];
  for (const { paired } of layouts) {
    for (const stride of [1, 3]) {
      const frame = createVoicePaths(paired, stride);
      const forward = times.map(p => [...frame(p)]);
      for (let i = times.length - 1; i >= 0; i--) {
        assert.deepEqual(frame(times[i]), forward[i]);
      }
    }
  }
});

test('all moving paths run left to right inside the viewBox without missing tails', () => {
  for (const { paired } of layouts) {
    for (const stride of [1, 3]) {
      const frame = createVoicePaths(paired, stride);
      for (const p of [0, .1, .16, .38, .49999, .5, .7, .98, 1]) {
        const paths = frame(p);
        assert.equal(paths.length, 24);
        for (const d of paths) {
          const parts = pieces(d);
          assert.equal(parts.length, p < .5 ? 4 : 1);
          let lastX = -1;
          for (const part of parts) {
            assert.ok(part.length >= 2);
            for (const [i, { x, y }] of part.entries()) {
              assert.ok(x >= 4 && x <= 976 && y >= 0 && y <= 190);
              assert.ok(i ? x > lastX : x >= lastX);
              lastX = x;
            }
          }
          if (p >= .5) {
            assert.equal(parts[0][0].x, 4);
            assert.equal(lastX, 976);
          }
        }
      }
    }
  }
});

test('all four pieces extend while flat, then bend as the gaps close', () => {
  const width = part => part.at(-1).x - part[0].x;
  const gap = (parts, b) => parts[b][0].x - parts[b - 1].at(-1).x;
  for (const { paired } of layouts) {
    const frame = createVoicePaths(paired, 3);
    const [start, pull, bend] = [0, .12, .35].map(p => frame(p).map(pieces));
    for (let i = 0; i < 24; i++) {
      for (let b = 0; b < 4; b++) {
        const a = start[i][b], m = pull[i][b], z = bend[i][b];
        assert.ok(width(a) < width(m) && width(m) < width(z));
        assert.ok(m.every(pt => pt.y === a[0].y));
        assert.ok(z.some(pt => pt.y !== z[0].y));
        if (b === 0) continue;
        assert.ok(gap(start[i], b) > gap(pull[i], b));
        assert.ok(gap(pull[i], b) > gap(bend[i], b) && gap(bend[i], b) > 0);
        assert.equal(bend[i][b - 1].at(-1).y, z[0].y);
      }
    }
  }
});

test('merging removes only the three duplicate tips, even for a non-dividing stride', () => {
  for (const { paired } of layouts) {
    for (const stride of [1, 2, 3]) {
      const frame = createVoicePaths(paired, stride);
      const before = frame(.5 - 1e-7);
      const after = frame(.5);
      for (const [i, path] of before.entries()) {
        const parts = pieces(path);
        assert.equal(parts.length, 4);
        for (let b = 1; b < 4; b++) {
          assert.equal(parts[b][0].x, 4 + 243 * b);
          assert.deepEqual(parts[b - 1].at(-1), parts[b][0]);
        }
        const deduped = parts.flatMap((part, b) => b ? part.slice(1) : part);
        const joined = pieces(after[i]);
        assert.equal(joined.length, 1);
        assert.equal(joined[0].length, deduped.length);
        for (const [j, point] of joined[0].entries()) {
          assert.equal(point.x, deduped[j].x);
          near(point.y, deduped[j].y);
        }
      }
    }
  }
});

test('stride 3 retains every third full sample and about one third of the SVG text', () => {
  for (const { paired } of layouts) {
    const desktop = createVoicePaths(paired);
    const mobile = createVoicePaths(paired, 3);
    for (const p of [.3, .49, .5, .75, .97]) {
      const full = desktop(p);
      const thin = mobile(p);
      const ratio = thin.join('').length / full.join('').length;
      assert.ok(ratio > .31 && ratio < .36, `p=${p}, ratio=${ratio}`);
      for (const [i, d] of full.entries()) {
        assert.equal(d, voicePath(Math.floor(i / 12), i % 12, p, paired));
        const parts = pieces(d);
        assert.equal(parts[0].length, p < .5 ? 82 : 325);
        assert.deepEqual(pieces(thin[i]), parts.map(part => part.filter((_, j) => j % 3 === 0)));
      }
    }
  }
});

test('restored points start on the sparse chords and reach the full static curve continuously', () => {
  const frame = createVoicePaths(false, 3);
  const [coarse, inserted, last, end] = [.97, .97 + 1e-7, 1 - 1e-7, 1]
    .map(p => frame(p).map(d => pieces(d)[0]));
  for (let i = 0; i < 24; i++) {
    assert.equal(coarse[i].length, 109);
    assert.equal(inserted[i].length, 325);
    assert.equal(last[i].length, 325);
    for (let j = 0; j < 325; j++) {
      const k = Math.floor(j / 3);
      const a = coarse[i][k], b = coarse[i][Math.min(k + 1, 108)];
      assert.equal(inserted[i][j].x, 4 + j * 3);
      near(inserted[i][j].y, a.y + (b.y - a.y) * (j % 3) / 3);
      near(last[i][j].y, end[i][j].y);
    }
  }
});

// Use the actual final d strings, not the oscillator or its unrounded samples.
const score = createVoicePaths(true, 3)(1).map(d => pieces(d)[0]);

function svgCenter(row, x) {
  const right = score[0].findIndex((point, i) => i > 0 && point.x >= x);
  assert.ok(right > 0 && x >= score[0][0].x);
  const heights = score.slice(row * 12, row * 12 + 12).map(path => {
    const a = path[right - 1], b = path[right];
    return a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
  });
  return (Math.min(...heights) + Math.max(...heights)) / 2;
}

test('guides match the rendered vertical bounds at every vertex and segment midpoint', () => {
  let switchedInside = false;
  for (let x = 4; x <= 976; x += 1.5) {
    const guides = voiceGuides((x - 4) / 972);
    assert.equal(guides.length, 2);
    for (const [row, guide] of guides.entries()) {
      near(guide.x, x, 1e-9);
      const center = svgCenter(row, x);
      near(guide.y, center, 1e-9);
      if (!Number.isInteger(x)) {
        const chord = (svgCenter(row, x - 1.5) + svgCenter(row, x + 1.5)) / 2;
        if (Math.abs(center - chord) > 1e-5) switchedInside = true;
      }
    }
  }
  assert.ok(switchedInside, 'exercise an envelope change between consecutive vertices');
});

test('guides retain row identity through a crossing of the rendered bundles', () => {
  const gap = x => svgCenter(0, x) - svgCenter(1, x);
  let left = 4, right = 247;
  assert.ok(gap(left) < 0 && gap(right) > 0);
  for (let i = 0; i < 40; i++) {
    const mid = (left + right) / 2;
    if (gap(mid) < 0) left = mid;
    else right = mid;
  }
  const crossing = (left + right) / 2;
  const at = x => voiceGuides((x - 4) / 972);
  const [a, b] = at(crossing);
  near(a.y, b.y, 1e-8);
  near(a.y, svgCenter(0, crossing), 1e-9);
  const before = at(crossing - .01), after = at(crossing + .01);
  assert.ok(before[0].y < before[1].y);
  assert.ok(after[0].y > after[1].y);
});

test('guide angles follow the SVG center tangent in degrees, one-sided at the ends', () => {
  for (const x of [4, 105.25, 247, 489.25, 490, 733, 975.25, 976]) {
    const from = x === 976 ? x - 1e-5 : x;
    const to = x === 976 ? x : x + 1e-5;
    const guides = voiceGuides((x - 4) / 972);
    for (const [row, guide] of guides.entries()) {
      const dy = svgCenter(row, to) - svgCenter(row, from);
      near(guide.angle, Math.atan2(dy, to - from) * 180 / Math.PI, 1e-6);
    }
  }
});

test('guide sampling clamps invalid progress and is independent of scroll history', () => {
  const start = voiceGuides(0), end = voiceGuides(1);
  for (const p of [undefined, null, 'bad', NaN, -Infinity, -.01]) {
    assert.deepEqual(voiceGuides(p), start);
  }
  for (const p of [1.1, Infinity]) assert.deepEqual(voiceGuides(p), end);
  const times = [0, .123456, .25, .496, .89, 1];
  const snapshots = times.map(p => voiceGuides(p).map(guide => ({ ...guide })));
  for (const i of [5, 4, 3, 2, 1, 0, 4, 1, 5, 2]) {
    assert.deepEqual(voiceGuides(times[i]), snapshots[i]);
  }
});
