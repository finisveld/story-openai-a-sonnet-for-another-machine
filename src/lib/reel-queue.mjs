function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateRuns(runs, start, end, index) {
  if (!Array.isArray(runs)) {
    throw new TypeError(`chunks[${index}].runs must be an array`);
  }

  // Each run covers [frame, frame + repeat), starting at the previous run's end.
  let cursor = start;
  for (let j = 0; j < runs.length; j++) {
    const run = runs[j];
    if (!isRecord(run)) {
      throw new TypeError(`chunks[${index}].runs[${j}] must be an object`);
    }
    const { frame, repeat } = run;
    if (frame !== cursor) {
      throw new RangeError(`chunks[${index}].runs[${j}].frame must be ${cursor}`);
    }
    if (!Number.isSafeInteger(repeat) || repeat < 1 || repeat > end - cursor) {
      throw new RangeError(`chunks[${index}].runs[${j}].repeat must be a positive integer within the chunk`);
    }
    cursor += repeat;
  }
  if (cursor !== end) {
    throw new RangeError(`chunks[${index}].runs must cover the entire chunk`);
  }
}

function buildJobs(chunks, done) {
  const jobs = [];
  let previousEnd;
  for (let index = 0; index < chunks.length; index++) {
    const chunk = chunks[index];
    if (!isRecord(chunk)) {
      throw new TypeError(`chunks[${index}] must be an object`);
    }
    const { start, end, runs } = chunk;
    if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(end) || end <= start) {
      throw new RangeError(`chunks[${index}] must have safe integer bounds 0 <= start < end`);
    }
    if (index > 0 && start !== previousEnd) {
      throw new RangeError(`chunks[${index}].start must equal the previous chunk's end`);
    }
    validateRuns(runs, start, end, index);
    previousEnd = end;

    // Completed chunks still belong to the timeline, but need no scheduling data.
    if (done.has(index)) continue;

    // 0.012 = 3/250. Scaled integer weights keep ties exact even after summing.
    const weight = 250n * BigInt(runs.length) + 3n * BigInt(end - start);
    jobs.push({ index, weight });
  }
  return jobs;
}

function lighter(a, b) {
  return a.load < b.load || (a.load === b.load && a.id < b.id);
}

function assign(heap, weight) {
  const worker = heap[0];
  worker.load += weight;

  // Only the minimum gained load, so a single sift down restores the heap.
  let i = 0;
  while (2 * i + 1 < heap.length) {
    let child = 2 * i + 1;
    if (child + 1 < heap.length && lighter(heap[child + 1], heap[child])) child++;
    if (!lighter(heap[child], worker)) break;
    heap[i] = heap[child];
    i = child;
  }
  heap[i] = worker;
  return worker.id;
}

// Balance independent rendering chunks across a fixed number of workers.
export function reelQueue(chunks, workers) {
  return pendingReels(chunks, [], workers);
}

// Resume a full chapter using the original indices of verified chunks.
export function pendingReels(chunks, completed, workers) {
  if (!Array.isArray(chunks)) throw new TypeError('chunks must be an array');
  if (!Array.isArray(completed)) throw new TypeError('completed must be an array');
  if (!Number.isSafeInteger(workers) || workers < 1) {
    throw new RangeError('workers must be a positive safe integer');
  }

  const done = new Set();
  for (let i = 0; i < completed.length; i++) {
    const index = completed[i];
    if (!Number.isSafeInteger(index) || index < 0 || index >= chunks.length) {
      throw new RangeError(`completed[${i}] must be a valid chunk index`);
    }
    done.add(index);
  }

  // Sort references to pending jobs, keeping the original list in source order.
  const jobs = buildJobs(chunks, done);
  const byWeight = jobs.slice().sort((a, b) => {
    if (a.weight === b.weight) return a.index - b.index;
    return a.weight > b.weight ? -1 : 1;
  });

  const count = Math.min(workers, jobs.length);
  const heap = Array.from({ length: count }, (_, id) => ({ id, load: 0n }));
  for (const job of byWeight) job.worker = assign(heap, job.weight);

  const queues = Array.from({ length: count }, () => []);
  for (const job of jobs) queues[job.worker].push(job.index);
  return queues;
}
