# Continuous reading on the web

A Sonnet for Another Machine · Sample and engineering proposal · 30 December 2026

Astro generates static pages. Readers turn pages through native scrolling. TypeScript drives individual demonstrations. Write by chapter, read continuously and load media by shot. Film uses the same text and shots with timing set by the edit. See [narrative design](DESIGN.md).

## Opening and bilingual sample

Start on the newspaper. Let the last two words of Turing's reply come forward, clear the page for 77 years and settle back into the report title. The quotation appears once. Keep the observation about the two prepositions in the endnote. Footnote ¹ opens in place or goes to the note without scripts. The `ident` waypoint shares the fixed opening stage. Its 1.6-second drawing follows the complete title and cuts to the assignment in both modes. The director supplies milliseconds to the same [vector drawing](src/lib/story-ident.mjs) as manual travel. Reduced motion and script-free entry use the [settled frame](src/lib/story-hold.svg).

The [Astro page](src/pages/openai-a-sonnet-for-another-machine.astro) uses [leaf geometry](src/lib/leaf.mjs) for paper, fold and reverse, [reading position](src/lib/reading.mjs) for three holds, scroll batching and resize, and [the short curve](opening/reply.mjs) for distance samples or an eight-second frame map. The [reader](src/lib/reader.mjs) keeps native gestures. Without scripts, pages follow document order.

[Plate generation](opening/web_plates.py) reuses the proof's print functions for paper, quill and valve. The lake, character positions and engineering diagrams are editorial illustrations. Positions come from [hand-checked coordinates](research/notes/flower-points.csv). Three samples are in local `research/archive/data/sampler-test-2026-12-29.json`. Load originals from the asset directory independently of archives, models and external services. English shares scenes and uses the [translation table](src/lib/english.json) while preserving original verse, names and characters.

The [Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc) subset is Copyright 2012 Google Inc. All Rights Reserved. Retain [SIL OFL 1.1](public/press/OFL.txt) in offline HTML. Rebuild glyphs with `python -B scripts/type.py <variable-font-path>`. English display type uses local Old English Text MT with serif fallback.

Show the full silver swan letter before explaining the engineering problem. Bring in the copy diagram beside the address, then the interactive eight-beat comparison. Reverse scrolling returns to the same letter and address. Readers may skip the demonstration.

Use ordinary paragraphs at chapter boundaries and standard links for contents and adjacent chapters. Offer a return to the saved chapter after a long absence. Explicit deep links take precedence over local progress. Stack desktop spreads vertically on phones and keep full poems and letters readable.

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

Choose inclusive first and last IDs from the [register](src/components/Register.astro). Run `yarn build` first. Use local Chrome, FFmpeg and ffprobe. The final recording argument is the number of concurrent pages.

```powershell
node tests/class-scenes.mjs --lang zh --viewport 1280x720 --mode studio
node scripts/record-chapter.mjs zh schoolhouse teacher 6
node scripts/finish-chapter.mjs zh schoolhouse teacher
```

Chapter five yields `.renders/cut-zh-schoolhouse-teacher.mp4`. Use `en` for English or `valley` for both endpoints to sample one section. Record at 1280 × 720 and 30 fps. Recheck cached segment frame counts and environment on reruns. Preserve feature music position with separate fades. Chapter title captions default off. Use the feature workflow for chapter one with the series intro.

The [scene entry](src/lib/class-bundle.ts) embeds interactive scenes in the full reader. Components render and the host mounts once. `data-travel` is in milliseconds. Scrolling and director mode share progress and allow arbitrary frame sampling. On narrow screens check lower-right controls against small text and labels.
