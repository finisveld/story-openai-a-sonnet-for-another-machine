import test from 'node:test';
import assert from 'node:assert/strict';
import { dwellMs, finalReadMs, flowPace, paceBreakdown } from './reading-pace.mjs';

const sevenWords = 'We have one more stop before home';
const sixHan = '我们马上回家';

test('empty and whitespace-only shots need no dwell', () => {
  for (const text of ['', '  \t', '\u3000\r\n \n\u00a0']) {
    assert.equal(dwellMs(text, 'en'), 0);
    assert.equal(dwellMs(text, 'zh-Hans'), 0);
  }
});

test('apply the floor and ceiling once per shot and round to milliseconds', () => {
  assert.equal(dwellMs('好', 'zh-Hans'), 900);
  assert.equal(dwellMs('We go home', 'en'), 900);
  assert.equal(dwellMs('We go home now', 'en'), 1143);
  assert.equal(dwellMs('字'.repeat(95), 'zh-Hans'), 15833);
  assert.equal(dwellMs('字'.repeat(1000), 'zh-Hans'), 16000);
  assert.equal(dwellMs('go '.repeat(100), 'en'), 16000);
});

test('script, not the language label or spaces, sets the prose rate', () => {
  for (const language of ['en', 'zh-Hans']) {
    assert.equal(dwellMs(sevenWords, language), 2000);
    assert.equal(dwellMs(sixHan, language), 1000);
    assert.equal(dwellMs('We all say我们马上回家and wave to Mom', language), 3000);
    assert.equal(dwellMs('甲乙丙丁戊𠀀', language), 1000);
  }
});

test('internal periods, apostrophes and hyphens do not split words', () => {
  assert.equal(dwellMs('Dr. Lee left the U.S. at noon', 'en'), 2000);
  assert.equal(dwellMs('Try e.g. tea at five p.m. today', 'en'), 2000);
  assert.equal(dwellMs("I'm sure we’re on-time for today's show", 'en'), 2000);
});

test('numbers have reading weight but no internal breaths', () => {
  // Each number here takes two English words, except the three-field clock.
  assert.equal(dwellMs(`3.14 ${sevenWords}`, 'en'), 2571);
  assert.equal(dwellMs(`${sevenWords} 1,234`, 'en'), 2571);
  assert.equal(dwellMs(`${sevenWords} 5%`, 'en'), 2571);
  assert.equal(dwellMs(`${sevenWords} 12:30`, 'en'), 2571);
  assert.equal(dwellMs(`${sevenWords} 12:30:45`, 'en'), 2857);
  // Four digits plus one field boundary take five Han beats.
  assert.equal(dwellMs(`${sixHan}１２：３０`, 'zh-Hans'), 1833);
  assert.equal(dwellMs(`${sixHan}12:30`, 'en'), 1571);
});

test('list labels are short visual cues and long identifiers are capped', () => {
  assert.equal(dwellMs('1. We have one\n2) more stop before home', 'en'), 2360);
  assert.equal(dwellMs('一、我们马上\n（2）回家', 'zh-Hans'), 1360);
  assert.equal(dwellMs(`No. 123456789-987654321 ${sevenWords}`, 'en'), 3143);
});

test('separate breaths add, but only the strongest pause in a cluster counts', () => {
  assert.equal(dwellMs('甲，乙、丙；丁：戊—己。', 'zh-Hans'), 2120);
  assert.equal(dwellMs(`${sevenWords}?!`, 'en'), 2280);
  assert.equal(dwellMs(`${sevenWords}${'!? '.repeat(100)}`, 'en'), 2280);
  assert.equal(dwellMs(`${sevenWords}.........`, 'en'), 2360);
  assert.equal(dwellMs(`${sixHan}……`, 'zh-Hans'), 1360);
});

test('quotes frame speech without adding a second stop after punctuation', () => {
  assert.equal(dwellMs(`"${sevenWords}"`, 'en'), 2120);
  assert.equal(dwellMs(`「${sixHan}」`, 'zh-Hans'), 1120);
  assert.equal(dwellMs(`“${sixHan}！”`, 'zh-Hans'), 1340);
});

test('trim margins, distinguish a wide gap, line break and paragraph break', () => {
  assert.equal(dwellMs(`\n   ${sixHan}\t\n`, 'zh-Hans'), 1000);
  for (const gap of ['  ', '\t', '\u3000', ' '.repeat(100)]) {
    assert.equal(dwellMs(`我们${gap}马上回家`, 'zh-Hans'), 1120);
  }
  for (const gap of ['\n', '\r', '\r\n', ' \n   ']) {
    assert.equal(dwellMs(`我们${gap}马上回家`, 'zh-Hans'), 1200);
  }
  assert.equal(dwellMs('我们\n \t\n\n\n马上回家', 'zh-Hans'), 1420);
});

test('a bilingual shot combines spoken content, breaths and a line change', () => {
  // Five words + two clock fields = 2000 ms; five Han = 833.33 ms.
  // Pauses: comma 120, stop 280, newline 200, colon 200, stop 280.
  const text = 'Dr. Lee said, “Meet at 12:30.”\n他说：“中午见！”';
  assert.equal(dwellMs(text, 'en'), 3913);
  assert.deepEqual(flowPace(text, 'en', 300, 900), { holdMs: 0, travelMs: 3913 });
});

const seventyWords = Array(10).fill(sevenWords).join(' ');

test('final reading skips blanks and applies the static floor only once', () => {
  assert.equal(finalReadMs('', 'en'), 0);
  assert.equal(finalReadMs('\u3000\r\n \t', 'zh-Hans'), 0);
  assert.equal(finalReadMs('好', 'zh-Hans'), 900);
  assert.equal(finalReadMs('Go!', 'en'), 900);
  assert.equal(finalReadMs('我们\n回家了', 'zh-Hans'), 1033); // 5 Han + 200 ms
});

test('final reading continues past the static ceiling on a single line', () => {
  for (const [count, expected] of [[93, 15500], [96, 16000], [97, 16167]]) {
    const text = '字'.repeat(count);
    assert.equal(finalReadMs(text, 'zh-Hans'), expected);
    assert.equal(dwellMs(text, 'zh-Hans'), Math.min(expected, 16000));
  }
  assert.equal(finalReadMs(seventyWords, 'en'), 20000);
  assert.equal(dwellMs(seventyWords, 'en'), 16000);
});

test('text-led flow and final reading agree across lines, including a partial hold', () => {
  const text = `${'字'.repeat(93)}\r\nDr. Lee said, “Meet at 12:30.”\r\n \r\n${sixHan}！`;
  // 99 Han = 16500 ms. Breaks (200 + 420) and breaths (120 + 280 + 280)
  // bring this to 17800 ms. Add five words and a clock (two words or five Han).
  for (const [language, expected] of [['en', 19800], ['zh-Hans', 20062]]) {
    const finalMs = finalReadMs(text, language);
    assert.equal(finalMs, expected);
    assert.equal(dwellMs(text, language), 16000);
    for (const distance of [1000, 40]) {
      const { holdMs, travelMs } = flowPace(text, language, distance, 1000);
      assert.equal(holdMs + travelMs, finalMs);
    }
  }
});

test('flow counts every word on a long line without changing static dwell', () => {
  // 60 / 3.5 s rounds to 17143 ms. Another ten words bring it to 20 s.
  const sixtyWords = 'go '.repeat(60);
  assert.equal(dwellMs(sixtyWords, 'en'), 16000);
  assert.deepEqual(flowPace(sixtyWords, 'en', 900, 900), { holdMs: 0, travelMs: 17143 });
  assert.deepEqual(flowPace(seventyWords, 'en', 900, 900), { holdMs: 0, travelMs: 20000 });
});

test('flow counts mixed scripts and line breaks beyond the static ceiling', () => {
  // 70 words + 6 Han + a line break + 7 words = 20000 + 1000 + 200 + 2000.
  const mixed = `${seventyWords}${sixHan}\n${sevenWords}`;
  assert.equal(dwellMs(mixed, 'zh-Hans'), 16000);
  assert.deepEqual(flowPace(mixed, 'zh-Hans', 1500, 1000), { holdMs: 0, travelMs: 23200 });
  // A longer move dominates even this much text; it is not an extra delay.
  assert.deepEqual(flowPace(mixed, 'zh-Hans', 6000, 1000), { holdMs: 0, travelMs: 27000 });
});

test('short runs share a floor without stopping at paragraph starts', () => {
  // At 1/5 screen, motion needs 900 ms. Even four words take only 1143 ms.
  for (const text of ['Go now!', 'We go home now', '“Yes?!”', sixHan]) {
    assert.deepEqual(flowPace(text, 'en', 180, 900), { holdMs: 0, travelMs: 1400 });
  }
  assert.deepEqual(flowPace(' \n ', 'en', 0, 900), { holdMs: 0, travelMs: 1400 });
  assert.deepEqual(flowPace(sevenWords, 'en', 0, 900), { holdMs: 0, travelMs: 2000 });
});

test('motion respects the floor crossover, subpixels and viewport scaling', () => {
  // At 900 px per screen, each pixel needs at least 5 ms.
  for (const [distance, travelMs] of [[280, 1400], [280.05, 1401], [450, 2250], [900, 4500]]) {
    assert.deepEqual(flowPace('Go', 'en', distance, 900), { holdMs: 0, travelMs });
  }
  assert.deepEqual(flowPace('Go', 'en', 450, 450), { holdMs: 0, travelMs: 4500 });
});

test('a near-still long read borrows at most one breath without padding', () => {
  for (const [distance, holdMs] of [[0, 420], [40, 210], [79, 5], [80, 0], [81, 0]]) {
    assert.deepEqual(flowPace(seventyWords, 'en', distance, 1000), {
      holdMs, travelMs: 20000 - holdMs,
    });
  }
  // Only the part above two screens of reading (54 Han) can become a hold.
  assert.deepEqual(flowPace('字'.repeat(54), 'zh-Hans', 0, 900), { holdMs: 0, travelMs: 9000 });
  assert.deepEqual(flowPace('字'.repeat(55), 'zh-Hans', 0, 900), { holdMs: 167, travelMs: 9000 });
});

test('invalid geometry cannot produce a negative or non-finite duration', () => {
  for (const [distance, height] of [[-1, 900], [0, 0], [20, -1], [NaN, 900], [20, Infinity]]) {
    assert.throws(() => flowPace('Go', 'en', distance, height), RangeError);
  }
});

// Anchor the report to an independent total, then compare the non-reporting paths.
function checkBreakdown(text, language, expectedMs) {
  const report = paceBreakdown(text, language);
  assert.equal(report.readMs, expectedMs);
  assert.equal(report.lines.reduce((sum, row) => sum + row.ms, 0), expectedMs);
  assert.equal(report.finalMs, finalReadMs(text, language));
  assert.equal(report.dwellMs, dwellMs(text, language));
  for (const [distance, motionMs] of [[40, 180], [1000, 4500]]) {
    const { holdMs, travelMs } = flowPace(text, language, distance, 1000);
    assert.equal(holdMs + travelMs, Math.max(1400, motionMs, expectedMs));
  }
  return report;
}

test('breakdown distinguishes blank input, silent symbols and a single breath', () => {
  for (const text of ['', ' \t\r\n\u3000\n']) {
    assert.deepEqual(checkBreakdown(text, 'zh-Hans', 0), {
      readMs: 0, finalMs: 0, dwellMs: 0, lines: [],
    });
  }
  // Nonblank input still receives the static floor even if no token costs time.
  const silent = checkBreakdown('///', 'en', 0);
  assert.equal(silent.lines.length, 1);
  assert.equal(silent.finalMs, 900);
  assert.equal(silent.dwellMs, 900);
  const punctuation = checkBreakdown('...?!', 'en', 360);
  assert.equal(punctuation.lines[0].pauseMs, 360);
  assert.equal(punctuation.finalMs, 900);
  assert.equal(checkBreakdown('好', 'zh-Hans', 167).dwellMs, 900);
});

test('mixed report contains only numeric statistics, with no double-counted subsets', () => {
  const text = '1. Dr. Lee说：“U.S. １２：３０，5%！”';
  // One label, one Han, three words, and 600 ms of clustered punctuation.
  // Clock and percent cost four English words or seven Han beats in total.
  for (const [language, ms, numberMs, clockMs] of [
    ['en', 2847, 1143, 571],
    ['zh-Hans', 2870, 1167, 833],
  ]) {
    assert.deepEqual(checkBreakdown(text, language, ms), {
      readMs: ms, finalMs: ms, dwellMs: ms,
      lines: [{
        line: 1, han: 1, words: 3, abbreviations: 2, numbers: 2, clocks: 1,
        hanMs: 167, wordMs: 857, numberMs, clockMs, labelMs: 80, pauseMs: 600, breakMs: 0, ms,
      }],
    });
  }
});

test('URL-like punctuation retains the original word and breath boundaries', () => {
  // Six words, two one-digit numbers, a colon, two periods and a question mark.
  const { lines: [row] } = checkBreakdown('https://example.org/path?q=7&n=2.', 'en', 3326);
  assert.equal(row.words, 6);
  assert.equal(row.abbreviations, 0);
  assert.equal(row.numbers, 2);
  assert.equal(row.clocks, 0);
  assert.equal(row.pauseMs, 1040);
});

test('list labels skip numeric speech, but decimals, thousands and clocks do not', () => {
  const { lines } = checkBreakdown('1. 3.14\n2) 1,234\n（3） 12:30:45', 'en', 2640);
  // Seven spoken units + three 80 ms labels + two 200 ms breaks.
  assert.deepEqual(lines.map(row => [row.labelMs, row.numbers, row.clocks, row.pauseMs]), [
    [80, 1, 0, 0], [80, 1, 0, 0], [80, 1, 1, 0],
  ]);
});

test('physical line numbers survive blank runs and row rounding never drifts', () => {
  const text = '  \r\n1. 甲\r\n2) 乙\n\t\n\n（3）丙\u2028四、丁\n ';
  // Four Han + four labels + 820 ms of breaks = 1806.67 ms, not 1808.
  const { lines } = checkBreakdown(text, 'zh-Hans', 1807);
  assert.deepEqual(lines.map(row => [row.line, row.breakMs, row.ms]), [
    [2, 0, 247], [3, 200, 446], [6, 420, 667], [7, 200, 447],
  ]);
});

test('a very long speech is fully reported, including rows past the dwell cap', () => {
  const report = checkBreakdown(`${'go '.repeat(7000)}\n${sixHan}`, 'en', 2001200);
  assert.equal(report.finalMs, 2001200);
  assert.equal(report.dwellMs, 16000);
  assert.deepEqual(report.lines.map(row => [row.words, row.han, row.ms]), [
    [7000, 0, 2000000], [0, 6, 1200],
  ]);
});
