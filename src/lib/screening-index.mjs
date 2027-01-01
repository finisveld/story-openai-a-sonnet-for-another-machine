const stemName = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/;
const readerLink = /^sonnet-(?:reader|short)(?:-en)?\.html#[A-Za-z0-9][A-Za-z0-9_-]*$/;

const labels = {
  zh: {
    language: '中文', film: '电影 MP4', pending: '电影未就绪',
    sheet: '审片单', missing: '暂无审片单', reader: '网页读本',
  },
  en: {
    language: 'English', film: 'Film MP4', pending: 'Film not ready',
    sheet: 'Review sheet', missing: 'No review sheet', reader: 'Web reader',
  },
};

function requireRecord(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${field} must be an object`);
  }
}

function escapeText(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function timecode(frames) {
  const seconds = Math.floor(frames / 30);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60, frames % 30]
    .map(part => String(part).padStart(2, '0')).join(':');
}

function edition(item, lang, index, prepared) {
  const field = `rows[${index}].${lang}`;
  requireRecord(item, field);
  const { title, stem, frames, ready, review, reader } = item;
  if (typeof title !== 'string' || !title.trim()) throw new TypeError(`${field}.title must be nonempty text`);
  if (typeof stem !== 'string' || !stemName.test(stem)) throw new TypeError(`${field}.stem must be a local hyphenated name`);
  if (!Number.isSafeInteger(frames) || frames <= 0) throw new RangeError(`${field}.frames must be a positive safe integer`);
  if (typeof ready !== 'boolean' || typeof review !== 'boolean') {
    throw new TypeError(`${field}.ready and review must be booleans`);
  }
  if (typeof reader !== 'string' || !readerLink.test(reader)) {
    throw new TypeError(`${field}.reader must be a local reader filename with a scene anchor`);
  }

  const text = labels[lang];
  const id = `${lang}-${index + 1}`;
  return `<section lang="${lang}" aria-labelledby="${id}">
<p class="meta"><span>${text.language}</span><span class="tc">${timecode(frames)}</span></p>
<h2 id="${id}" dir="auto">${escapeText(title)}</h2>
<p class="links">
${ready ? `<a href="${stem}.mp4">${text.film}</a>` : `<span>${text.pending}</span>`}
${review ? `<a href="${stem}.review.html">${text.sheet}</a>` : `<span>${text.missing}</span>`}
<a href="${prepared ? '../.web-film/editions/' : ''}${reader}">${text.reader}</a>
</p>
</section>`;
}

/**
 * Save as UTF-8 beside the films, review sheets and offline readers. Keep the supplied
 * pair order; ready and review describe independent files, not an approval status.
 */
export function screeningIndex(rows, {prepared=false}={}) {
  if (!Array.isArray(rows)) throw new TypeError('rows must be an array');
  const pairs = [];
  for (const [index, row] of rows.entries()) {
    requireRecord(row, `rows[${index}]`);
    pairs.push(`<li>
<span class="number" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
${edition(row.zh, 'zh', index, prepared)}
${edition(row.en, 'en', index, prepared)}
</li>`);
  }

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>预发布放映总目 · Screening index</title>
<style>
body { margin: auto; max-width: 66rem; padding: clamp(1rem, 4vw, 3.5rem); background: #fffefa; color: #24221f; font: 1rem/1.6 system-ui, sans-serif; overflow-wrap: anywhere; }
h1, h2, p, ol { margin: 0; }
h1, h2 { font: normal 1.4rem/1.4 Georgia, 'Songti SC', SimSun, serif; }
h1 { font-size: clamp(1.75rem, 4vw, 2.6rem); }
h1 small { display: inline-block; font-size: .55em; }
header { border-bottom: 2px solid; padding-bottom: 1.25rem; }
.heading { display: flex; align-items: center; gap: .8rem; }
.seal { writing-mode: vertical-rl; flex: none; border: 1px solid; padding: .3em; color: #af3524; font: .8rem/1 serif; letter-spacing: .12em; }
.key, .meta, .number, .links span { color: #625e57; }
.key, .meta { font-size: .875rem; }
.key { margin-top: .7rem; }
ol { list-style: none; padding: 0; }
li { display: grid; grid-template-columns: 2rem repeat(2, minmax(0, 1fr)); gap: 2rem; padding: 1.6rem 0; border-bottom: 1px solid #ccc8bf; break-inside: avoid; }
.number, .tc { font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums; }
section { display: flex; flex-direction: column; min-width: 0; }
.meta, .links { display: flex; flex-wrap: wrap; gap: .35rem 1.2rem; }
.meta { justify-content: space-between; }
h2 { margin: .45rem 0 1rem; }
.links { margin-top: auto; font-size: .94rem; }
a { color: inherit; text-underline-offset: .22em; }
a:hover, a:focus-visible { text-decoration-thickness: 2px; }
@media (max-width: 46rem) {
  li { grid-template-columns: 1.5rem minmax(0, 1fr); gap: 1.25rem .75rem; }
  section { grid-column: 2; }
  h1 small { display: block; }
}
@media print {
  body { padding: 0; background: white; font-size: 10pt; }
}
</style>
</head>
<body>
<main>
<header>
<div class="heading"><span class="seal">内部</span><h1>预发布放映总目 <small lang="en">Screening index</small></h1></div>
<p class="key">30 fps · 时:分:秒:帧 · HH:MM:SS:FF</p>
</header>
${pairs.length ? `<ol>${pairs.join('\n')}</ol>` : '<p>暂无条目 · <span lang="en">No entries yet</span></p>'}
</main>
</body>
</html>\n`;
}
