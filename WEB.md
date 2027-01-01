# Continuous reading on the web

A Sonnet for Another Machine · Camera and delivery notes

Astro generates static pages. Readers turn pages through native scrolling. TypeScript drives individual demonstrations. Write by chapter, read continuously and load media by shot. Film uses the same text and shots with timing set by the edit. See [narrative design](DESIGN.md).

## Opening and bilingual sample

Start on the newspaper. Let the last two words of Turing's reply come forward, clear the page for 77 years and settle back into the report title. The quotation appears once. Keep the observation about the two prepositions in the endnote. Footnote ¹ opens in place or goes to the note without scripts. The `ident` waypoint shares the fixed opening stage. Its 1.6-second drawing follows the complete title and cuts to the assignment in both modes. The director supplies milliseconds to the same [vector drawing](src/lib/story-ident.mjs) as manual travel. Reduced motion and script-free entry use the [settled frame](src/lib/story-hold.svg).

## Camera and reader

The [shared camera](src/lib/shot-settle.mjs) keeps both planes pinned across the overlap, filters isolated wheel steps and yields immediately to manual control. Update the [series source](../principle/runtime/README.md) and run its sync command. The checked-in copy keeps this build independent. Keep the actual document offset for layout and anchors, and sample the shared presentation position once per frame.

[Camera cues](src/lib/camera-plan.mjs) own the opening, engineering study and lake. [The first reader](src/lib/first-reader.mjs) maps these positions to the measured set. The full and short versions share a three-second passage from 23:20:19 to 23:20:22. A posted question and a separate private draft share the interval. Their proximity supplies the edit, without establishing a conversation. On the lake, keep the 26 seconds in full and retain both timestamps in the shorter edit.

[Reading art](src/lib/reading-art.mjs) assigns each passage a moving subject. Measure each group once after font or viewport changes. Keep the exposed line at the same reading height until it yields to the next group. Draw only the visible subjects, release older drawing buffers and reconstruct the same pose on a reverse seek. The flower study uses the coordinates of the original fifteen marks, including the two signatures.

[Optical joins](src/lib/joins.mjs) hold the two horizons together across a shared scroll interval. The opening and the three [café dissolves](src/lib/names-cut.mjs) use the same layer protection. Check the first wheel step out of the comparison table in both directions. Only the mask may reveal the next sheet. Keep ordinary links, controls and taller interludes outside that interval. [Evidence](src/lib/evidence.mjs) moves existing source elements and leaves their controls available. [The reply](src/lib/waiting-camera.mjs) times the employee’s words at 16:16:20 and the lead’s added headline at 16:16:29. Show both together only after the second timestamp. [The last fold](src/lib/closing-camera.mjs) returns the reader to the 1949 question before the notes.

[Staging](src/lib/stage-reading.mjs) groups suitable paragraphs in their source order. Each [subject](src/lib/takes.mjs) follows an object through a passage. Long lines receive time while the image moves. An adjacent full frame can take over the horizon from the illustration side. Retain dedicated cameras for the letter, paintings, clock, chapter crossings, evidence viewers and interactive demonstrations. Restore natural document flow for reduced motion and paragraphs too tall for the composition.

[Native input](src/lib/shot-settle.mjs) can finish a single movement after a small gesture. Chrome may move the page before dispatching a passive wheel event, so supply the prior scroll position. Let a second gesture, new link, resize, or director takeover interrupt. The two page links retain the same stops. Do not capture fast scrolling. [The director](src/lib/director.mjs) measures one route for live playback and studio capture. Time-critical replies consult the presentation clock when nearby frames round to the same pixel.

Review the [isolated proof commands](README.md#review-the-directed-cut). For the [shot ledger](docs/shot-ledger.zh-Hans.md), set `SONNET_READERS` to that same directory and run `node scripts/schedule.mjs`, then `node scripts/shot-ledger.mjs`. The original [leaf experiment](opening/reply.mjs) remains a study of a shorter turn.

[Plate generation](opening/web_plates.py) reuses the proof's print functions for paper, quill and valve. The lake, character positions and engineering diagrams are editorial illustrations. Positions come from [hand-checked coordinates](research/notes/flower-points.csv). Three samples are in local `research/archive/data/sampler-test-2026-12-29.json`. Load originals from the asset directory independently of archives, models and external services. English shares scenes and uses the [translation table](src/lib/english.json) while preserving original verse, names and characters.

The [Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc) subset is Copyright 2012 Google Inc. All Rights Reserved. Retain [SIL OFL 1.1](public/openai-a-sonnet-for-another-machine/press/OFL.txt) in offline HTML. Rebuild glyphs with `python -B scripts/type.py <variable-font-path>`. English display type uses local Old English Text MT with serif fallback.

Show the full silver swan letter before explaining the engineering problem. Bring in the copy diagram beside the address, then the interactive eight-beat comparison. Reverse scrolling returns to the same letter and address. Readers may skip the demonstration.

Use ordinary paragraphs at chapter boundaries and standard links for contents and adjacent chapters. Offer a return to the saved chapter after a long absence. Explicit deep links take precedence over local progress. Stack desktop spreads vertically on phones and keep full poems and letters readable.

## The dress and the last reply

At `#five-stitches`, follow the original wedding plate down to the sash. The caption changes from the draft at 21:11:59 PST to the program at 21:12:43 PST. Keep the picture unmarked. See the [two records and the original plate](https://openai.com/index/surprising-agent-behavior-in-eim1/#31-how-the-agents-encoded-information), archive blocks 376–380.

The [last reply](src/components/NineMinutes.astro) belongs to a separate training run. Distinguish the delivered line, the editorial paraphrase and the fragment from the [published private passage](https://openai.com/index/surprising-agent-behavior-in-eim1/#51-how-training-may-have-shaped-eim-1s-unexpected-behaviors), blocks 558–563. Use body type for the opening of the nine-minute passage. Go directly from the wish to see a face to the question about the waiting reader. Let the music fall away before the original comma and turn the sheet directly into `#fourteen`. [Motion and gain](src/lib/last-reply.mjs) follow the same position in both directions. Check both languages and cuts with `node tests/final-page.mjs 4397`.

## Independent studies

The [catalogue](src/studies/catalogue.mjs) groups thirteen optional shots by report section. Each has a stable ID, source link, local block range, duration and entrance and exit image. Each language has its own reading in `src/studies/text.*.json`. The [drawings](src/studies/illustrations.mjs) illustrate actions. They contain no source screenshots or transcripts. The card-table farewell has a brief treatment in the full reading and a separate study.

Open the [Chinese index](http://127.0.0.1:4399/openai-a-sonnet-for-another-machine/studies/) or [English index](http://127.0.0.1:4399/openai-a-sonnet-for-another-machine/studies/en/) in the local review build. Links such as `#wool`, `#score` and `#pebble` select a single shot. Scroll in either direction, press Space to start or pause at the current position, and press Escape for the index. Changing language preserves the frame. Each study stops on its own last image.

The development server includes the index. The normal static build omits both review pages. To keep a separate review site running through normal builds, use a dedicated output directory.

```powershell
$env:SONNET_STUDIES = "1"
node node_modules/astro/bin/astro.mjs build --outDir .checks/study-site
Remove-Item Env:SONNET_STUDIES
python -m http.server 4399 --bind 127.0.0.1 --directory .checks/study-site
```

Run `node tests/study-browser.mjs 4399` from another terminal. To rehearse an insert, call `studyFrame(shot, elapsedMs, {duration, from, to})` and pass its normalized position to `paintStudy`. The default range is the whole shot, from zero to one. Swapping the endpoints reverses it. The editorial timings belong to the viewer, independent of the durations in the report.

## Pagination and loading proposal

Generate one lightweight document per language and length. Use nine titled sections with stable shot and paragraph anchors. Fetch the selected text and first-view assets on entry. Preserve native find, copy, assistive reading and back navigation. Readers can continue without a chapter button.

A local archive sample `archive/report.html` contained 726 blocks and 388,520 bytes, compressed at gzip level 6 to 92,720 bytes (about 91 KiB). One original image occupied 5,812,152 bytes. With scripts and media disabled, Chromium at 390 and 1440 px loaded one document for B035 → B726 → B047. Measure production layout, animation and phone memory separately.

| Position | Browser behavior |
| --- | --- |
| Entry | Emit text, contents, dimensions, captions and static diagrams. Load the first image normally and use responsive native lazy loading for distant illustrations. |
| One viewport ahead | Use [IntersectionObserver](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API) to prefetch one lightweight preview and required modules near the destination. Reduce prefetching under data saving. |
| Visible | Keep short shots sticky beside flowing prose. Batch scroll reads with `requestAnimationFrame` and derive progress from 0 to 1 from paragraph position. Update visible shots only. Reverse at the same coordinates. |
| Explicit action | Load original paintings, players and sampler weights on demand. Offer excerpts and static results first. Let readers choose playback. |
| Distant | Stop drawing. Release unused canvases, large images, decoders and listeners. Preserve text, fixed-ratio previews and choices. Restore from position. |

Leave wheel, touch and keyboard paging native. Never queue animations to catch up. Recompute from the current paragraph after deep links, font changes, rotation and expanded notes. Persist only reading identifiers locally. Avoid adding history entries while scrolling.

If measurements show layout cost, try [content-visibility: auto](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/content-visibility) with estimates on distant paragraphs outside sticky ancestors. Manage downloads separately. If full text remains costly, prebuild chapter pages, append the next chapter before reaching the end, preserve prior text and direct links and provide a native next link for offline or script failures. Assess the loss of find across unloaded chapters first.

## Chapter loading

Both languages share nine content-addressed JavaScript files under the episode's `motion/` path. Keep the HTML, motion files, fonts and art from one build together. Serve each chapter file with a JavaScript MIME type. Preserve the previous chapter files while a previous HTML version can still be cached.

The entire text and stable anchors remain available for search, deep links and reading without scripts. [Chapter arrivals](src/lib/chapter-arrivals.mjs) observes individual shots within two viewport heights, groups the mounts by file and fetches a chapter once. A jump to the lake can skip the first six downloads. Focus and direct interaction also request the file. A failed request leaves the page readable. Leaving and returning, interacting or reconnecting at the scene can retry a failed fetch. A partial install is never replayed.

[Art arrivals](src/lib/art-arrivals.mjs) reveals distant decoration, cover slices and the painting behind the magnifier as needed. The static book cover and painting remain available without scripts. The offline build verifies module paths and checksums, embeds the code and installs all mounts synchronously. A recording can seek straight to the last page without waiting for an import.

## Isolated builds

During an active capture keep its four HTML files, preflight, source modules and cue timings fixed. The ordinary build updates the offline copies. Use separate directories for a candidate reader. Run these commands from this repository.

```powershell
node node_modules/astro/bin/astro.mjs build --outDir .checks/art-dist
node scripts/check-plates.mjs .checks/art-dist
node scripts/portable.mjs .checks/art-dist .checks/art-preview
node scripts/chapters.mjs .checks/art-preview
node scripts/preflight.mjs .checks/art-dist .checks/art-preview
node tests/hosted-chapters.mjs .checks/art-dist .checks/art-preview
./scripts/kit.ps1 -SourceDirectory .checks/art-preview
```

Compare the two preflight files' `editions` and `chapters` plus actual frames before adopting any reader revision. A matching duration alone cannot establish visual equivalence. The reading kit contains four reader pages and four manuscripts, the asset list and the font license. Keep production reports and movie files separate.

## Chapter transitions

Keep continuous scrolling separate from short timed chapter transitions. Track an object such as a letter, paired color strips or a clock light. A short additional scroll triggers an independent clock without intercepting wheel or touch. Reversal follows the same path and direct jumps settle immediately.

- `src/lib/handoff.mjs` handles progress and reversal thresholds. `bridge.mjs` supplies scroll, size and anchor changes. Neighboring stills define endpoints. Allow 0.75 CSS px for browser anchor rounding.
- `bookmark.mjs` stores version, chapter ID and ratio on explicit save. Pick the nearest endpoint from visible progress. Real-time playback leaves history alone.
- `event-clock.mjs` maps timestamps to laid-out message centers in both directions. Manual reading, real-time playback and direct frame sampling share one schedule.

## Director and assets

Follow [series conventions](../principle/README.md) for the gear, icon layers, language, length and credits. The Chinese full edition owns the story root. English uses `en/`. Keep annotations removable. Group report and community sources separately under the story prefix. Ship the [asset index](public/openai-a-sonnet-for-another-machine/assets/index.json) with static builds and embed images in offline files.

The [director](src/lib/director.mjs) estimates reading time per language from laid-out paragraphs, viewport and fonts, then adds action time for letters, turns, names and characters. Manual scrolling interrupts. Record at a fixed viewport after fonts and current originals load. Sample `window.sonnetDirectorFrame(ms)` in one browser and pass frames to FFmpeg as in the [wedding extract](scripts/album.mjs). Verify sequence, opener, credits and mix separately.

## Short editions and export

Reuse newspaper, envelope, lake and calendar. Use `short/` and `en/short/`. Preserve shared anchors and chapter ratios through language changes. Resolve transitions to the closest still. Prefer readable text under reduced motion. Switching leaves bookmarks untouched.

Measure full chapters in document order. Where the last section lacks half a viewport of travel, distribute the last screen's available scroll by section length. Use chapter weights only for progress estimates.

The [studio view](src/lib/studio.mjs) activates only on offline files with `?studio`. Sample progress or actual layout per frame at the [edit schedule](scripts/capture.mjs) speed. [Subtitles](scripts/tracks.mjs) use matching inclusive start and exclusive end frames. Check second-language output, frame rate and final frame count.

## Shared production model

- Use Astro, TypeScript and CSS. Keep narration and paragraphs in Markdown and track stable IDs, originals, sources, static equivalents, assets and rights in structured shot records. Generate [static routes](https://docs.astro.build/en/guides/routing/) per language and cut. Reserve [islands](https://docs.astro.build/en/concepts/islands/) for complex interactions.
- Equal progress must yield equal images. For `letter-address` move from letter through address to four data blocks. Derive web progress from layout and film progress from the edit. Pick one film branch and keep all choices online. Give the 213-second real-time sequence its own pausable clock.
- Hide controls in capture. Drive Playwright by viewport and frame. Wait for fonts, decoded images and paint before composing audio and captions with FFmpeg. Verify sync on a small extract. Check the 48 recorded frames of the series mark against the 96 poses at 60 fps. Reject old reels missing the shot. Share shot IDs and time each edit independently.
- Keep `/openai-a-sonnet-for-another-machine` as the Chinese full entry and place variants beneath it, such as `/openai-a-sonnet-for-another-machine/en/short/`. Share deep links like `#cafe-painting` directly. Register only ready, fragment-free entries by language, length and format. Register interactive and film editions separately. Keep builds independent of neighboring repositories and research archives at runtime.

## Prototype checks

Check the opening spread, chapter two letter and chapter four painting on a phone. Reverse to the same sentence. Open the painting directly and check that earlier large images and audio remain unloaded. Verify reduced motion and disabled scripts, offscreen drawing and memory after chapter jumps, and matching meaning at web and film key frames.

## Record a chapter

Choose inclusive first and last IDs from the [register](src/components/Register.astro). Run `yarn film:prepare` first. Use Chrome, FFmpeg and ffprobe. The final recording argument sets the number of Web Film workers.

```powershell
node tests/class-scenes.mjs --lang zh --viewport 1280x720 --mode studio
node scripts/record-chapter.mjs zh schoolhouse teacher 6
node scripts/finish-chapter.mjs zh schoolhouse teacher
```

Chapter five yields `.renders/cut-zh-schoolhouse-teacher.mp4`. Use `en` for English or `valley` for both endpoints to sample one section. The 1280 × 720 layout paints a 3840 × 2160 master at 30 fps. Finishing verifies the picture checksum and prepared clock. Preserve feature music position with separate fades. Chapter title captions default off. Use the feature workflow for chapter one with the series intro.

The [scene entry](src/lib/class-bundle.ts) embeds interactive scenes in the full reader. Components render and the host mounts once. `data-travel` is in milliseconds. Scrolling and director mode share progress and allow arbitrary frame sampling. On narrow screens check lower-right controls against small text and labels.
