// Validate the range CLI and preserve the absolute studio clock for finishing.
export class CutError extends Error {}

function requireCut(ok, message) {
  if (!ok) throw new CutError(message);
}

function validId(id) {
  return typeof id === 'string' && id.length <= 64 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id);
}

export function parseArgs(args) {
  const [lang, from, to, count] = args;
  requireCut(args.length === 4 && (lang === 'zh' || lang === 'en') && validId(from) && validId(to)
    && typeof count === 'string' && /^(?:[1-9]|[12][0-9]|3[0-2])$/.test(count),
    'Usage: node scripts/record-chapter.mjs <zh|en> <from> <to> <workers:1-32>');
  return {
    lang, from, to, workers: Number(count),
    file: lang === 'zh' ? 'sonnet-reader.html' : 'sonnet-reader-en.html',
    indexName: `cut-${lang}-${from}-${to}.json`,
  };
}

// Only these fields cross the studio/index boundary. None are relative to the cut.
export function timingOf(raw) {
  const {durationMs, epoch, marks, titles, events, holds} = raw ?? {};
  requireCut(Number.isFinite(durationMs) && durationMs > 0 && durationMs <= 86_400_000
    && Number.isFinite(epoch) && Array.isArray(marks) && marks.length > 0
    && titles && typeof titles === 'object' && !Array.isArray(titles)
    && Array.isArray(events) && Array.isArray(holds), 'Invalid reader timing (maximum 24 hours)');
  const seen = new Set();
  let last = 0;
  const chapters = marks.map(mark => {
    const {id, ms} = mark ?? {};
    requireCut(validId(id) && !seen.has(id) && Number.isFinite(ms) && ms >= last && ms <= durationMs,
      'Invalid reader chapter marks');
    requireCut(Object.hasOwn(titles, id) && typeof titles[id] === 'string' && titles[id].trim(),
      'Missing local chapter title');
    seen.add(id);
    last = ms;
    return {id, ms};
  });
  let previous = -Infinity;
  return {
    durationMs, epoch, marks: chapters,
    titles: Object.fromEntries(chapters.map(({id}) => [id, titles[id]])),
    events: events.map(event => {
      const {second, text} = event ?? {};
      requireCut(Number.isFinite(second) && typeof text === 'string', 'Invalid reader event');
      return {second, text}; // seconds relative to the original epoch
    }),
    holds: holds.map(hold => {
      const {start, end} = hold ?? {};
      requireCut(Number.isFinite(start) && Number.isFinite(end) && start >= previous && end >= start,
        'Invalid static holds');
      previous = end;
      return {start, end};
    }),
  };
}
