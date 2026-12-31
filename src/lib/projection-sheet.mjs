const filmName = /^[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*\.mp4$/;
const edition = /^\/openai-a-sonnet-for-another-machine\/(?<english>en\/)?(?<short>short\/)?#(?<anchor>[A-Za-z0-9][A-Za-z0-9_-]*)$/;


/** Resolve a film chapter id and its canonical site route to a sibling offline reader. */
export function readerHref(id, page) {
  const route = typeof page === 'string' && edition.exec(page)?.groups;
  if (!route || typeof id !== 'string' || id === 'reply-resume' || route.anchor !== id) {
    throw new TypeError('Expected a local edition page with the matching chapter anchor');
  }
  // Under file: the site root is not the report directory. Only emit sibling filenames.
  const reader = route.short ? 'sonnet-short' : 'sonnet-reader';
  return `${reader}${route.english ? '-en' : ''}.html#${route.anchor}`;
}

function escapedText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${field} must be a nonempty string`);
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function chapterLinks(chapters, frames) {
  if (!Array.isArray(chapters)) throw new TypeError('chapters must be an array');
  const links = [];
  let cursor = 0;
  for (const { start, end, title, page, id } of chapters) {
    if (start !== cursor || !Number.isSafeInteger(end) || end <= start || end > frames) {
      throw new RangeError('Chapters must be contiguous, nonempty frame ranges starting at zero');
    }
    const href = readerHref(id, page);
    links.push({ start, end, link: `<a href="${href}" dir="auto">${escapedText(title, 'chapter title')}</a>` });
    cursor = end;
  }
  if (cursor !== frames) throw new RangeError('Chapters must cover the entire film');
  return links;
}

function findingLabel(kind) {
  switch (kind) {
    case 'hold':
    case 'long-hold': return 'Long hold';
    case 'audio': return 'Audio';
    case 'dropout': return 'Audio dropout';
    case 'phase': return 'Audio phase';
    case 'blank': return 'Blank frames';
    case 'black': return 'Black frames';
    case 'white': return 'White frames';
    default: throw new TypeError('Unknown observation kind');
  }
}

// Match seek-proof's sample clock. Inverting an exact sample with ceil(ms * fps / 1000)
// can advance it a frame, changing both the seek target and the linked chapter.
function firstFrameAtOrAfter(ms, frames, fps) {
  let low = 0;
  let high = frames;
  while (low < high) {
    const frame = low + Math.floor((high - low) / 2);
    if ((frame * 1000) / fps < ms) low = frame + 1;
    else high = frame;
  }
  return low;
}

function findings(observations, frames, fps) {
  if (!Array.isArray(observations)) throw new TypeError('observations must be an array');
  const duration = (frames * 1000) / fps;
  const rows = [];
  for (const { kind, startMs, endMs } of observations) {
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) ||
        startMs < 0 || endMs <= startMs || endMs > duration) {
      throw new RangeError('Expected a nonempty observation within the film, in milliseconds');
    }
    let start = firstFrameAtOrAfter(startMs, frames, fps);
    const end = firstFrameAtOrAfter(endMs, frames, fps);
    // A brief event entirely between samples still needs a playable target, even at EOF.
    if (start === end) start--;
    rows.push({ start, end, startMs, label: findingLabel(kind) });
  }
  return rows.sort((a, b) => a.start - b.start || a.startMs - b.startMs);
}

function timecode(frame, fps) {
  const seconds = Math.floor(frame / fps);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60, frame % fps]
    .map(n => String(n).padStart(2, '0')).join(':');
}

// The decimal target is in [frame/fps, frame/fps + 1 microsecond). A player
// may quantize the time again; the fragment alone cannot guarantee a decoded frame.
function seekSeconds(frame, fps) {
  const whole = Math.floor(frame / fps);
  const micros = Math.ceil((frame % fps) * 1_000_000 / fps);
  return micros ? `${whole}.${String(micros).padStart(6, '0').replace(/0+$/, '')}` : String(whole);
}

function reviewSections(checks, captionIssues) {
  if (!Array.isArray(captionIssues)) throw new TypeError('captionIssues must be an array');
  if (!checks.length && !captionIssues.length) {
    return `<section>
<h2>Findings (0)</h2>
<p>No observations to review.</p>
</section>`;
  }

  const sections = [];
  if (checks.length) {
    sections.push(`<section>
<h2>Findings (${checks.length})</h2>
<p>Potential issues for review, not confirmed faults.</p>
<ol>${checks.join('\n')}</ol>
</section>`);
  }
  if (captionIssues.length) {
    const messages = Array.from(captionIssues, (issue, index) => {
      const text = escapedText(issue, `captionIssues[${index}]`);
      return `<li dir="auto">${text}</li>`;
    });
    sections.push(`<section>
<h2>Caption issues (${messages.length})</h2>
<ol class="captions">${messages.join('\n')}</ol>
</section>`);
  }
  return sections.join('\n');
}

/**
 * Save the returned HTML beside the film and offline readers. Chapters partition
 * [0, frames) in order; their page fields are site routes, not reader filenames.
 * Observations (hold/long-hold, audio, dropout, phase, blank, black, white) are
 * [startMs, endMs) and may overlap. Each links to its first review frame's scene.
 * captionIssues is an optional array of untimed diagnostic strings, in comparator order.
 */
export function projectionSheet({ title, film, frames, fps = 30, observations, chapters, captionIssues = [] }) {
  const heading = escapedText(title, 'title');
  if (typeof film !== 'string' || !filmName.test(film)) throw new TypeError('Expected a local .mp4 basename');
  if (!Number.isSafeInteger(frames) || frames <= 0) throw new RangeError('Expected a positive safe frame count');
  if (!Number.isInteger(fps) || fps < 1 || fps > 100) {
    throw new RangeError('Two-digit frame timecodes require integer fps from 1 to 100');
  }
  const scenes = chapterLinks(chapters, frames);
  const rows = findings(observations, frames, fps);

  function entry({ start, end }, description) {
    const seek = `<a href="${film}#t=${seekSeconds(start, fps)}">${timecode(start, fps)}</a>`;
    return `<li><span class="range">${seek} – ${timecode(end, fps)}</span><div>${description}</div></li>`;
  }

  let scene = 0;
  const checks = rows.map(row => {
    while (row.start >= scenes[scene].end) scene++;
    return entry(row, `<strong>${row.label}</strong> · ${scenes[scene].link}`);
  });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Projection sheet — ${heading}</title>
<style>
body { max-width: 52rem; margin: auto; padding: clamp(1rem, 4vw, 3rem); color: #242421; font: 1rem/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
header { border-top: 3px solid; }
h1, h2 { font: normal 1.65rem/1.2 Georgia, serif; margin: 1.25em 0 .45em; break-after: avoid; }
h1 { font-size: clamp(2rem, 5vw, 3.25rem); margin-top: .4em; }
p { color: #51534e; font-size: .9em; }
.kicker { font-size: .75em; letter-spacing: .12em; text-transform: uppercase; }
a { color: #235554; text-underline-offset: .18em; }
a:hover, a:focus { text-decoration-thickness: 2px; }
ol { padding: 0; list-style: none; border-bottom: 1px solid #ccc; }
li { display: flex; gap: 1.5em; padding: .7em 0; border-top: 1px solid #ccc; break-inside: avoid; }
li > div { min-width: 0; }
.captions li { display: block; white-space: pre-wrap; }
.range { flex: none; font: .93em/1.65 ui-monospace, monospace; }
@media screen and (max-width: 38rem) { li { display: block; } }
@media print {
  body { padding: 0; font-size: 10pt; }
  body, p, a { color: black; }
  a { text-decoration: none; }
}
</style>
</head>
<body>
<main>
<header>
<p class="kicker">Projection sheet · Internal review</p>
<h1 dir="auto">${heading}</h1>
<p>${film} · ${frames} frames at ${fps} fps · Runtime ${timecode(frames, fps)}</p>
</header>
<p>Start times open the film. Chapter titles open the offline reader at the starting scene.<br>
Timecodes are HH:MM:SS:FF. End times are exclusive.</p>
${reviewSections(checks, captionIssues)}
<section>
<h2>Chapter index (${scenes.length})</h2>
<ol>${scenes.map(item => entry(item, item.link)).join('\n')}</ol>
</section>
</main>
</body>
</html>\n`;
}
