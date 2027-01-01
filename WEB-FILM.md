# Web Film capture

Use the [Web Film CLI](https://github.com/finisveld/web-film) with the private [project configuration](web-film.config.mjs) for silent shot previews, chapter ranges and picture exports. Keep the reader, media, output and staged HTML in this checkout. Only the generic exporter and its original fixtures belong in the public repository.

Use `npm ci`, `npm run build` and `npm run setup` in the exporter checkout. The examples use `npm link` there to make `web-film` available. You can substitute `node ../../tools/web-film/dist/cli.js` for the linked command in this workspace.

## Rehearse an edition

Start with a portable reader and its matching `.chapters.json`. The default folder is `.renders/`. During a parallel build set `SONNET_READERS` to the isolated folder prepared with the [directed cut commands](README.md#review-the-directed-cut). Run from the story root.

```powershell
web-film plan --variant zh-full --quality preview
web-film frame lake-year --at 1 --variant en-full --quality preview
web-film render --variant zh-short --shot sonnet-reader --to 120 --quality preview
web-film verify --variant zh-full --shot textbook --quality preview --incremental --json
web-film render --variant zh-full --shot textbook --quality preview --incremental --json
```

Select `zh-full`, `en-full`, `zh-short` or `en-short`. The shot IDs follow the chapter sheet. Omit `--shot` for the complete picture. Add `--handles 30` to include a second on each side. Use `--quality master` for 3840 × 2160. Outputs, generated reader copies, hold schedules and segment caches stay in `.web-film/`. The first render measures the reader with Chrome. Later jobs use its content-addressed schedule.

## Capture contract

The director supplies the same poses as Play. The studio sets the canvas density before loading the page, preserves a 1280 × 720 CSS viewport at DPR 1, and stages two fixed caption line heights to keep the clock stable in Electron. The [adapter](scripts/web-film.browser.js) waits for images, checks every chapter and hold against the studio, and settles the director before discontinuous seeks. It rejects a mismatched edition. Keep the hold exceptions in the reader's director. The frame planner uses the same half-open boundaries as the chapter recorder.

Short stops rarely fill two independent segments. For long moving passages, compare the default with `--segment-seconds 16` on that passage before choosing a production setting. Keep the setting constant for subsequent cache hits. A changed portable HTML file invalidates the visual cache for that edition.

Run `verify` across the lake entrance, caption changes, holds, transitions, the signature and the ending before accepting a new capture profile. Check all four edges of the actual image. A mismatch returns a failure code and leaves a dense candidate for review. Use the existing [production workflow](README.md) for narration, score, captions, chapters and final delivery. The exporter never replaces approved movies by default.
