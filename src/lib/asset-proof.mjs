// Validate the public image catalogue without reading or writing files.

function isRelativeFile(path) {
  // Match literal file names, not URLs or percent-encoded path segments.
  if (typeof path !== 'string' || /[\\:%?#\x00-\x1f\x7f]/.test(path)) return false;
  return path.split('/').every(part =>
    part !== '' && part !== '.' && part !== '..' && part === part.trim()
  );
}

function isHttpsLink(value) {
  if (typeof value !== 'string' || /[\\\s\x00-\x1f\x7f]/.test(value)) return false;
  // URL alone normalizes missing slashes and empty userinfo. Check the raw
  // authority first, without ruling out @ in the path or query.
  if (!/^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname !== '' &&
      url.username === '' && url.password === '';
  } catch {
    return false;
  }
}

export function checkPlates(entries, usedPaths) {
  const errors = [];
  if (!Array.isArray(entries)) errors.push('entries must be an array');
  if (!Array.isArray(usedPaths)) errors.push('usedPaths must be an array');
  if (errors.length) return errors;

  const listed = new Set();
  const used = new Set();
  for (const [i, entry] of entries.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`entries[${i}] must be an object`);
      continue;
    }
    const { path, credit, sha256 } = entry;
    const validPath = isRelativeFile(path);
    const label = validPath ? `entries[${i}] (${path})` : `entries[${i}]`;
    if (!validPath) {
      errors.push(`${label}.path must be a relative file path without traversal`);
    } else if (listed.has(path)) {
      errors.push(`${label}: duplicate path`);
    } else {
      listed.add(path);
    }

    for (const field of ['source', 'page']) {
      if (!isHttpsLink(entry[field])) {
        errors.push(`${label}: ${field} must be an HTTPS URL without credentials`);
      }
    }
    if (typeof credit !== 'string' || !credit.trim()) {
      errors.push(`${label}: credit must be a non-empty string`);
    }
    if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(sha256)) {
      errors.push(`${label}: sha256 must contain exactly 64 hexadecimal digits`);
    }
    for (const field of ['width', 'height']) {
      if (!Number.isSafeInteger(entry[field]) || entry[field] <= 0) {
        errors.push(`${label}: ${field} must be a positive safe integer`);
      }
    }
  }

  for (const [i, path] of usedPaths.entries()) {
    if (used.has(path)) continue;
    used.add(path);
    if (!isRelativeFile(path)) {
      errors.push(`usedPaths[${i}] must be a relative file path without traversal`);
    } else if (!listed.has(path)) {
      errors.push(`Missing entry for ${path}`);
    }
  }
  for (const path of listed) {
    if (!used.has(path)) errors.push(`Unused entry for ${path}`);
  }
  return errors;
}
