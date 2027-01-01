import assert from 'node:assert/strict';
import {test} from 'node:test';
import {openEnvelope, parcelPose, sealPose, letterCamera, riverCamera} from './envelope.mjs';

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);
}

test('parcel rests at the nodes and eases into and out of both hops', () => {
  for (const [t, x] of [[-1, 98], [0, 98], [0.37, 340], [0.5, 340],
    [0.63, 340], [1, 582], [2, 582]]) {
    assert.deepEqual(parcelPose(t), {x, y: 74, angle: 0});
  }
  for (const start of [0, 0.63]) {
    const at = u => parcelPose(start + 0.37 * u);
    assert.ok(at(0.01).x - at(0).x < 0.1);
    assert.ok(at(1).x - at(0.99).x < 0.1);
    assert.ok(at(0.25).angle > 0 && at(0.75).angle < 0);
    near(at(0.5).x, at(0).x + 121);
    near(at(0.5).angle, 0);
    assert.ok(at(0.5).y > 74);
  }
});

test('rotated 48×38 parcel clears the two label spans and lower edge', () => {
  // Allow 40 units on either side of each node before the label zone.
  const spans = [[138, 300], [380, 542]];
  let lastX = 98;
  for (let i = 0; i <= 2000; i++) {
    const {x, y, angle} = parcelPose(i / 2000);
    assert.ok(x >= lastX);
    lastX = x;
    const a = angle * Math.PI / 180;
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const rx = 24 * c + 19 * s, ry = 24 * s + 19 * c;
    assert.ok(y + ry <= 116);
    if (spans.some(([l, r]) => x + rx >= l && x - rx <= r)) {
      assert.ok(y - ry > 59, `label collision at x=${x}`);
    }
  }
});

test('flap moves behind the sheet edge-on, before any text appears', () => {
  const at = p => openEnvelope(p, 680, 920);
  const closed = at(0), edge = at(0.15), open = at(0.30);
  assert.equal(closed.flapAngle, 0);
  assert.equal(at(0.1499).flapBehind, false);
  assert.equal(edge.flapAngle, 90);
  assert.equal(edge.flapBehind, true);
  assert.equal(open.flapAngle, 180);
  assert.ok(closed.pocketY < edge.pocketY && edge.pocketY < open.pocketY);
  for (const p of [0, 0.1, 0.15, 0.2, 0.30]) {
    const f = at(p);
    assert.equal(f.flapBehind, p >= 0.15);
    assert.equal(f.clipBottom, 920);
    assert.equal(f.paperY, f.pocketY);
  }
});

test('desktop: pull at fixed scale, then grow the sheet as the pocket leaves', () => {
  const at = p => openEnvelope(p, 763, 518, 800);
  const open = at(0.30), pulling = at(0.45), pulled = at(0.65), sliding = at(0.82);
  near(open.pocketWidth, 637.14); // Paper height, not stage height, limits this case.
  assert.ok(open.pocketY - open.flapHeight < 0); // Above paper, inside stage.
  assert.ok(pulling.paperY > 0 && pulling.paperY < open.paperY);
  assert.equal(pulling.pocketY, open.pocketY);
  assert.equal(pulled.paperY, 0);
  assert.equal(pulled.pocketY, open.pocketY);
  assert.equal(pulled.paperScale, open.paperScale);
  assert.equal(sliding.paperY, 0);
  assert.ok(sliding.paperScale > pulled.paperScale && sliding.paperScale < 1);
  assert.ok(sliding.pocketY > pulled.pocketY && sliding.pocketY < at(1).pocketY);
});

test('default stage, direct jumps, clamping and reverse seeks agree for both APIs', () => {
  const stops = [0, 0.025, 0.05, 0.09, 0.14, 0.15, 0.30, 0.45, 0.65, 0.82, 1];
  for (const pose of [openEnvelope, sealPose]) {
    const at = p => pose(p, 335, 308, 720);
    const end = at(1); // Direct jump, no setup frames.
    const frames = stops.map(at);
    assert.deepEqual(at(1.5), end);
    for (let i = stops.length - 1; i >= 0; i--) {
      const p = stops[i];
      assert.deepEqual(at(p), frames[i]);
      assert.deepEqual(pose(p, 763, 518), pose(p, 763, 518, 518));
    }
    assert.deepEqual(at(-0.5), frames[0]);
  }
});

// [unscaled paper width, paper height, centred sticky stage height]
const screenSizes = [[763, 518, 800], [335, 308, 720], [275, 271, 568],
  [763, 275, 320], [763, 518, 315]];
const sizes = [...screenSizes, [763, 518], [1440, 800], [680, 960], [320, 1900],
  [279.5, 2231.25], [32, 4096], [4096, 32], [108.24, 88, 123], // all three caps meet
  [1, 4096], [4096, 1], [0.75, 1.25, 0.5]];

for (const [width, height, stageHeight = height] of sizes) {
  test(`flap clearance and local clipping: ${width}×${height}, stage ${stageHeight}`, () => {
    const at = p => openEnvelope(p, width, height, stageHeight);
    const closed = at(0), end = at(1);
    const stageTop = (height - stageHeight) / 2;
    const stageBottom = stageTop + stageHeight;
    near(closed.pocketWidth, Math.min(width, stageHeight * 0.88, height * 1.23));
    near(closed.pocketWidth / closed.pocketHeight, 1.7);
    near(closed.flapHeight, closed.pocketHeight * 0.57);
    near(closed.pocketY + closed.pocketHeight / 2, height / 2);
    assert.equal(closed.clipBottom, height);
    assert.ok(width * closed.paperScale > 0.9 * closed.pocketWidth);
    assert.ok(width * closed.paperScale < closed.pocketWidth);
    assert.equal(end.paperY, 0);
    assert.equal(end.paperScale, 1);
    assert.equal(end.clipBottom, 0);
    assert.ok(end.pocketY - end.flapHeight >= stageBottom);

    let prev = closed;
    for (let i = 0; i <= 400; i++) {
      const p = i / 400, f = at(p);
      assert.equal(f.pocketWidth, closed.pocketWidth);
      assert.ok(f.pocketY >= prev.pocketY);
      assert.ok(f.paperY >= 0 && (p <= 0.30 || f.paperY <= prev.paperY));
      assert.ok(f.paperScale >= prev.paperScale && f.paperScale <= 1);
      assert.ok(f.clipBottom >= 0 && f.clipBottom <= prev.clipBottom);
      assert.ok(f.flapAngle >= prev.flapAngle && f.flapAngle <= 180);
      if (p <= 0.65) {
        const tip = f.pocketY + f.flapHeight * Math.cos(f.flapAngle * Math.PI / 180);
        assert.ok(Math.min(tip, f.pocketY) >= stageTop, `flap above stage at ${p}`);
        assert.ok(f.pocketY + f.pocketHeight <= stageBottom);
        assert.equal(f.paperScale, closed.paperScale);
        assert.ok(f.clipBottom > 0); // Even a very short sheet stays tucked.
      }
      if (p <= 0.30) assert.equal(f.clipBottom, height);
      if (f.clipBottom < height) {
        assert.equal(f.flapBehind, true);
        assert.equal(f.flapAngle, 180);
      }
      // Reapply CSS translateY() scale() to the paper-local clip edge. No
      // visible part of the paper may extend even past the mouth of the bag.
      const edge = f.paperY + (height - f.clipBottom) * f.paperScale;
      near(edge, Math.min(f.pocketY, f.paperY + height * f.paperScale));
      prev = f;
    }
  });
}

for (const [width, height, stageHeight] of screenSizes) {
  test(`seal follows the moving sleeve until release: ${width}×${height}, stage ${stageHeight}`, () => {
    const at = p => sealPose(p, width, height, stageHeight);
    const sleeve = p => openEnvelope(p, width, height, stageHeight);
    const closed = sleeve(0);
    const seal = at(0), loose = at(0.05), falling = at(0.10);
    near(seal.x, width / 2);
    near(seal.y, closed.pocketY + closed.flapHeight);
    near(seal.r, closed.pocketWidth * 0.062);
    assert.equal(seal.opacity, 1);
    assert.equal(seal.angle, 0);

    assert.ok(loose.x > seal.x && loose.y > seal.y && loose.angle > 0);
    assert.equal(loose.opacity, 1);
    const turning = sleeve(0.10);
    const tipY = turning.pocketY + turning.flapHeight * Math.cos(turning.flapAngle * Math.PI / 180);
    assert.ok(turning.pocketY > closed.pocketY);
    assert.ok(falling.y > loose.y && falling.y - falling.r > tipY);
    assert.ok(falling.angle > loose.angle && falling.angle < 20);
    near(falling.opacity, 0.5);
    assert.equal(sleeve(0.15).flapBehind, true);
    const released = at(0.15);
    near(released.y, sleeve(0.15).pocketY + closed.flapHeight + 3 * seal.r);
    assert.equal(released.angle, 18);
    assert.equal(released.opacity, 0);
  });
}

test('visible seal stays inside even tiny stages and never covers the revealed letter', () => {
  for (const [width, height, stageHeight = height] of sizes) {
    const top = (height - stageHeight) / 2;
    const at = p => sealPose(p, width, height, stageHeight);
    let previous = at(0);
    for (let i = 0; i <= 500; i++) {
      const p = i / 500, frame = at(p);
      const {x, y, r, opacity} = frame;
      assert.ok(opacity >= 0 && opacity <= previous.opacity);
      assert.ok(r > 0 && r === previous.r);
      if (opacity > 0) {
        assert.ok(x - r >= 0 && x + r <= width);
        assert.ok(y - r >= top && y + r <= top + stageHeight);
        const envelope = openEnvelope(p, width, height, stageHeight);
        assert.equal(envelope.flapBehind, false);
        assert.equal(envelope.clipBottom, height);
      }
      previous = frame;
    }
    assert.equal(at(1).opacity, 0);
  }
});

test('zero layout measurements during resize do not produce invalid CSS numbers', () => {
  for (const dims of [[0, 0], [0, 518], [763, 0], [763, 518, 0]]) {
    for (const p of [0, 0.15, 0.65, 0.85, 1]) {
      const f = openEnvelope(p, ...dims);
      const seal = sealPose(p, ...dims);
      for (const n of [...Object.values(f), ...Object.values(seal)]) {
        if (typeof n === 'number') assert.ok(Number.isFinite(n));
      }
      assert.ok(f.clipBottom >= 0 && f.clipBottom <= dims[1]);
    }
  }
});

for(const [width,height,sheetWidth,sheetHeight] of [[1280,720,760,524],[320,568,272,344],[1024,568,601,485]]){
  test('a guided read holds the whole page before the address reaches the window at '+width,()=>{
    const frame={width,height,sheetWidth,sheetHeight,dx:-sheetWidth*.26,dy:sheetHeight*.22,
      addressWidth:sheetWidth*.28,lampX:width*.38,lampY:height*.14};
    const at=p=>letterCamera(p,frame);
    for(let i=0;i<=100;i++){
      const pose=at(i/200);
      assert.ok(pose.scale>=1);
      assert.ok(Math.abs(pose.x)+sheetWidth*pose.scale/2<width/2);
      assert.ok(Math.abs(pose.y)+sheetHeight*pose.scale/2<height/2);
      assert.equal(pose.address,1);
      assert.equal(pose.paper,1);
    }
    const close=at(.79), end=at(1);
    near(close.x+frame.dx*close.scale,0);
    near(close.y+frame.dy*close.scale,-height*.055);
    assert.equal(close.address,1);
    assert.equal(close.ink,0);
    assert.equal(close.paper,0);
    near(end.x+frame.dx*end.scale,frame.lampX);
    near(end.y+frame.dy*end.scale,frame.lampY);
    assert.equal(end.address,0);
    assert.equal(end.flame,1);
    assert.deepEqual(at(.79),close);
  });
}

for(const short of [true,false])test('only the duplicate crosses the river, one caption at a time ('+(short?'short':'long')+')',()=>{
  const seen=new Set();
  let last=0;
  for(let i=0;i<=1000;i++){
    const f=riverCamera(i/1000,short);
    const visible=['title','question','answer','meaning','count','wait'].filter(key=>f[key]>0);
    assert.ok(visible.length<=1,'overlapping lines at '+i);
    if(visible.length)seen.add(visible[0]);
    if(f.duplicate>0)assert.equal(f.original>=f.duplicate,true);
    if(f.flight>0&&f.flight<1)assert.ok(f.original>0);
    for(const channel of Object.values(f))assert.ok(channel>=0&&channel<=1);
    assert.ok(f.flight>=last);
    last=f.flight;
  }
  assert.deepEqual([...seen],['title','question','answer','meaning',...(short?['count']:[]),'wait']);
  assert.equal(riverCamera(1,short).parcels,1);
  assert.equal(riverCamera(.5,short).map,1);
  assert.equal(riverCamera(0,short).flight,0);
});
