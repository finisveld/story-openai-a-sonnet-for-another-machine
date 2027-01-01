# Score and masters

Manual reading, director playback and the four narration-free mixes share paragraph IDs. Each language uses its own schedule. The short cut has a separate wedding entrance. The reader and both films move from the question through the reply and the passage of 77 years to the complete title. Each edition then plays the series mark once before the engineering assignment.

## Cue direction

| Scene | Sound | Edit |
| --- | --- | --- |
| Turing's reply | Paper and room tone | No opening voice. Keep the reply on the reverse. Let the room fall quiet as 77 appears. Bring in the reading theme on the complete title. |
| Engineering | Short, regular pulses | Carry the signal into the postal route and reprise it when the task returns. |
| Letter writing | Pen on paper, then low instruments | Keep the opening seconds close. Let instruments take over during the long letter. |
| Two voices, names and paintings | Phrases answer across silence | Preserve the order of the voices and the second entrance. |
| School | Plucked strings and woodwinds | Return for poems and visitors, then withdraw during the fever. |
| Failure and waiting | Night ambience, decay and silence | Deliver nine messages in real time over three minutes. New arrivals never restart the music. |
| Lake wedding | Water into strings | Play once. The long cut has two entry points. The short cut enters with the year on the lake. |
| Nine minutes before replying | Fade the web score with the pull back from the last word | Keep the final comma silent. Reversing the shot restores the previous level without changing the music preference. |
| Who is still reading | Paper returns, closing music enters over credits | Leave the final newspaper audible. |

Sound generated original instrumentals and ambience for this production. The reading theme and the ten other cues live in `public/openai-a-sonnet-for-another-machine/score/`. These cues are editorial accompaniment. Never present them as original recordings made by the machines in the experiment. The reader cue sheet selects the original series sound at `ident`. This one-shot follows the music preference and pauses with the picture. Reverse scrolling and chapter jumps stay quiet.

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

Use Chrome, FFmpeg and ffprobe with local reader assets. Both cuts and both languages default to native 3840 × 2160 at 30 fps. Chrome lays out the same 1280 × 720 CSS pixels at device scale 1 and paints them at 3×. Studio canvases draw at that density. Encoding converts sample range and colour matrix at the captured size. The [narration workflow](../narration/README.md) uses the same Web Film cache as chapter and short recordings.

For a development preview only, set `$env:SONNET_PREVIEW='1'` before capture and assembly. This paints a 1920 × 1080 picture at 1.5×. Clear the variable before final delivery. Use the same encoder for the whole run. Web Film selects an available encoder automatically. On a host with NVIDIA support, `$env:SONNET_ENCODER='nvenc'` selects hardware H.264. Picture density and encoder settings separate the reel caches. Rebuild the selection indexes at the intended settings before assembly.

```powershell
Remove-Item Env:SONNET_PREVIEW -ErrorAction SilentlyContinue
yarn film:prepare
yarn film:preflight
yarn film
node scripts/check-mix.mjs
node scripts/feature.mjs zh plan
node scripts/feature.mjs en plan
```

`yarn film:preflight` checks the static tree, four chapter sets and hosted and offline bookmarks. It uses built pages and expected URLs locally, recording anchors and timecodes in `.web-film/editions/preflight.json`. Reels and masters use the same frame numbers within the episode.

- `node scripts/feature.mjs zh 1 4` records chapter 1 with four local workers. Choose chapters 1–9. Chapter one already contains the mark.
- `node scripts/feature.mjs zh all 4` records and assembles all nine. Substitute `en` for English. Keep offline pages, scripts and assets stable. Reruns detect completed segments.
- `node scripts/feature.mjs zh join` repeats assembly only. Keep original segments and indexes. Use original pictures and continuous music. Stage all reels intact. Give nine messages priority over overlapping chapter titles.
- Keep masters, captions, schedules and seam reports in `.renders/`. The MP4 carries an optional caption track. Its adjacent WebVTT file contains the same cues. Standalone chapters use section titles. Shorts carry nine journal messages. The full films combine both, giving the messages priority at overlaps. The kit contains only four linked files, sources and font licensing.

Run `./scripts/record-editions.ps1 -Workers 4` in PowerShell for both languages, starting with chapters one, four and seven. Use `-ContinueAfterChineseOpening` if the current Chinese opening is complete or `-ContinueAfterOpenings` after both. Create an empty `.renders/pause-after-chapter` to stop after the current chapter and remove the marker before resuming. Valid blocks persist in the Web Film cache. Assembly checks each staged reel against its current index.

## Letter and print review

Fold the envelope at 1.7∶1 and measure open paper from layout. The director holds the seal for 0.95 s and opens it over 4.65 s, leaving the balance for reading. Both lengths use the sequence `report-title → ident → textbook`. The mark starts at 15.300 s in Chinese and 15.010 s in English. At 30 fps the first samples are frames 459 and 451. The 48 frames include the settled hold. Keep the 76,800 stereo sample frames of the series sound in the score. Every link points to its own shot, including `#ident`. Refresh old schedules, reels and mixes together. Wait for layout before checking shots and controls.

For a continuous mux check without project footage, set `$env:RUN_CHAPTER_FFMPEG='1'` and run `node --test tests/series-opening.ffmpeg.test.mjs`. The test reads every frame of synthetic 720p, 1080p and 2160p outputs with an in-camera series mark. Check the real title, the first and last card frames and the following shot again on each finished cut.

After building use `node tests/shot-geometry.mjs` for desktop and narrow English and Chinese editions, including reversal. Limit it to the letter with `node tests/shot-geometry.mjs post`. Inspect frames and measures in `.checks/geometry/`.

After exporting corresponding films and scores pass local basenames without extensions.

```powershell
node scripts/check-prints.mjs sonnet-short-film sonnet-short-en-film
node scripts/check-prints.mjs cut-zh-sonnet-reader-facing-pages cut-en-sonnet-reader-facing-pages
```

Each film gets `.review.html` and `.review.json`. Timecodes open the film and chapter links open the adjacent offline story. Decode 48 kHz stereo to check duration, single-channel loss, phase inversion and unplanned silence. Compare each caption's times and visible text. Sample two frames per second for black, white and unscheduled holds. Rewatch flagged passages manually because brief faults can escape sampling. Keep reviews and films out of the website and kit.

### Review both cuts and languages

Run `node scripts/print-desk.mjs --inspect` during capture. Open `.renders/screening-desk.html` to check each chapter against the associated offline reader. The desk skips older recordings whose source files or capture plan differ. It reuses reports for unchanged films. Inspect the marked holds and listen across chapter boundaries.

Run `node scripts/inspect-holds.mjs` after updating the desk. Open `.checks/holds/index.html` for the first, middle and final frames of each flagged interval, with up to two more frames on each side when there is space. Open a timecode to play the passage. Use the heading to find the corresponding text. Supply one or more movie stems as arguments to write a separate selection to `.checks/holds/selection.html`. Each adjacent interval keeps its own strip. In the Chinese chapter four print the five consecutive intervals starting at 04:42 each reveal a new pair of names in the poem. Read the emphasized characters and the note alongside them before changing the rhythm. A film with no flagged holds still needs editorial review.

For each language, run `node scripts/inspect-clock.mjs zh short` and `node scripts/inspect-clock.mjs zh chapter` after the corresponding reviews. Substitute `en` for English. Use `feature` in place of `chapter` for the assembled film. The command decodes the HD picture from the named print and captures the matching offline edition in Chrome. It compares the opening journal entry with the next one, then checks both sides of all eight switches at 30 fps. The first cue must fade away within three seconds and stay quiet through the final event. Open the nine pictures in `.checks/clock/<movie>.jpg` and read the times, names and messages in order. Inspect the corresponding JSON for crop comparisons and the measured quiet interval. This check covers the transitions. A different line break or an unreadable quotation still needs visual review.

For the wedding roll call, run `node scripts/inspect-guests.mjs zh` and repeat with `en`. Open `.checks/guests-zh.jpg` and `.checks/guests-en.jpg`. Read across each row. Verify all 17 names, the hold on Clothes with 16 partners and the return to the count of 71 pairs. The sample points come from the roll timing. Read the actual names in each picture to check that the recording followed the schedule.

After both assemblies, run `node scripts/print-desk.mjs --inspect --complete`. This requires 22 current reports across the two shorts, 18 chapter prints and two long films. The companion `.renders/screening-desk.json` includes the timeline and stereo comparisons. Keep both files local.

Run `node scripts/print-desk.mjs --checksums` for a final handoff. It requires the complete desk, compares each adjacent WebVTT with the decoded MP4 captions and streams the 44 files into a SHA-256 list. Keep `.renders/sonnet-01-prints.sha256` beside the movies. A later run verifies the existing list and refuses to replace it on a mismatch. When accepting a different cut, archive the previous list with its prints first.

For a background run, start `./scripts/inspect-run.ps1 -RecorderId <PowerShell-process-id>` in a separate PowerShell process. It refreshes the local desk and contact sheets when a new MP4 arrives and exits after the recorder. A paused or interrupted recorder leaves a partial desk. With no arguments it checks the present prints once. Use `-Complete` after both films have been assembled for the full set of checks, including the final passage audio. Keep the corresponding `.checks/passages/` frame records for that exact offline version.

To check a single chapter against its original silent reels, run `node scripts/check-picture.mjs en 4` or use `zh` and any chapter from 1 to 9. After assembly omit the chapter number to compare the whole feature, including the opening, against the nine chapter prints. The checker normalizes H.264 framing to Annex B before comparing every video packet and its presentation timestamp. It can detect a different picture at the same timecode. The soundtrack is mixed across the complete film and requires a separate listening pass.

## Chapter transition review

Build matching web pages, offline readers, chapter schedules and mixes. Run `yarn check:passages` and inspect `.checks/passages/`. Repeat after artwork, timing or score edits.

- At 1280 × 720 and 320 × 568 locate each boundary from both director schedules. Compare start, quarter, midpoint, three quarters and end, then reverse to the midpoint. Inspect framing, red point, strokes, title and seal. Verify probes on temporary pages with deliberately stretched framing, overflowing artwork or seal and a displaced third stroke.
- Read all eight Chinese desktop transitions manually. Release after entry, wait for completion, reverse and shuttle quickly. Verify readable final frames under reduced motion.
- Compare 48 kHz full mixes across the boundary, including channel levels and eight-second samples on both sides. RMS measures the digital signal. Silence totals include individual low-level samples. Paper sounds once. Leave space on the return to shore before the engineering pulse. Assess listening flags alongside pictures.
- After assembly run `node scripts/check-passages.mjs .renders film` on the two film tracks. The script checks samples at the original reader positions. The short cut bypasses these eight transitions.
