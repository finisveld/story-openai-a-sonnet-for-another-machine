import assert from 'node:assert/strict';
import test from 'node:test';
import { createDuet } from './two-voices-drawing.mjs';
import { createDuetWriter } from './duet-writer.mjs';

function makeSpies(count) {
  const writes = Array.from({ length: count }, () => []);
  const paths = writes.map(record => ({
    setAttribute(name, value) {
      assert.equal(name, 'd');
      assert.equal(typeof value, 'string');
      record.push(value);
    },
  }));
  return { paths, writes };
}

function totalWrites(records) {
  return records.reduce((sum, record) => sum + record.length, 0);
}

test('deduplicates equal progress and writes only changed paths while seeking in reverse', () => {
  const { paths, writes } = makeSpies(26);
  const source = createDuet(26);
  let samples = 0;
  const writer = createDuetWriter(paths, progress => {
    samples++;
    return source(progress);
  });

  assert.equal(writer(0.81), 26);
  assert.equal(writer(0.810), 0);
  assert.equal(writer(0.84), 0);
  assert.equal(writer(0.90), 0);
  assert.equal(writer(0.99), 0);
  assert.equal(writer(0.77), 13);
  assert.equal(writer(0.91), 13);

  assert.equal(samples, 6);
  assert.equal(totalWrites(writes), 52);
  assert.deepEqual(writes.slice(0, 13).map(record => record.length), Array(13).fill(1));
  assert.deepEqual(writes.slice(13).map(record => record.length), Array(13).fill(3));
});

test('normalizes endpoint inputs and owns an independent path-list snapshot', () => {
  const { paths, writes } = makeSpies(26);
  const supplied = paths.slice();
  const writer = createDuetWriter(supplied, createDuet(26));
  supplied.length = 0;

  assert.equal(writer(-2), 26);
  assert.equal(writer(-1), 0);
  assert.equal(writer(2), 26);
  assert.equal(totalWrites(writes), 52);
});

test('keeps writer state per instance', () => {
  const first = makeSpies(26);
  const second = makeSpies(26);
  const source = createDuet(26);
  const firstWriter = createDuetWriter(first.paths, source);
  const secondWriter = createDuetWriter(second.paths, source);

  assert.equal(firstWriter(0.81), 26);
  assert.equal(firstWriter(0.84), 0);
  assert.equal(secondWriter(0.81), 26);
  assert.equal(secondWriter(0.84), 0);
  assert.equal(firstWriter(0.81), 0);
  assert.equal(secondWriter(0.81), 0);
  assert.equal(totalWrites(first.writes), 26);
  assert.equal(totalWrites(second.writes), 26);
});

test('rejects an invalid sample before writing and retries it safely', () => {
  const { paths, writes } = makeSpies(26);
  const source = createDuet(26);
  let valid = false;
  const writer = createDuetWriter(paths, progress => {
    const frame = source(progress);
    return valid ? frame : { ...frame, traces: frame.traces.slice(0, 25) };
  });

  assert.throws(() => writer(0.37), TypeError);
  assert.equal(totalWrites(writes), 0);
  valid = true;
  assert.equal(writer(0.37), 26);
  assert.equal(writer(0.37), 0);
});

test('retains successful partial writes and retries the path whose write threw', () => {
  const source = createDuet(26);
  const attempts = Array(26).fill(0);
  const successful = Array.from({ length: 26 }, () => []);
  let fail = true;
  const paths = Array.from({ length: 26 }, (_, index) => ({
    setAttribute(name, value) {
      assert.equal(name, 'd');
      attempts[index]++;
      if (index === 5 && fail) throw new Error('temporary write failure');
      successful[index].push(value);
    },
  }));
  const writer = createDuetWriter(paths, source);

  assert.throws(() => writer(0.37), /temporary write failure/);
  assert.equal(totalWrites(successful), 5);
  fail = false;
  assert.equal(writer(0.37), 21);
  assert.equal(writer(0.37), 0);
  assert.deepEqual(attempts.slice(0, 5), Array(5).fill(1));
  assert.equal(attempts[5], 2);
  assert.deepEqual(attempts.slice(6), Array(20).fill(1));
});

test('rejects invalid progress without calling the sampler', () => {
  const { paths } = makeSpies(26);
  let samples = 0;
  const writer = createDuetWriter(paths, progress => {
    samples++;
    return createDuet(26)(progress);
  });

  assert.throws(() => writer(NaN), RangeError);
  assert.throws(() => writer(Infinity), RangeError);
  assert.equal(samples, 0);
});

test('invalidates a path that assigns before throwing and preserves other commits', () => {
  const values = ['', ''];
  const calls = [[], []];
  let failOnB = true;
  const paths = values.map((_, index) => ({
    setAttribute(name, value) {
      assert.equal(name, 'd');
      calls[index].push(value);
      values[index] = value;
      if (index === 1 && value === 'b' && failOnB) {
        throw new Error('assigned then failed');
      }
    },
  }));
  const writer = createDuetWriter(paths, progress => ({
    traces: progress === 0 ? ['a', 'a'] : ['b', 'b'],
  }));

  assert.equal(writer(0), 2);
  assert.deepEqual(values, ['a', 'a']);
  assert.throws(() => writer(1), /assigned then failed/);
  assert.deepEqual(values, ['b', 'b']);

  failOnB = false;
  assert.equal(writer(0), 2);
  assert.equal(writer(0), 0);
  assert.deepEqual(values, ['a', 'a']);
  assert.deepEqual(calls[0], ['a', 'b', 'a']);
  assert.deepEqual(calls[1], ['a', 'b', 'a']);
});

test('rejects sparse traces before touching any path', () => {
  const calls = [];
  const paths = [0, 1].map(index => ({
    setAttribute(name, value) {
      calls.push([index, name, value]);
    },
  }));
  const sparse = Array(2);
  sparse[0] = 'a';
  const writer = createDuetWriter(paths, () => ({ traces: sparse }));

  assert.throws(() => writer(0), TypeError);
  assert.deepEqual(calls, []);
});
