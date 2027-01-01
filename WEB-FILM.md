# Web Film capture

Use the [Web Film CLI](https://github.com/finisveld/web-film) with the private [project configuration](web-film.config.mjs) for silent shot previews, chapter ranges and picture exports. Keep the reader, media, output and staged HTML in this checkout. Only the generic exporter and its original fixtures belong in the public repository.

Install the exporter at `../../tools/web-film` and run `npm ci`, `npm run build` and `npm run setup` there. Install the reader dependencies with `yarn install --immutable` here. Restore the [authorized originals](README.md) before building. The Yarn shortcuts use that checkout directly. A global installation is optional.

## Rehearse an edition

Run from the story root. Repeat `film:prepare` after source changes. It builds to `.web-film/dist`, checks the plates and prepares portable editions in `.web-film/editions`. Finish preparing a revision before capturing it. The regular reader files and master queue stay in place.

```powershell
yarn film:prepare
yarn film:check
yarn film:picture plan --variant zh-full --quality preview
yarn film:picture frame lake-year --at 1 --variant en-full --quality preview
yarn film:picture render --variant zh-short --shot sonnet-reader --to 90 --quality preview
yarn film:picture verify --variant zh-full --shot textbook --quality preview --incremental --json
yarn film:picture render --variant zh-full --shot textbook --quality preview --incremental --json
```

Select `zh-full`, `en-full`, `zh-short` or `en-short`. The shot IDs follow the chapter sheet. Omit `--shot` for the complete picture. Add `--handles 30` to include a second on each side. Use `--quality master` for 3840 × 2160. Outputs, generated reader copies, hold schedules and segment caches stay in `.web-film/`.

To use a production reader and its matching chapter sheet in `.renders/`, call `node ../../tools/web-film/dist/cli.js` directly. Set `SONNET_READERS` to select another folder. Older chapter sheets require a single measurement in Chrome. The exporter caches the result separately for both output sizes.

## Capture contract

The director supplies the same poses as Play. The [chapter command](scripts/chapters.mjs) with `--studio` records the source digest, still intervals and [measured caption heights](scripts/studio-clock.mjs) alongside the existing clock. Capturing a different HTML file requires a new sheet. The studio sets canvas density before loading the page, keeps a 1280 × 720 CSS viewport at DPR 1 and preserves measured caption heights in Electron. The [adapter](scripts/web-film.browser.js) waits for images, checks every chapter and hold against the studio, and settles the director before discontinuous seeks.

Keep the hold exceptions in the reader's director. The [frame planner](src/lib/press-cues.mjs) converts only declared holds into frame ranges. `film:check` compares every range with the chapter recorder in all four editions. It then compares decoded frames for one hold and its exit in each edition.

Short stops rarely fill two independent segments. For long moving passages, compare the default with `--segment-seconds 16` on that passage before choosing a production setting. Keep the setting constant for subsequent cache hits. A changed portable HTML file invalidates the visual cache for that edition.

Run `verify` across the lake entrance, caption changes, holds, transitions, the signature and the ending before accepting a new capture profile. Check all four edges of the actual image. A mismatch returns a failure code and leaves a dense candidate for review. Use the existing [production workflow](README.md) for narration, score, captions, chapters and final delivery. The exporter never replaces approved movies by default.
