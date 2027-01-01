# Web Film for A Sonnet for Another Machine

The reader remains the source for Play, the chapter clock, offline rehearsal and film poses. The [project config](web-film.config.mjs) and [adapter](scripts/web-film.browser.js) set the raster density before the reader loads. The CSS viewport remains 1280 × 720 at DPR 1.

## Audio workflow

The [narration mixer](scripts/voice-mix.mjs) supplies the original score and recorded voice to Web Film in two-second blocks. The SDK computes the speech envelope and stereo-linked limiter on the absolute sample clock. The existing 24-bit WAV, AAC and two subtitle tracks retain their delivery checks.

The audio commands use the current private mix and offer the aligned voice as an alternative take. They preserve the original score and effect edits. The default folder is `.renders/narration/<variant>`. Set `SONNET_AUDIO` to the folder containing `timing.json`, `mix.wav` and `voice.wav` for a candidate or listen-only run. An incompatible recording clock stops the audition. Use the normal narration workflow to refresh the mix when all the takes exist.

```sh
yarn film:audio list --variant zh-short --json
yarn film:audio mix --variant zh-short --from 500 --to 800 --take mix=voice -o .web-film/voice.wav
yarn film:audio ab --variant zh-short --quality preview --from 500 --to 800 --take mix=voice -o .web-film/voice.html
```

Use A for the finished mix and B for speech alone. Keep the comparison page private because it embeds both recordings. These auditions leave the picture command and master gates unchanged.

## Local framework

Install with `yarn install --immutable`. The project pins a reviewed [Web Film](https://github.com/finisveld/web-film) archive in `vendor/` for the audio changes ahead of the next npm release. Yarn locks the archive and dependencies, including seek2mp4. Review the adapter checks and run the local film checks before merging an upgrade. Keep the project requirements from the [README](README.md). Run `yarn film:picture setup` once for the browser backend. Use Chrome for measurements and FFmpeg with ffprobe on PATH. No sibling checkout or global CLI is required.

For an agent, start with the installed `node_modules/@finisveld/web-film/skills/web-film/SKILL.md` and `yarn film:picture schema --json`. Use `status --json` for compact planning. Adjust `--limit` for a larger list. Use `cache explain <shot> --json` for individual block decisions. Frames are zero-based. With a shot, `--from`, `--to` and `--frames` use offsets within that shot. Ranges exclude the end. Receipts report absolute positions.

Use `--quality preview` for 1920 × 1080 layout checks. The default capture profile is 3840 × 2160. Render reusable proofs with the same quality, encoder, worker count, raster mode and block duration as the master. The default grid starts at each shot and uses two-second blocks. A proof may also encode its partial boundaries. Plans and proofs never turn a preview into master footage.

Run `yarn film:picture cache stats --json` to see the machine-local store and limits. It is shared by trusted projects on this machine. Use `cache pin <manifest>` to retain selected builds and `cache prune` for a dry run. The project keeps portable editions, local receipts, proof clips and screenings in the ignored `.web-film/` tree. Repeat an interrupted job to use its completed batches. Never add the cache or generated movies to Git. To test an SDK checkout locally, set the appropriate reader folder and run its built CLI with `-c web-film.config.mjs`. The config itself still imports the pinned SDK.

A verification mismatch exits nonzero and leaves the dense reference at the requested output. Inspect `comparison.first` and `fallback`. A previously compared range has a `lastDecoded` record for the exact input revision. Cached bytes and verification reports are technical evidence. Editorial review and publication remain separate decisions.

## Prepare an edition

Run these commands from the story root. A fresh checkout builds with preview plates. The preview path remains available without private sources. For a production picture restore the [authorized originals and excerpt file](README.md#production-sources) and prepare again. Keep all private materials in their ignored locations. The preparation command verifies the source mode and binds it to every portable by digest. Missing or stale evidence restricts the edition to preview quality.

```powershell
yarn film:prepare
yarn film:check
yarn film:picture status --variant en-full --quality preview --json
yarn film:picture frames ident --frames 0,24,47 --variant en-full --quality preview --json
yarn film:proof lake-year --handles 30 --variant en-full --quality preview --json
yarn film:smoke textbook --variant zh-short
```

Use `zh-full`, `en-full`, `zh-short` or `en-short`. Shot IDs follow the chapter sheet. `yarn film:dev ident --variant en-full` opens a simple local playback view. Use `SONNET_READERS` with the bare CLI to test an alternate reader folder. Older sheets require a one-time measurement with Chrome. Refresh the page and sheet together after an editorial edit.

For the two score-only shorts run `yarn film` after preparation. For a chapter run `node scripts/record-chapter.mjs zh schoolhouse teacher 2` and then `node scripts/finish-chapter.mjs zh schoolhouse teacher`. Both commands must use the same prepared reader, quality, raster and encoder. The index binds the chapter span, reader, schedule, configuration and stream checksum. Rerecord after a mismatch. Web Film reuses valid blocks. Keep both the index and the referenced MP4 until assembly is complete.

## Check a change

Start with `yarn film:smoke ident --variant zh-full`. It decodes at most 30 frames around the cut at preview resolution and compares them with a dense capture. For a pose inside a long shot use `yarn film:smoke textbook --at 120 --variant en-short`. Frame offsets are relative to the shot. The command prints JSON, writes under `.web-film/smoke/` and preserves the delivery baseline. Use the affected language, shot and adjoining transitions during development. Reserve full film runs for an explicit screening, delivery or benchmark.

If the textbook contains a 2D Canvas illustration, the recording page creates its context with a software rendering hint before the reader starts. This stabilizes fine strokes when motion resumes. The published HTML stays unchanged. Check the first moving frame with both NVENC and x264 after changing the drawing.

The [studio measurement](scripts/studio-clock.mjs) captures the source digest, chapter marks, holds, captions, normal line boxes and the platform face used by the quoted verse. The adapter decodes images, checks all chapters and holds and settles discontinuous seeks. It preserves the fractional phase of the first sample at each chapter. Reader changes outside the three measured sections retain full-page invalidation.

- `yarn film:check` matches the existing recording schedule across four editions and compares decoded holds and their exits against dense capture.
- `yarn film:scope` checks camera position, line boxes, chapter timing, holds, forward and reverse poses at the ident, textbook and lake transition. It perturbs temporary copies to test local and shared invalidation. A measured local edit affects both adjoining chapters. A changed shared caption height invalidates the entire edition.
- `yarn film:scope --video` compares the full page and a disposable document containing lighter offscreen images for all three passages with one second of handles. Use `--benchmark` for three alternating timing trials. The production path retains the full page. Loading a smaller document can improve a first seek while a complete moving passage may cost more. Experimental documents cannot populate production caches.
- Before adopting a new profile, verify the entrance, caption changes, holds, transitions, signature and ending. Check all four edges of the actual frame.

## Screen a narrated cut

The ordinary [production workflow](README.md) still owns voice plans, original sound, mixes, chapter and subtitle checks. Use the same measured revision for pictures and takes. With the complete production sources and matching local recordings, run the following.

```powershell
yarn film:prepare
yarn film:preflight
yarn film:picture status --variant zh-short --encoder nvenc --workers 2 --json
yarn film zh short --candidate --encoder nvenc --workers 2
```

This writes the local screening, mix, two optional subtitle tracks and verification evidence in `.web-film/screenings/zh-short/`. Full editions also require the nine-part preflight to agree with the chapter clock. Switch to `en`, `full` or `x264` as appropriate. A missing recording or inconsistent voice plan stops the job. Keep paid synthesis separate. Use `yarn film <lang> <cut>` or `yarn film:master <lang> <cut>` for the standard destination. Earlier scripts may still pass `--picture web-film`. The removed JPEG recorder cannot be selected. Keep `--candidate` on review jobs to preserve ordinary screening destinations.
