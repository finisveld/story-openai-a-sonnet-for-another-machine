import test from 'node:test';
import assert from 'node:assert/strict';
import { mountSleevePress, sleeveFrame } from './sleeve-press.mjs';

const wide = { x: 0, y: 0, scale: 1, focus: 0, out: 0, revision: 0 };
const final = { ...wide, out: 1, revision: 1 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} != ${b}`);

// Project an image point into the viewport after scaling about the centre.
function centred({ x, y, scale }, u, v) {
  near(.5 + (u - .5) * scale + x / 100, .5);
  near(.5 + (v - .5) * scale + y / 100, .5);
}

test('full opening, chest pass, waist hold and exact full-frame return', () => {
  for (const t of [-1, 0, .06, .12]) assert.deepEqual(sleeveFrame(t), wide);
  const chest = sleeveFrame(.38);
  centred(chest, .49, .46);
  assert.equal(chest.focus, 0);
  assert.ok(chest.scale > 1 && chest.scale < 1.68);

  const waist = sleeveFrame(.60);
  centred(waist, .498, .555);
  assert.equal(waist.scale, 1.68);
  assert.equal(waist.focus, 1);
  assert.equal(waist.revision, 1);
  assert.equal(sleeveFrame(.5).revision, 0);
  near(sleeveFrame(.55).revision, .5);
  for (const t of [.61, .625, .65]) assert.deepEqual(sleeveFrame(t), waist);
  near(sleeveFrame(.49).focus, .5);
  near(sleeveFrame(.825).focus, .5);
  assert.equal(sleeveFrame(.84).out, 0);
  near(sleeveFrame(.92).out, .5);
  for (const t of [1, 2]) assert.deepEqual(sleeveFrame(t), final);
});

test('one push and release, with both axes always covering the frame', () => {
  let prev = wide;
  for (let i = 1; i <= 10000; i++) {
    const t = i / 10000;
    const frame = sleeveFrame(t);
    const { x, y, scale, focus, out } = frame;
    assert.ok(scale >= 1 && scale <= 1.68);
    const margin = (scale - 1) * 50;
    assert.ok(Math.abs(x) <= margin && Math.abs(y) <= margin, `edge at ${t}`);
    assert.ok(focus >= 0 && focus <= 1 && out >= 0 && out <= 1);
    assert.ok(t <= .60 ? scale >= prev.scale : scale <= prev.scale);
    assert.ok(t <= .60 ? focus >= prev.focus : focus <= prev.focus);
    assert.ok(out >= prev.out);
    if (t <= .84) assert.equal(out, 0);
    assert.ok(Math.abs(x - prev.x) < .02 && Math.abs(y - prev.y) < .02);
    prev = frame;
  }
});

test('velocity is continuous at every join and zoom does not stop at the chest', () => {
  const h = 1e-5;
  for (const t of [.12, .38, .60, .65, .84, 1]) {
    const a = sleeveFrame(t - h), b = sleeveFrame(t), c = sleeveFrame(t + h);
    for (const key of Object.keys(wide)) {
      const before = (b[key] - a[key]) / h;
      const after = (c[key] - b[key]) / h;
      assert.ok(Math.abs(before - after) < .01, `${key} velocity jump at ${t}`);
    }
  }
  assert.ok((sleeveFrame(.38 + h).scale - sleeveFrame(.38 - h).scale) / (2 * h) > 1);
});

function surface() {
  const camera = { style: {} };
  const vars = {};
  const root = {
    querySelector(selector) {
      assert.equal(selector, '.sp-camera');
      return camera;
    },
    style: { setProperty(name, value) { vars[name] = String(value); } },
  };
  function check({ x, y, scale, focus, out, revision }) {
    assert.deepEqual(camera.style, { transform: `translate(${x}%, ${y}%) scale(${scale})` });
    assert.deepEqual(vars, { '--sp-focus': String(focus), '--sp-out': String(out), '--sp-revision': String(revision) });
  }
  return { root, camera, vars, check };
}

test('reverse scroll, jumps and same-time redraws write the entire pose', () => {
  const page = surface();
  const scene = mountSleevePress(page.root);
  const times = [0, .18, .38, .473, .62, .735, .908, 1];
  const reference = times.map(sleeveFrame);
  for (const i of [0,1,2,3,4,5,4,3,2,7,1,6,0,5,3,3,6]) {
    scene.paint(times[i]);
    page.check(reference[i]);
  }
  page.camera.style.transform = 'none';
  page.vars['--sp-focus'] = page.vars['--sp-out'] = '0';
  scene.paint(times[6]);
  page.check(reference[6]);
  scene.paint(1);
  page.check(final);
  scene.destroy();
});

test('instances are independent; destruction is idempotent and stale paints cannot overwrite a remount', () => {
  const a = surface(), b = surface();
  const old = mountSleevePress(a.root), other = mountSleevePress(b.root);
  old.paint(.62);
  other.paint(.92);
  a.check(sleeveFrame(.62));
  old.destroy();
  old.paint(0);
  a.check(sleeveFrame(.62));
  const fresh = mountSleevePress(a.root);
  fresh.paint(1);
  old.destroy();
  old.paint(.38);
  a.check(final);
  b.check(sleeveFrame(.92));
  fresh.paint(.62);
  a.check(sleeveFrame(.62));
  other.paint(0);
  b.check(wide);
  fresh.destroy();
  other.destroy();
});
