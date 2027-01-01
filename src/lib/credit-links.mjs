function validHref(href) {
  if (typeof href !== 'string') return false;
  // URL parsing can silently strip controls, repair slashes and drop empty userinfo.
  if (/[\s\p{Cc}\p{Cf}\p{Cs}\\]|%(?![0-9a-f]{2})/iu.test(href)) return false;
  const authority = /^https:\/\/([^/?#]+)/i.exec(href)?.[1];
  if (!authority || authority.includes('@')) return false;
  try {
    return new URL(href).hostname !== '';
  } catch {
    return false;
  }
}

/**
 * Compare one language's prefiltered external credits. Only text is normalized.
 * @param {Array<{href: string, text: string}>} web Reference credits.
 * @param {Array<{href: string, text: string}>} offline Packaged credits.
 * @returns {Array<{type: 'invalid-list' | 'no-credits', side: string} |
 *   {type: 'invalid-row', side: string, index: number, fields: string[]} |
 *   {type: 'missing' | 'extra', href: string, text: string, count: number}>}
 * Each side must be a nonempty array. Indices are zero-based. Invalid rows
 * are excluded from counts. Missing and extra are relative to the web copy.
 */
export function reviewCredits(web, offline) {
  const issues = [];
  const balances = new Map();

  function collect(rows, side, delta) {
    if (!Array.isArray(rows)) {
      issues.push({ type: 'invalid-list', side });
      return;
    }
    if (!rows.length) issues.push({ type: 'no-credits', side });
    for (let index = 0; index < rows.length; index++) {
      const row = Object.hasOwn(rows, index) ? rows[index] : null;
      const { href, text } = row && typeof row === 'object' && !Array.isArray(row) ? row : {};
      const label = typeof text === 'string'
        ? text.normalize('NFC').replace(/[\s\u0085]+/g, ' ').trim() : '';
      const fields = [];
      if (!validHref(href)) fields.push('href');
      if (!label) fields.push('text');
      if (fields.length) {
        issues.push({ type: 'invalid-row', side, index, fields });
        continue;
      }

      // A tuple key keeps the exact href paired with its label, even for duplicates.
      const key = JSON.stringify([href, label]);
      const entry = balances.get(key) ?? { href, text: label, count: 0 };
      entry.count += delta;
      balances.set(key, entry);
    }
  }

  collect(web, 'web', 1);
  collect(offline, 'offline', -1);
  for (const { href, text, count } of balances.values()) {
    if (count === 0) continue;
    issues.push({ type: count > 0 ? 'missing' : 'extra', href, text, count: Math.abs(count) });
  }
  return issues;
}
