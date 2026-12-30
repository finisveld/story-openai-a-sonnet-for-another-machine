// Reversible typesetting study for an interactive publication.

function validateIds(list, name) {
  if (!Array.isArray(list)) {
    throw new TypeError(`${name} must be an array`);
  }
  for (const id of list) {
    if (typeof id !== 'string' || id.length === 0) {
      throw new TypeError(`${name} must contain only non-empty string IDs`);
    }
  }
}

// Chapter starts must occur exactly once, in reading order. An empty book has no starts.
export function chapterGroups(ids, starts) {
  validateIds(ids, 'ids');
  validateIds(starts, 'starts');
  if (ids.length && starts[0] !== ids[0]) {
    throw new RangeError('The first chapter must start at the first ID');
  }

  const groups = [];
  // Keep the original positions independent of both the inputs and the public groups.
  const sections = new Map();
  for (let position = 0; position < ids.length; position++) {
    const id = ids[position];
    if (sections.has(id)) {
      throw new RangeError('Section IDs must be unique');
    }
    if (id === starts[groups.length]) groups.push([]);
    const chapter = groups.length - 1;
    groups[chapter].push(id);
    sections.set(id, { id, chapter, position });
  }
  if (groups.length !== starts.length) {
    throw new RangeError('starts must list distinct section IDs in reading order');
  }

  function indexOf(id) {
    return sections.get(id)?.chapter ?? -1;
  }

  function nearest(id, visible) {
    validateIds(visible, 'visible');
    const target = sections.get(id);
    if (!target) return null;

    // Visibility is unordered. Even a distant predecessor beats a closer successor.
    let previous;
    let next;
    for (const candidate of visible) {
      const section = sections.get(candidate);
      if (section?.chapter !== target.chapter) continue;
      if (section.position === target.position) return id;
      if (section.position < target.position) {
        if (!previous || section.position > previous.position) previous = section;
      } else if (!next || section.position < next.position) {
        next = section;
      }
    }
    return previous?.id ?? next?.id ?? null;
  }

  return { groups, indexOf, nearest };
}

const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
const mountedIndexes = new WeakMap();
const skipIndex = () => {};

function fragmentId(link) {
  const fragment = link.getAttribute('href').slice(1);
  try {
    return decodeURIComponent(fragment);
  } catch {
    // A literal percent sign is legal in an HTML ID.
    return fragment;
  }
}

// Validate the entire plan before touching the host's working, ungrouped index.
function indexPlan(nav, data) {
  const chapters = JSON.parse(data);
  if (!Array.isArray(chapters) || chapters.length !== numerals.length) return null;
  for (const pair of chapters) {
    if (!Array.isArray(pair) || pair.length !== 2 ||
        typeof pair[1] !== 'string' || !pair[1].trim()) return null;
  }

  const links = Array.from(nav.querySelectorAll('a[href^="#"]'));
  const ids = links.map(fragmentId);
  const { groups, indexOf } = chapterGroups(ids, chapters.map(([id]) => id));
  const byId = new Map(ids.map((id, i) => [id, links[i]]));
  return {
    starts: groups.map(([first]) => byId.get(first)),
    titles: chapters.map(([, title]) => title),
    current() {
      const i = links.findIndex(link => link.getAttribute('aria-current') === 'location');
      return { link: links[i], chapter: indexOf(ids[i]) };
    },
  };
}

// Mount locally, including when the dialog is still closed. The host owns showModal,
// link activation, initial focus, and the sole aria-current attribute.
export function mountIndex(dialog) {
  if (dialog?.id !== 'register' || dialog.dataset?.edition !== 'long') return skipIndex;
  const existing = mountedIndexes.get(dialog);
  if (existing) return existing;

  const nav = dialog.querySelector('nav');
  if (!nav) return skipIndex;
  let plan;
  try {
    plan = indexPlan(nav, dialog.dataset.chapters);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError || error instanceof RangeError) {
      return skipIndex;
    }
    throw error;
  }
  if (!plan) return skipIndex;

  const doc = dialog.ownerDocument;
  const view = doc.defaultView;
  const root = doc.createElement('div');
  root.className = 'fold-index';
  const jumps = doc.createElement('div');
  jumps.className = 'fold-index__jumps';
  root.appendChild(jumps);

  const headings = [];
  const buttons = [];
  let active = -1;
  let currentLink;
  let landing = null;

  function activate(chapter) {
    if (active === chapter) return;
    buttons[active]?.removeAttribute('data-active');
    buttons[chapter].setAttribute('data-active', '');
    active = chapter;
  }

  function viewportTop() {
    return nav.getBoundingClientRect().top + nav.clientTop;
  }

  function trackScroll() {
    const height = nav.clientHeight;
    if (!height || nav.scrollTop === landing) return;
    landing = null;
    const top = viewportTop();
    // A host-centered link can share the viewport with the preceding chapter.
    if (currentLink) {
      const box = currentLink.getBoundingClientRect();
      if (box.bottom > top && box.top < top + height) return;
      currentLink = null;
    }
    const end = nav.scrollHeight - height;
    if (end > 0 && nav.scrollTop >= end - 1) {
      activate(headings.length - 1);
      return;
    }
    const line = top + Math.min(32, height / 4);
    let chapter = 0;
    while (chapter + 1 < headings.length && headings[chapter + 1].getBoundingClientRect().top <= line) {
      chapter++;
    }
    activate(chapter);
  }

  function syncLocation() {
    const { link, chapter } = plan.current();
    currentLink = link;
    landing = null;
    buttons.forEach((button, i) => button.toggleAttribute('data-current', i === chapter));
    if (chapter >= 0) activate(chapter);
    else trackScroll();
  }

  function jump(event) {
    const chapter = buttons.indexOf(event.currentTarget);
    const delta = headings[chapter].getBoundingClientRect().top - viewportTop();
    currentLink = null;
    // Never scroll the dialog or page. Several short final chapters may share the
    // same clamped destination; keep the requested one marked until the next move.
    nav.scrollTop = Math.max(0, Math.min(nav.scrollHeight - nav.clientHeight, nav.scrollTop + delta));
    landing = nav.scrollTop;
    activate(chapter);
    // For keyboard/assistive activation, Tab should reach the chosen chapter's first link.
    if (event.detail === 0) headings[chapter].focus({ preventScroll: true });
  }

  plan.starts.forEach((link, i) => {
    const title = plan.titles[i];
    const button = doc.createElement('button');
    button.setAttribute('type', 'button');
    button.setAttribute('aria-label', `${numerals[i]} · ${title}`);
    button.setAttribute('title', title);
    button.textContent = numerals[i];
    button.addEventListener('click', jump);
    buttons.push(button);
    jumps.appendChild(button);

    const heading = doc.createElement('h3');
    heading.className = 'fold-index__chapter';
    const number = doc.createElement('span');
    number.textContent = numerals[i];
    const name = doc.createElement('span');
    name.textContent = title;
    heading.appendChild(number);
    heading.appendChild(name);
    heading.setAttribute('tabindex', '-1');
    headings.push(heading);
    link.parentNode.insertBefore(heading, link);
  });

  nav.parentNode.insertBefore(root, nav);
  root.appendChild(nav);
  activate(0);
  syncLocation();
  nav.addEventListener('scroll', trackScroll, { passive: true });
  const observer = view?.MutationObserver ? new view.MutationObserver(syncLocation) : null;
  observer?.observe(nav, { attributes: true, subtree: true, attributeFilter: ['aria-current'] });
  observer?.observe(dialog, { attributes: true, attributeFilter: ['open'] });

  function release() {
    if (mountedIndexes.get(dialog) !== release) return;
    mountedIndexes.delete(dialog);
    observer?.disconnect();
    nav.removeEventListener('scroll', trackScroll);
    for (const button of buttons) button.removeEventListener('click', jump);
    for (const heading of headings) heading.remove();
    if (nav.parentNode === root && root.parentNode) root.parentNode.insertBefore(nav, root);
    root.remove();
  }
  mountedIndexes.set(dialog, release);
  return release;
}
