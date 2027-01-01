import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePackets } from './print-packets.mjs';

// Synthetic per-picture tags, not media or computed hashes.
function row(frame, picture, dts = 0) {
  return `${frame * 3000},${dts},3000,SHA256:${picture.toString(16).padStart(64, '0')}`;
}

async function* stream(lines) {
  yield* lines;
}

function fixture() {
  const first = [0, 4, 2, 1, 3].map((frame, i) => row(frame, 10 + frame, (i - 2) * 3000));
  const second = [row(0, 20, -6000), row(2, 22, -3000), row(1, 21, 0)];
  const parts = [
    { file: 'first.mp4', frames: 5, lines: first },
    { file: 'second.mp4', frames: 3, lines: second },
  ];
  const full = [...first, row(5, 20, 9600), row(7, 22, 12600), row(6, 21, 15600)];
  return { parts, full };
}

test('mixed sync/async reels: reordered PTS, shifted second reel and independent DTS', async () => {
  const { parts, full } = fixture();
  parts[0].lines.splice(2, 0, '');
  parts[1].lines = stream(parts[1].lines.map(line => line + '\r'));
  assert.deepEqual(await comparePackets(parts, stream(['', ...full, ''])), { frames: 8, parts: 2 });
});

test('nine reels are pulled in lockstep, including across bitmap byte boundaries', async () => {
  let localReads = 0;
  let fullReads = 0;
  async function* reel(index) {
    assert.equal(fullReads, index * 17);
    for (let frame = 0; frame < 17; frame++) {
      assert.equal(localReads, fullReads);
      localReads++;
      yield row(frame, frame);
    }
  }
  async function* feature() {
    for (let frame = 0; frame < 153; frame++) {
      assert.equal(localReads, fullReads + 1);
      fullReads++;
      yield row(frame, frame % 17);
    }
  }
  const parts = Array.from({ length: 9 }, (_, i) => ({ file: `${i}.mp4`, frames: 17, lines: reel(i) }));
  assert.deepEqual(await comparePackets(parts, feature()), { frames: 153, parts: 9 });
});

test('seeking back to local zero at a splice or swapping intact full packets fails in demux order', async () => {
  const { parts, full } = fixture();
  full[5] = parts[1].lines[0];
  await assert.rejects(comparePackets(parts, stream(full)), /second\.mp4.*packet 0 .*full packet 5.*PTS mismatch/);
  [full[1], full[2]] = [full[2], full[1]];
  await assert.rejects(comparePackets(parts, stream(full)), /first\.mp4.*packet 1 .*PTS mismatch/);
});

test('identical inputs still fail on a repeated presentation frame or a seek outside the reel', async () => {
  for (const [frame, error] of [[4, /duplicate part PTS/], [5, /outside/]]) {
    const { parts, full } = fixture();
    parts[0].lines[3] = full[3] = row(frame, 10 + frame, 3000);
    await assert.rejects(comparePackets(parts, stream(full)), error);
  }
});

test('middle payload corruption stops both streams at the bad packet and awaits cleanup', async () => {
  const { parts, full } = fixture();
  const events = [];
  function* local(lines) {
    try {
      for (const line of lines) { events.push('part'); yield line; }
    } finally { events.push('part closed'); }
  }
  async function* feature() {
    try {
      for (const line of full) { events.push('full'); yield line; }
    } finally {
      await Promise.resolve();
      events.push('full closed');
    }
  }
  parts[0].lines = local(parts[0].lines);
  full[2] = row(2, 10); // The first picture was repeated under the correct new timestamps.
  await assert.rejects(comparePackets(parts, feature()), /first\.mp4.*packet 2 .*hash mismatch/);
  assert.deepEqual(events, ['part', 'full', 'part', 'full', 'part', 'full', 'part closed', 'full closed']);
});

test('truncation and surplus packets identify the source and exact packet, including final EOF', async () => {
  for (const [change, error] of [
    [({ parts }) => parts[0].lines.pop(), /first\.mp4.*packet 4 .*missing part packet/],
    [({ parts }) => parts[0].lines.push(row(0, 99)), /first\.mp4.*packet 5 .*extra part packet/],
    [({ full }) => full.pop(), /second\.mp4.*packet 2 .*full packet 7.*missing full packet/],
    [({ full }) => full.push(row(8, 99)), /second\.mp4.*packet 3 .*full packet 8.*extra full packet/],
  ]) {
    const data = fixture();
    change(data);
    await assert.rejects(comparePackets(data.parts, stream(data.full)), error);
  }
});

test('fail closed on non-strings, invalid CSV, unsafe ticks, off-grid PTS, duration or hash', async () => {
  const hash = `SHA256:${'a'.repeat(64)}`;
  for (const bad of [
    undefined, null, 12, ' ', 'N/A', `0,N/A,3000,${hash}`, `0,1.5,3000,${hash}`,
    `0,9007199254740992,3000,${hash}`, `9007199254743000,0,3000,${hash}`,
    `-3000,0,3000,${hash}`, `1,0,3000,${hash}`, `0,0,2999,${hash}`,
    `0,0,3000,${hash.toUpperCase()}`, `0,0,3000,${hash.slice(0, -1)}`,
    `0,0,3000,${hash},extra`, `0,0,3000,${hash}\n${row(1, 1)}`,
  ]) {
    const { parts, full } = fixture();
    full[5] = bad;
    await assert.rejects(comparePackets(parts, stream(full)), /second\.mp4.*packet 0 .*full packet 5.*(?:malformed|invalid) full/);
  }
  const { parts, full } = fixture();
  parts[0].lines[1] = 'garbage';
  await assert.rejects(comparePackets(parts, stream(full)), /first\.mp4.*packet 1 .*malformed part/);
});

test('next() failure closes even the throwing iterator and preserves the original error', async () => {
  const { parts, full } = fixture();
  const closed = [];
  parts[0].lines = {
    [Symbol.asyncIterator]() { return this; },
    async next() { throw new Error('read failed'); },
    async return() { closed.push('part'); throw new Error('close failed'); },
  };
  const feature = {
    [Symbol.asyncIterator]() { return this; },
    async next() { return { value: full.shift(), done: false }; },
    async return() { closed.push('full'); return { done: true }; },
  };
  await assert.rejects(comparePackets(parts, feature), /first\.mp4.*packet 0 .*read failed/);
  assert.deepEqual(closed, ['part', 'full']);
});

test('reject empty plans, unusable streams and unsafe declared frame counts', async () => {
  await assert.rejects(comparePackets([], stream([])), /non-empty array/);
  const { parts } = fixture();
  await assert.rejects(comparePackets(parts, null), /full/);
  await assert.rejects(comparePackets([{ ...parts[0], lines: null }], stream([])), /iterable/);
  for (const frames of [0, -1, 1.5, '5', Number.MAX_SAFE_INTEGER, Infinity]) {
    await assert.rejects(comparePackets([{ ...parts[0], frames }], stream([])), /safe integer/);
  }
});
