const release = Symbol('reading press disposer');
const demoSeed = 2;

// The HTML already contains the typeset proofs, including the no-script one.
// Only change visibility: the original characters never pass through innerHTML.
export function mountReadingPress(root) {
  root[release]?.();
  const prompts = Array.from(root.querySelectorAll('button.read-prompt'));
  const seeds = Array.from(root.querySelectorAll('button.read-seed'));
  const prints = Array.from(root.querySelectorAll('[data-read-print]'));
  const rows = prints.map((print) => Array.from(print.querySelectorAll('[data-read-row]')));
  if (prompts.length !== 8 || seeds.length !== 3 || prints.length !== prompts.length ||
      rows.some((takes) => takes.length !== seeds.length)) {
    // Do not partially enable an incomplete fragment.
    return { paint() {}, destroy() {} };
  }

  let word = 0;
  let seed = demoSeed;
  let progress = 0;
  let disposed = false;

  function select(nextWord, nextSeed) {
    if (disposed || (word === nextWord && seed === nextSeed)) return;
    rows[word][seed].hidden = true;
    if (word !== nextWord) {
      prints[word].hidden = true;
      prompts[word].setAttribute('aria-pressed', 'false');
      prompts[nextWord].setAttribute('aria-pressed', 'true');
    }
    if (seed !== nextSeed) {
      seeds[seed].setAttribute('aria-pressed', 'false');
      seeds[nextSeed].setAttribute('aria-pressed', 'true');
    }
    word = nextWord;
    seed = nextSeed;
    rows[word][seed].hidden = false;
    prints[word].hidden = false;
  }

  let manual = false, lastWash = 0;
  function handSet(i, j) {
    if (!manual) root.setAttribute('data-read-hand','');
    manual = true;
    select(i, j);
  }

  function paint(t) {
    if (disposed || !Number.isFinite(t)) return;
    const next = Math.max(0, Math.min(1, t));
    // A click does not advance this clock. Even a continuous RAF loop must
    // leave both manual choices intact until the playhead actually moves.
    if (next === progress) return;
    progress = next;
    const index = Math.min(Math.floor(progress * prompts.length), prompts.length - 1);
    if (manual) {
      root.removeAttribute('data-read-hand');
      manual = false;
    }
    // Reproduce each impression from the playhead, including reverse seeks.
    // The first page is already dry when the book enters the shot.
    const wash = index === 0 ? 0 : Math.max(0,1-(progress * prompts.length-index)*10);
    if (wash !== lastWash) {
      root.style.setProperty('--rp-wash', String(wash ** 2));
      lastWash = wash;
    }
    select(index, demoSeed);
  }

  const bindings = [
    ...prompts.map((button, i) => [button, () => handSet(i, seed)]),
    ...seeds.map((button, i) => [button, () => handSet(word, i)]),
  ];

  function destroy() {
    if (disposed) return;
    root.removeAttribute('data-read-ready');
    root.removeAttribute('data-read-hand');
    root.style.removeProperty('--rp-wash');
    select(0, demoSeed);
    disposed = true;
    for (const [button, choose] of bindings) {
      button.removeEventListener('click', choose);
      button.disabled = true;
    }
    delete root[release];
  }

  for (const [button, choose] of bindings) {
    button.addEventListener('click', choose);
    button.disabled = false;
  }
  root[release] = destroy;
  root.setAttribute('data-read-ready', '');
  return { paint, destroy };
}
