// Half-open intervals. A slot belongs to its block from the first read beat
// until the writer releases it, not just until the writer starts.
function makeRun(slots) {
  const blocks = [];
  let reader = 0;
  let writer = 0;
  for (const letter of 'ABCD') {
    const i = blocks.length;
    const read = Math.max(reader, blocks[i - slots]?.end ?? 0);
    reader = read + 1;
    const write = Math.max(reader, writer);
    writer = write + 2;
    blocks.push({ letter, slot: i % slots, read, write, end: writer });
  }

  // Leave unused tape blank after the last job on each lane. It is not a stall.
  function lane(operation, cost) {
    const spans = [];
    let head = 0;
    for (const block of blocks) {
      const start = block[operation];
      if (start > head) spans.push({ start: head, end: start, letter: '' });
      head = start + cost;
      spans.push({ start, end: head, letter: block.letter });
    }
    return spans;
  }

  return { slots, beats: writer, blocks, lanes: [lane('read', 1), lane('write', 2)] };
}

// Shared with the static illustration. All three tapes use the same scale.
export const pressRuns = [1, 2, 4].map(makeRun);
const scale = pressRuns[0].beats;
const clamp = x => Math.max(0, Math.min(1, x));
const proof = index => ({ index, beat: pressRuns[index].beats, rewind: 0 });

// 40 units: opening proof, then three passes at exactly the same speed.
// Each pass gets a one-unit wipe in and a two-unit hold at completion.
export function pressCue(t) {
  const clock = Math.round(clamp(t) * 40e9) / 1e9;
  const index = clock < 16 ? 0 : clock < 28 ? 1 : 2;
  const local = clock - [2, 17, 29][index];
  const rewind = clamp(-local);
  if (rewind === 1) return proof(index);
  return {
    index,
    beat: Math.min(pressRuns[index].beats, Math.max(0, local)),
    rewind: rewind * rewind * (3 - 2 * rewind)
  };
}

export function mountBottleneckPress(root) {
  const all = name => Array.from(root.querySelectorAll(`[data-bp-${name}]`));
  const picks = all('pick');
  const rollers = all('cycle');
  const variants = all('case');
  const wheels = all('wheel');
  const drums = all('drum');
  const impressions = [all('read'), all('write')];
  const racks = all('rack').map(rack => Array.from(rack.querySelectorAll('[data-bp-cell]'), cell => ({
    cell, letter: cell.querySelector('text')
  })));
  const field = root.querySelector('[data-bp-field]');
  let disposed = false;
  let last = 0;
  let manual = null;
  let previous;

  function render({ index, beat, rewind }) {
    if (index === previous?.index && beat === previous.beat && rewind === previous.rewind) return;
    const run = pressRuns[index];
    if (index !== previous?.index) {
      for (const part of variants) {
        part.setAttribute('aria-hidden', String(Number(part.getAttribute('data-bp-case')) !== index));
      }
      picks.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    }
    previous = { index, beat, rewind };

    // Rebuild every visible part from this instant, even after a seek across
    // multiple runs. The two inks have independent plates and independent feeds.
    const turns = [0, 0];
    run.blocks.forEach(({ read, write }, i) => {
      const amounts = [clamp(beat - read), clamp((beat - write) / 2)];
      amounts.forEach((amount, lane) => {
        turns[lane] += amount;
        impressions[lane][i].setAttribute('height', String(160 * (rewind || amount)));
      });
    });
    turns.forEach((turn, i) => {
      // A full proof returns the drive to the same registration as a blank.
      wheels[i].setAttribute('transform', `rotate(${(turn % 4) * 90})`);
      drums[i].setAttribute('transform', `translate(0 ${(turn % 1) * 56})`);
    });

    racks.forEach((rack, i) => rack.forEach(({ cell, letter }, slot) => {
      const job = i === index && !rewind && run.blocks.find(b =>
        b.slot === slot && b.read <= beat && beat < b.end
      );
      const state = !job ? '' : beat >= job.write ? 'write' : 'read';
      if (cell.getAttribute('data-load') !== state) cell.setAttribute('data-load', state);
      const value = job ? job.letter : '';
      if (letter.textContent !== value) letter.textContent = value;
    }));
    const guide = clamp(Math.min(beat, run.beats - beat) * 5);
    field.style.setProperty('--bp-at', `${100 * beat / scale}%`);
    field.style.setProperty('--bp-guide', String(guide));
  }

  function select(index) {
    manual = index;
    render(proof(index));
  }
  function choose(event) {
    select(picks.indexOf(event.currentTarget));
  }
  function cycle() {
    // The displayed frame may be a scroll cue or a manually selected proof.
    select((previous.index + 1) % pressRuns.length);
  }
  render(proof(0));
  picks.forEach(button => {
    button.disabled = false;
    button.addEventListener('click', choose);
  });
  rollers.forEach(roller => {
    // SVG 'fill' tests the path interior even though it has no painted fill.
    roller.setAttribute('pointer-events', 'fill');
    roller.addEventListener('click', cycle);
  });

  return {
    paint(t) {
      if (disposed) return;
      const progress = Number.isFinite(t) ? clamp(t) : 0;
      if (!root.ownerDocument.documentElement.classList.contains('moving')) {
        last = progress;
        render(proof(manual ?? 0));
        return;
      }
      // Resize/font notifications may repaint the same scroll anchor.
      if (manual !== null && Math.abs(progress - last) <= 1e-8) return;
      manual = null;
      last = progress;
      render(pressCue(progress));
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      picks.forEach(button => {
        button.removeEventListener('click', choose);
        button.disabled = true;
      });
      rollers.forEach(roller => {
        roller.removeEventListener('click', cycle);
        roller.setAttribute('pointer-events', 'none');
      });
      render(proof(0));
    }
  };
}
