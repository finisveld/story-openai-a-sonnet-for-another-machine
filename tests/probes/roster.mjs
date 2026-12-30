export function probe() {
  const people = document.querySelectorAll('[data-person]');
  if (!people.length) return { found: false, issues: [], metrics: {} };

  function directTextNodes(element) {
    return Array.from(element?.childNodes ?? []).filter(node => node.nodeType === Node.TEXT_NODE);
  }

  // Count rendered entries, not just entries inside the viewport.
  function isVisible(person) {
    if (person.hidden) return false;
    if (person.checkVisibility) {
      return person.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true });
    }
    const style = getComputedStyle(person);
    return style.visibility !== 'hidden' && style.visibility !== 'collapse' &&
      style.opacity !== '0' && person.getClientRects().length > 0;
  }

  const search = document.querySelector('#find-name');
  const issues = [];
  if (!search) issues.push('缺少 #find-name 搜索框');

  const order = [];
  const counts = new Map();
  let visible = 0;
  let emptyNames = 0;
  let emptyIds = 0;
  let smallAliasCount = 0;
  let extraAliasCount = 0;

  for (const person of people) {
    if (isVisible(person)) visible++;

    // Filtering changes visibility, never the roster used for identity checks.
    const first = directTextNodes(person.querySelector('span'))[0];
    const id = first?.data.trim().replace(/\s+/gu, ' ') ?? '';
    order.push(id);
    if (id) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    } else {
      emptyIds++;
      issues.push(`第 ${order.length} 项缺少英文标识`);
    }
    if (!person.querySelector('strong')?.textContent.trim()) {
      emptyNames++;
      issues.push(`第 ${order.length} 项原名为空`);
    }

    // Count only direct text here so an embedded i is not counted twice.
    const small = directTextNodes(person.querySelector('small')).map(node => node.data).join('');
    smallAliasCount += small.split('\u3000·\u3000').filter(part => part.trim()).length;
    for (const extra of person.querySelectorAll('i')) {
      if (extra.textContent.trim()) extraAliasCount++;
    }
  }

  // Default string order is independent of the page and browser locale.
  const ids = [...counts.keys()].sort();
  const duplicateIds = ids.filter(id => counts.get(id) > 1);
  for (const id of duplicateIds) issues.push(`英文标识重复：${id}（${counts.get(id)} 项）`);

  return {
    found: true,
    issues,
    metrics: {
      total: people.length,
      visible,
      hasSearch: Boolean(search),
      searchActive: Boolean(search?.value?.trim()),
      order,
      sortedById: !emptyIds && order.every((id, i) => i === 0 || order[i - 1] <= id),
      ids,
      duplicateIds,
      emptyIds,
      emptyNames,
      smallAliasCount,
      extraAliasCount,
    },
  };
}
