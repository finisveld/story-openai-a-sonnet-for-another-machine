// Editorial dwell times for typographic film, after entering a shot.

const HAN_MS = 1000 / 6;
const WORD_MS = 1000 / 3.5;
const MIN_READ_MS = 900;
const MAX_DWELL_MS = 16000;
const PARAGRAPH_BREAK_MS = 420;
const MIN_FLOW_MS = 1400;
const MS_PER_SCREEN = 4500;
const NEAR_STILL_SCREENS = 0.08;
const LONG_READ_MS = 2 * MS_PER_SCREEN;

// Only discount labels at line starts. In particular, keep the first digit of 3.14.
const LIST_LABEL = /^(?:[(（]?(?:\p{Nd}{1,3}|[一二三四五六七八九十]{1,3})[.．)）、](?!\p{Nd})|[a-z][.)](?=\s))\s*/iu;

// Recognize internal punctuation before looking for breaths. Each unlabelled
// alternative is one spoken word, including dotted initials and contractions.
const TOKENS = new RegExp([
  /(?<han>\p{Script=Han})/u,
  /(?<number>\p{Nd}+(?:[.．:：/-]\p{Nd}+|[,，]\p{Nd}{3}(?!\p{Nd}))*[%％]?)/u,
  /(?:[a-z]\.)+[a-z](?![a-z])\.?/,
  /(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|fig|vol|ph\.d)\./,
  /no\.(?=\s*\p{Nd})/u,
  /\p{Script=Latin}[\p{Script=Latin}\p{M}]*(?:['’‑-][\p{Script=Latin}\p{M}]+)*/u,
  /(?<gap>\s+|\.{2,}|--+|.)/,
].map(pattern => pattern.source).join('|'), 'giu');

function numberMs(token, language) {
  // Thousands separators are silent. Clock/decimal fields and percent signs
  // add a unit in Chinese or set a minimum word count in English. Cap IDs.
  const digits = token.match(/\p{Nd}/gu).length;
  const extra = token.split(/[.．:：/%％-]/u).length - 1;
  if (language === 'zh-Hans') return Math.min(6, digits + extra) * HAN_MS;
  return Math.min(3, Math.max(1 + extra, Math.ceil(digits / 2))) * WORD_MS;
}

function pauseMs(gap) {
  if (gap === '…' || gap.startsWith('..')) return 360;
  if (/[.。．!?！？]/.test(gap)) return 280;
  if (/[;；:：—–]/.test(gap) || gap.startsWith('--')) return 200;
  if (/[,，、\t\u3000]|\s{2}/.test(gap)) return 120;
  if (/["'“”‘’「」『』《》]/.test(gap)) return 60;
  return 0;
}

function lineMs(line, language, limitMs, stats) {
  const label = LIST_LABEL.exec(line);
  let ms = label ? 80 : 0;
  if (stats) stats.labelMs = ms;
  let breath = 0;
  for (const match of line.slice(label ? label[0].length : 0).matchAll(TOKENS)) {
    const { han, number, gap } = match.groups;
    if (gap) {
      // A cluster such as ?!” is one boundary, not three pauses.
      breath = Math.max(breath, pauseMs(gap));
      continue;
    }
    ms += breath;
    if (stats) stats.pauseMs += breath;
    breath = 0;
    if (han) {
      ms += HAN_MS;
      if (stats) stats.han++;
    } else if (number) {
      const cost = numberMs(number, language);
      ms += cost;
      if (stats) {
        stats.numbers++;
        stats.numberMs += cost;
        if (/[:：]/.test(number)) {
          stats.clocks++;
          stats.clockMs += cost;
        }
      }
    } else {
      ms += WORD_MS;
      if (stats) {
        stats.words++;
        // Only the abbreviation alternatives can contain a period in a word.
        if (match[0].includes('.')) stats.abbreviations++;
      }
    }
    if (ms >= limitMs) return limitMs;
  }
  if (stats) stats.pauseMs += breath;
  return ms + breath;
}

// Script sets the rate; language ('en' or 'zh-Hans') voices numbers.
// Only dwellMs may stop counting early, both within and across lines.
function readingMs(text, language, { minimumMs = 0, limitMs = Infinity, report } = {}) {
  if (!text.trim()) return 0;

  let ms = 0;
  let lineBreak = 0;
  const rows = text.split(/\r\n|[\r\n\u2028\u2029]/);
  for (let i = 0; i < rows.length; i++) {
    const line = rows[i].trim();
    if (!line) {
      // Ignore margins and collapse internal blank runs into one break.
      if (lineBreak) lineBreak = PARAGRAPH_BREAK_MS;
      continue;
    }
    const stats = report && {
      line: i + 1, han: 0, words: 0, abbreviations: 0, numbers: 0, clocks: 0,
      numberMs: 0, clockMs: 0, pauseMs: 0, breakMs: lineBreak,
    };
    ms += lineBreak + lineMs(line, language, limitMs, stats);
    if (ms >= limitMs) return limitMs;
    if (stats) {
      // Difference rounded endpoints so the rows add up without rounding drift.
      const endMs = Math.round(ms);
      stats.ms = endMs - report.readMs;
      report.readMs = endMs;
      stats.hanMs = Math.round(stats.han * HAN_MS);
      stats.wordMs = Math.round(stats.words * WORD_MS);
      stats.numberMs = Math.round(stats.numberMs);
      stats.clockMs = Math.round(stats.clockMs);
      report.lines.push(stats);
    }
    lineBreak = 200;
  }
  // Round once, not per word or line.
  return Math.max(minimumMs, Math.round(ms));
}

/** Static shots have a bounded dwell; blank shots need none. */
export function dwellMs(text, language) {
  return readingMs(text, language, { minimumMs: MIN_READ_MS, limitMs: MAX_DWELL_MS });
}

/** Give the last paragraph its full reading time before the next visual. */
export function finalReadMs(text, language) {
  return readingMs(text, language, { minimumMs: MIN_READ_MS });
}

/**
 * One pass, no source text. Each nonblank row uses its 1-based source line.
 * ms includes the preceding breakMs, list labelMs and clustered pauseMs.
 * Abbreviations are included in words; colon-delimited numbers (clocks) and
 * clockMs are subsets of numbers and numberMs. Component times are rounded
 * for display; only the sum of row ms is guaranteed to equal readMs.
 */
export function paceBreakdown(text, language) {
  const report = { readMs: 0, finalMs: 0, dwellMs: 0, lines: [] };
  report.finalMs = readingMs(text, language, { minimumMs: MIN_READ_MS, report });
  report.dwellMs = Math.min(MAX_DWELL_MS, report.finalMs);
  return report;
}

/** Time a continuous move between paragraph starts, measured in pixels. */
export function flowPace(text, language, distance, viewportHeight) {
  if (!Number.isFinite(distance) || distance < 0 ||
      !Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    throw new RangeError('Expected finite distance >= 0 and viewportHeight > 0');
  }

  // Reading and scrolling overlap. A common floor steadies runs of short lines;
  // round travel up so even fractional pixels respect the screen speed limit.
  const textMs = readingMs(text, language);
  const motionMs = Math.ceil(distance * MS_PER_SCREEN / viewportHeight);
  const totalMs = Math.max(MIN_FLOW_MS, textMs, motionMs);

  // Only nearly stationary reads longer than two screens get a breath.
  // Borrow it from excess reading time and taper it to zero at the boundary.
  const screens = distance / viewportHeight;
  let holdMs = 0;
  if (screens < NEAR_STILL_SCREENS && textMs > LONG_READ_MS) {
    const breath = Math.min(PARAGRAPH_BREAK_MS, textMs - LONG_READ_MS);
    holdMs = Math.round(breath * (1 - screens / NEAR_STILL_SCREENS));
  }
  return { holdMs, travelMs: totalMs - holdMs };
}

// The text belongs to the open sheet. Keep every downstream beat on its original clock.
export function timeLetter(stops){
  let arrival=0;
  for(let i=0;i+1<stops.length;i++){
    const closed=stops[i],open=stops[i+1];
    const end=arrival+closed.holdMs+closed.travelMs;
    if(closed.action==='sealed-letter'&&open.action==='paper-letter'&&closed.holdMs>3000&&closed.travelMs>0){
      const holdMs=950;
      const travelMs=Math.max(closed.travelMs,Math.min(4650,closed.travelMs+0.27*closed.holdMs));
      const readMs=(end+open.holdMs)-(arrival+holdMs+travelMs);
      const result=stops.slice();
      result[i]={...closed,holdMs,travelMs};
      // Guide the eye down the sheet, then leave the original travel
      // interval for the close-up on the address and the lake crossing.
      const next=stops[i+2];
      const midway=Math.round((open.y+next?.y)/2);
      if(next?.action==='class-start' && midway>open.y && midway<next.y &&
        readMs>3500 && open.travelMs>0){
        result[i+1]={...open,holdMs:1100,travelMs:readMs-1100};
        result.splice(i+2,0,{y:midway,action:'address-ink',holdMs:0,travelMs:open.travelMs});
      }else result[i+1]={...open,holdMs:readMs};
      return result;
    }
    arrival=end;
  }
  return stops;
}
