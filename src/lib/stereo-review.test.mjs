import assert from 'node:assert/strict';
import test from 'node:test';
import {reviewStereo} from './stereo-review.mjs';

const span = (startMs, endMs) => ({startMs, endMs});
function report(ms, fields = {}) {
  return {
    frames: ms * 48, leftRms: 0, rightRms: 0,
    dropouts: [], antiPhase: [], silences: [], ...fields
  };
}

test('weights channel powers by frames and gives gain in the master-minus-joined direction', () => {
  const parts = [report(1000, {leftRms: 0.5}), report(3000, {rightRms: 0.5})];
  const master = report(4000, {leftRms: 0.5, rightRms: Math.sqrt(3) / 8});
  const result = reviewStereo(parts, master);
  assert.deepEqual(result.joined, report(4000, {leftRms: 0.25, rightRms: Math.sqrt(3) / 4}));
  assert.deepEqual(result.master, master);
  assert.equal(result.framesMatch, true);
  assert.ok(Math.abs(result.gainDb.left - 6.02059991328) < 1e-10);
  assert.ok(Math.abs(result.gainDb.right + 6.02059991328) < 1e-10);
});

test('a one-frame mismatch and one-sided silence are evidence, not a verdict', () => {
  const result = reviewStereo([report(1000, {leftRms: 0.1})], report(1000, {frames: 47999, rightRms: 0.2}));
  assert.equal(result.framesMatch, false);
  assert.equal(result.joined.frames, 48000);
  assert.equal(result.master.frames, 47999);
  assert.deepEqual(result.gainDb, {left: null, right: null});
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  assert.deepEqual(reviewStereo([], report(0)), {
    joined: report(0), master: report(0), framesMatch: true,
    gainDb: {left: 0, right: 0}, addedSilences: [], removedSilences: []
  });
});

test('even extreme finite levels survive squaring and dB calculation', () => {
  const high = Number.MAX_VALUE, low = Number.MIN_VALUE;
  const part = report(1000, {leftRms: high, rightRms: low});
  const result = reviewStereo([part, part], report(2000, {leftRms: low, rightRms: high}));
  assert.equal(result.joined.leftRms, high);
  assert.equal(result.joined.rightRms, low);
  assert.ok(result.gainDb.left < 0 && result.gainDb.right > 0);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
});

test('clip locally and join short fragments at a fractional-ms cut before the 2 s gate', () => {
  const parts = [
    report(0, {frames: 48001, silences: [span(900, 1500), span(-50, 910)]}),
    report(0, {frames: 47999, silences: [span(-10, 1200), span(1250, 3000)]})
  ];
  const result = reviewStereo(parts, report(2000));
  assert.deepEqual(result.joined.silences, [span(0, 2000)]);
  assert.deepEqual(result.removedSilences, [span(0, 2000)]);
  assert.deepEqual(result.addedSilences, []);
  assert.deepEqual(reviewStereo(parts, report(2000, {silences: [span(0, 2000)]})).removedSilences, []);
});

test('subtracts expanded opposing unions in both directions, clipping and splitting residuals', () => {
  const part = report(30000, {silences: [
    span(12000, 14000), span(2050, 5000), span(4500, 6000), span(10100, 12000),
    span(22000, 28000), span(3000, 4000)
  ]});
  const master = report(30000, {silences: [span(24000, 25000), span(0, 20000)]});
  const before = JSON.stringify([part, master]);
  const result = reviewStereo([part], master);
  assert.deepEqual(result.addedSilences, [span(0, 2000), span(6050, 10050), span(14050, 20000)]);
  assert.deepEqual(result.removedSilences, [span(25050, 28000)]);
  const reversed = reviewStereo([master], part);
  assert.deepEqual(reversed.addedSilences, result.removedSilences);
  assert.deepEqual(reversed.removedSilences, result.addedSilences);
  assert.equal(JSON.stringify([part, master]), before);
});

test('one frame short at either edge is ignored, and disjoint residuals do not add up', () => {
  const part = report(10000, {silences: [
    span(2050 - 1 / 48, 6050), span(6175, 7950 + 1 / 48)
  ]});
  const result = reviewStereo([part], report(10000, {silences: [span(0, 10000)]}));
  assert.deepEqual(result.addedSilences, []);
  assert.deepEqual(result.removedSilences, []); // one mask covers both source intervals
});

test('opposing silence edges cancel, but identical phase and dropout evidence never cancels', () => {
  const first = report(2000, {silences: [span(0, 2000)]});
  const second = report(6000, {
    silences: [span(0, 1000)],
    dropouts: [{...span(1000, 3000), channel: 'left'}],
    antiPhase: [span(3000, 4500), span(4500, 6000)]
  });
  const master = report(8000, {
    silences: [span(50, 3050)],
    dropouts: [{...span(3000, 5000), channel: 'left'}],
    antiPhase: [span(5000, 8000)]
  });
  const result = reviewStereo([first, second], master);
  assert.deepEqual(result.addedSilences, []);
  assert.deepEqual(result.removedSilences, []);
  assert.deepEqual(result.master, master);
  assert.deepEqual(result.joined.dropouts, master.dropouts);
  assert.deepEqual(result.joined.antiPhase, [span(5000, 6500), span(6500, 8000)]);
  result.master.dropouts[0].channel = 'right';
  assert.equal(master.dropouts[0].channel, 'left');
});

test('shift evidence by accumulated frames, not rounded ms or the master duration', () => {
  const intro = report(0, {frames: 48001});
  const end = report(2000, {dropouts: [span(-1, 2500)], antiPhase: [span(500, 1500)]});
  const result = reviewStereo([intro, end], report(3000));
  assert.equal(result.framesMatch, false);
  assert.deepEqual(result.joined.dropouts, [span(48001 / 48, 144001 / 48)]);
  assert.deepEqual(result.joined.antiPhase, [span(72001 / 48, 120001 / 48)]);
  assert.deepEqual(result.master.dropouts, []);
});

test('rejects invalid summaries, nonfinite values on either side and unsafe totals', () => {
  const valid = report(1000);
  assert.throws(() => reviewStereo(null, valid), TypeError);
  assert.throws(() => reviewStereo([valid], null), TypeError);
  for (const fields of [
    {frames: -1}, {frames: 0.5}, {frames: Infinity}, {leftRms: NaN},
    {rightRms: -Infinity}, {leftRms: -0.1}, {antiPhase: [span(0, Infinity)]},
    {dropouts: [span(NaN, 10)]}, {silences: [span(10, 9)]}, {silences: [span(-Infinity, 0)]}
  ]) {
    const invalid = {...valid, ...fields};
    assert.throws(() => reviewStereo([invalid], valid), RangeError);
    assert.throws(() => reviewStereo([valid], invalid), RangeError);
  }
  assert.throws(() => reviewStereo([report(0, {frames: Number.MAX_SAFE_INTEGER}), valid], valid), RangeError);
  assert.throws(() => reviewStereo([valid], {...valid, dropouts: null}), TypeError);
});
