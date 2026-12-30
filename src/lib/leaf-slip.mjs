// Columns are indexed by execution position, not by original action ID.
function leafSlipGroups(plate, beats, columns) {
  const ids = plate === 3 ? [0, 2, 1, 3, 4, 6, 5, 7]
    : plate === 4 ? [0, 2, 4, 6, 1, 3, 5, 7]
    : [0, 1, 2, 3, 4, 5, 6, 7];
  if (!Array.isArray(columns) || columns.length !== ids.length) return null;
  const groups = Array.from({ length: beats }, () => []);
  for (const [i, id] of ids.entries()) {
    const column = columns[i];
    if (!Number.isInteger(column) || !groups[column] || column < columns[i - 1]) return null;
    groups[column].push(id);
  }
  return groups.every(group => group.length) ? groups : null;
}

export function mountLeafSlip(root, route) {
  const doc = root.ownerDocument;
  const html = doc.documentElement;
  const protectedMode = () => html.classList.contains('directing') || html.classList.contains('recording');
  let active = null;
  let destroyed = false;

  function make(tag, name, text) {
    const node = doc.createElement(tag);
    if (name) node.setAttribute(`data-ls-${name}`, '');
    if (text !== undefined) node.textContent = text;
    if (tag === 'button') node.type = 'button';
    return node;
  }

  function beatRow(ids, index, en) {
    const row = make('li');
    row.setAttribute('data-ls-beat', String(index + 1));
    row.append(make('span', 'label', en ? `Beat ${index + 1}` : `第${index + 1}拍`));
    for (const id of ids) {
      const box = Math.floor(id / 2) + 1;
      const out = id % 2 === 1;
      const pin = make('span');
      pin.setAttribute('data-ls-pin', out ? 'out' : 'in');
      pin.append(make('span', 'box', en ? `Box ${box}` : `${box}号盒`),
        make('b', null, en ? (out ? 'Out' : 'In') : (out ? '出' : '入')));
      row.append(pin);
    }
    return row;
  }

  function clear() {
    if (!active) return;
    const { dialog, observer, marked } = active;
    active = null;
    observer?.disconnect();
    marked?.removeAttribute('data-ls-current');
    if (dialog.open) dialog.close();
    dialog.remove();
  }

  function turn(index) {
    if (!active) return;
    if (protectedMode()) return clear();
    const { plate, beats, leaves, count, steps, prev, next, en } = active;
    if (!leaves[index]) return;
    let groups;
    try {
      groups = leafSlipGroups(plate, beats, route(plate, beats, index));
    } catch (error) {
      clear();
      if (error instanceof RangeError) return;
      throw error;
    }
    if (!groups) return clear();
    steps.replaceChildren(...groups.map((ids, i) => beatRow(ids, i, en)));
    count.textContent = en ? `Leaf ${index + 1} of ${leaves.length}` : `第${index + 1}叶 / 共${leaves.length}叶`;
    prev.disabled = index === 0;
    next.disabled = index === leaves.length - 1;
    active.marked?.removeAttribute('data-ls-current');
    active.marked = leaves[index];
    active.marked.setAttribute('data-ls-current', 'true');
    active.index = index;
  }

  function openSlip(plate, beats, leaves, index) {
    const en = /^en(?:-|$)/i.test(html.lang);
    const dialog = make('dialog');
    if (typeof dialog.showModal !== 'function') return;
    dialog.className = 'leaf-slip';
    dialog.setAttribute('aria-label', en ? 'Leaf actions' : '叶片动作');
    const header = make('header');
    const count = make('strong', 'count');
    count.setAttribute('aria-live', 'polite');
    const close = make('button', 'close', '×');
    close.setAttribute('aria-label', en ? 'Close' : '关闭');
    header.append(count, make('span', 'beats', en ? `${beats} beats` : `${beats}拍`), close);
    const steps = make('ol', 'steps');
    const footer = make('footer');
    const prev = make('button', 'prev', en ? '← Previous leaf' : '← 上一叶');
    const next = make('button', 'next', en ? 'Next leaf →' : '下一叶 →');
    footer.append(prev, next);
    dialog.append(header, steps, footer);

    const view = { dialog, plate, beats, leaves, count, steps, prev, next, en };
    active = view;
    turn(index);
    if (active !== view) return;
    // A native close event can arrive after clear() and a subsequent opening.
    const dismiss = () => { if (active === view) clear(); };
    close.addEventListener('click', dismiss);
    dialog.addEventListener('close', dismiss);
    dialog.addEventListener('cancel', dismiss);
    prev.addEventListener('click', () => { if (active === view) turn(view.index - 1); });
    next.addEventListener('click', () => { if (active === view) turn(view.index + 1); });
    const Observer = doc.defaultView?.MutationObserver;
    if (Observer) {
      view.observer = new Observer(() => { if (protectedMode()) dismiss(); });
      view.observer.observe(html, { attributes: true, attributeFilter: ['class'] });
    }
    doc.body.append(dialog);
    try {
      dialog.showModal();
    } catch (error) {
      dismiss();
      throw error;
    }
  }

  function onClick(event) {
    if (destroyed || active || protectedMode() || event.defaultPrevented) return;
    const leaf = event.target.closest?.('[data-ph-leaf]');
    const spray = leaf?.closest('[data-ph-spray]');
    const bough = spray?.closest('[data-ph-bough]');
    if (!bough || !root.contains(bough) || spray.getAttribute('display') === 'none') return;
    const plate = spray.getAttribute('data-ph-spray');
    const branch = bough.getAttribute('data-ph-bough');
    if (!/^[0-4]$/.test(plate) || !/^[0-6]$/.test(branch)) return;
    // Only real blades count. Dense sprays also contain non-leaf twig marks.
    const leaves = Array.from(spray.querySelectorAll('[data-ph-leaf]'));
    const index = leaves.indexOf(leaf);
    if (index >= 0) openSlip(Number(plate), Number(branch) + 2, leaves, index);
  }

  root.addEventListener('click', onClick);
  return {
    clear,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.removeEventListener('click', onClick);
      clear();
    },
  };
}
