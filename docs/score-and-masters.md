# Score and masters

Manual reading, director playback and the four narration-free mixes share paragraph IDs. Each language uses its own schedule. The short cut has a separate wedding entrance. Film inserts the series opener after the newspaper turns. The web goes directly to the title.

## Cue direction

| Scene | Sound | Edit |
| --- | --- | --- |
| Turing's reply | Paper and room tone | No opening voice. Hold the reply before the opener and return to paper for the title. |
| Engineering | Short, regular pulses | Carry the signal into the postal route and reprise it when the task returns. |
| Letter writing | Pen on paper, then low instruments | Keep the opening seconds close. Let instruments take over during the long letter. |
| Two voices, names and paintings | Phrases answer across silence | Preserve the order of the voices and the second entrance. |
| School | Plucked strings and woodwinds | Return for poems and visitors, then withdraw during the fever. |
| Failure and waiting | Night ambience, decay and silence | Deliver nine messages in real time over three minutes. New arrivals never restart the music. |
| Lake wedding | Water into strings | Play once. The long cut has two entry points. The short cut enters with the year on the lake. |
| Who is still reading | Paper returns, closing music enters over credits | Leave the final newspaper audible. |

Sound generated original instrumentals and ambience for this production. The reading theme is `public/press/reading.mp3`. Ten further cues live in `public/openai-a-sonnet-for-another-machine/score/`. These cues are editorial accompaniment. Never present them as original recordings made by the machines in the experiment. Insert the series sound with the sibling intro film.

## Review four mixes

Web MP3s suffice for local mixing. Only remastering requires the private WAVs and `node scripts/master-score.mjs`. Exclude source recordings, continuation data and working mixes from web, public code and reading packages.

```powershell
yarn build
yarn preflight
yarn score
```

- `src/lib/score.mjs` controls cue selection, gain, loops and 2.4-second crossfades. The first gesture unlocks blocked audio. Page turns preserve mute.
- Under `.renders/score/` check `sonnet-reader.m4a`, `sonnet-reader-en.m4a`, `sonnet-short.m4a` and `sonnet-short-en.m4a`. Matching JSON reports peaks, RMS, clipping and low-level intervals of at least two seconds, including intentional pauses and silence.
- After both shorts run `node scripts/check-mix.mjs`. It checks eleven loop seams and compares 24 ten-second windows across four mixes and two films with pre-encoding samples. Review `.renders/score/audit.json` and listen to the full mixes.

## Local export

Use Chrome, FFmpeg, ffprobe and the sibling intro. Keep the 1280 × 720 layout and capture HD at 1.5× for 1920 × 1080 at 30 fps.

```powershell
$env:SONNET_HD='1'
yarn film
node scripts/check-mix.mjs
node scripts/feature.mjs zh plan
node scripts/feature.mjs en plan
```

`yarn preflight` checks the static tree, four chapter sets and hosted and offline bookmarks. It uses built pages and expected URLs locally, recording anchors and timecodes in `.renders/preflight.json`. Individual reels use pre-intro positions. Use master records for final frame numbers.

- `node scripts/feature.mjs zh 1 4` records chapter 1 with four local workers. Choose chapters 1–9. Only chapter one inserts the opener.
- `node scripts/feature.mjs zh all 4` records and assembles all nine. Substitute `en` for English. Keep offline pages, scripts and assets stable. Reruns detect completed segments.
- `node scripts/feature.mjs zh join` repeats assembly only. Keep original segments and indexes. Use original pictures and continuous music. Insert the opener once. Give nine messages priority over overlapping chapter titles.
- Keep masters, captions, schedules and seam reports in `.renders/`. The kit contains only four linked files, sources and font licensing.

Run `./scripts/record-editions.ps1 -Workers 4` in PowerShell for both languages, starting with chapters one, four and seven. Use `-ContinueAfterChineseOpening` if the current Chinese opening is complete or `-ContinueAfterOpenings` after both. Create an empty `.renders/pause-after-chapter` to stop after the current chapter and remove the marker before resuming. Segments persist and ffprobe checks each on restart.

## Letter and print review

Fold the envelope at 1.7∶1 and measure open paper from layout. The director holds the seal for 0.95 s and opens it over 4.65 s, leaving the balance for reading. The film adds the 48-frame intro after the newspaper. Wait for layout before checking shots and controls.

After building use `node tests/shot-geometry.mjs` for desktop and narrow English and Chinese editions, including reversal. Limit it to the letter with `node tests/shot-geometry.mjs post`. Inspect frames and measures in `.checks/geometry/`.

After exporting corresponding films and scores pass local basenames without extensions.

```powershell
node scripts/check-prints.mjs sonnet-short-film sonnet-short-en-film
node scripts/check-prints.mjs cut-zh-sonnet-reader-facing-pages cut-en-sonnet-reader-facing-pages
```

Each film gets `.review.html` and `.review.json`. Timecodes open the film and chapter links open the adjacent offline story. Decode 48 kHz stereo to check duration, single-channel loss, phase inversion and unplanned silence. Compare each caption's times and visible text. Sample two frames per second for black, white and unscheduled holds. Rewatch flagged passages manually because brief faults can escape sampling. Keep reviews and films out of the website and kit.

### Review both cuts and languages

Run `node scripts/print-desk.mjs --inspect` during capture. Open `.renders/screening-desk.html` to check each chapter against the associated offline reader. The desk skips older recordings whose source files or capture plan differ. It reuses reports for unchanged films. Inspect the marked holds and listen across chapter boundaries.

After both assemblies, run `node scripts/print-desk.mjs --inspect --complete`. This requires 22 current reports across the two shorts, 18 chapter prints and two long films. The companion `.renders/screening-desk.json` includes the timeline and stereo comparisons. Keep both files local.

## Chapter transition review

Build matching web pages, offline readers, chapter schedules and mixes. Run `yarn check:passages` and inspect `.checks/passages/`. Repeat after artwork, timing or score edits.

- At 1280 × 720 and 320 × 568 locate each boundary from both director schedules. Compare start, quarter, midpoint, three quarters and end, then reverse to the midpoint. Inspect framing, red point, strokes, title and seal. Verify probes on temporary pages with deliberately stretched framing, overflowing artwork or seal and a displaced third stroke.
- Read all eight Chinese desktop transitions manually. Release after entry, wait for completion, reverse and shuttle quickly. Verify readable final frames under reduced motion.
- Compare 48 kHz full mixes across the boundary, including channel levels and eight-second samples on both sides. RMS measures the digital signal. Silence totals include individual low-level samples. Paper sounds once. Leave space on the return to shore before the engineering pulse. Assess listening flags alongside pictures.
- After assembly run `node scripts/check-passages.mjs .renders film` on the two film tracks. The script adds a 48-frame opener offset. The short cut bypasses these eight transitions.
