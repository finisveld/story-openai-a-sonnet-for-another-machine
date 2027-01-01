# A Sonnet for Another Machine

This source edition runs without a Cloudflare account. A fresh checkout uses numbered placeholders for 17 external images and abridged text for selected passages. The [image manifest](public/openai-a-sonnet-for-another-machine/assets/index.json) records sources, credits, dimensions and SHA-256 digests. See [source and rights notes](NOTICE.md).

Finisveld Story 01 · 给另一个机器的十四行诗

Who can read what a machine writes? The Chinese and English editions follow Turing's 1949 remarks through a letter in a chip optimization task to the readers at the edge of a painting. The bilingual short edition 《第七十七年》 returns to the source of the title. Each language has a nine-chapter edition and a short edition, with local films for both. The reader keeps its original score and effects. The [bilingual narration scripts and recording workflow](narration/README.md) add independent voice tracks to the two local film cuts. See the [series principles](../principle/README.md) and [original scene guide](READING.zh-Hans.md).

Both lengths now visit [Answer’s dress](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/#five-stitches) and end with [the nine-minute reply](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#nine-minutes) before the fourteen marginal notes. [Thirteen independent studies](WEB.md#independent-studies) have a separate local viewer. They do not extend the reading order of either cut.

## Local reading

Run `yarn dev` for the [Chinese long edition](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/), [English long edition](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/), [Chinese short](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/) and [English short](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/).

Use Node.js 26 and Yarn 4. The repository supplies the prints, paper and fonts for ordinary builds.

```powershell
yarn install --immutable
yarn build
yarn test
yarn check:reader
yarn preflight
yarn check:hosted
yarn preview
```

`yarn check:reader` uses installed Chrome or a Chromium executable supplied in `BROWSER_PATH`. The build writes `dist/openai-a-sonnet-for-another-machine/index.html` and self-contained offline editions. Keep each reader and its `-manuscript.html` companion together with the other editions in `.renders/` for navigation. External sources load only when followed.

`yarn check:hosted` uses the built site and matching offline copies. It checks deferred chapter controls, a failed request and recovery, script-free paintings and offline timing. With the built site running locally, `node tests/mobile-reading.mjs 4397` compares the served HTML with `dist` and makes three round trips through the long editions. See [isolated builds](WEB.md#isolated-builds) before working during an active film capture.

Test the bottom-right gear, director playback, contents, language, length and music. Scrolling, clicking the text or hiding the tab pauses playback. Left enters a focused menu, Right returns to its icon and Escape closes one level. Check bookmarks, autoplay restrictions and persistent mute. Verify reduced motion and script-free reading. The [older opening](opening/README.md) retains its pan and underlines. The current page turns a leaf.

## Manuscripts

Choose **Read the manuscript** in Settings or Contents to open the current scene. Read the [long manuscript](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/manuscript/) or the [short manuscript](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/manuscript/) in either language. Select **Read through** for [continuous narration](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/manuscript/?read=1). The return link follows the current scene. Switching length uses the preceding shared scene when necessary.

The [manuscript builder](src/manuscript/edition.mjs) checks the [recording scripts](narration/README.md) against the reader contents. Only spoken lines enter the narration. The scene view includes selected screen text, the [nine messages](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/manuscript/#three-minutes) and the fourteen marginal notes. Private excerpts follow the same source selection as the recording script.

After `yarn build`, run `node tests/manuscript.mjs` to check all four offline manuscripts. With `yarn preview` running, use `node tests/manuscript.mjs http://127.0.0.1:4397` for the built site. Set `STORY_SCREENSHOTS` to a local directory for page captures.

## Production sources

The preview draws placeholders in `.cache/source-preview/` at the original dimensions. The eight-line grid shows the two diagonals. The message viewer gives summaries and source references. The full edition restores the images, grid and selected messages at build time. Readers never need credentials.

With authorized access to the private source bucket, use Python 3.11+ and the Cloudflare CLI (`cf`). Stop the dev server before changing inputs. Run the following from the repository root.

```powershell
yarn assets:pull
yarn assets:verify
yarn build
```

[Source sync](scripts/sources.py) uses the shared private `finisveld-story-sources` bucket under this story's slug. Object keys include the content digest. Pull restores missing files and refuses to replace changed files. Verification works offline. Partial or mismatched inputs stop the build. Use a fresh checkout to return to the preview.

For approved additions, update the image manifest or the [excerpt digest](scripts/excerpts.json), verify locally, then use `yarn assets:push` to upload only missing objects and check the remote bytes. Keep `report/` and `community/` beside the image manifest and `sonnet-excerpts.json` under `private/`. Keep the source bucket disconnected from the public Worker.

## Web release candidate

Run `yarn build:web v1.0.0` with complete production inputs and a new version. This writes four readers with matching manuscripts, versioned assets and a checksum manifest under `.release/openai-a-sonnet-for-another-machine/v1.0.0/`. The command rejects placeholders. It does not upload or activate a release. Use the [Story website checks](https://github.com/finisveld/story-website#independent-web-releases) before a separately approved publication. The existing `finisveld-stories` bucket serves reviewed editions only. Keep offline kits and film masters local.

## Review the directed cut

For silent MP4 and PNG exports from current source, run `yarn film:prepare`, then `yarn film:picture render --variant zh-full --shot textbook --incremental`. See [Web Film](WEB-FILM.md) for setup, chapter checks and isolated previews.

[The series guide](../principle/direction.md) sets the direction. Follow the [reader walkthrough](../principle/review.md) and the [camera notes](WEB.md#camera-and-reader). To review a new cut alongside existing masters, keep its offline copies and proofs separate.

```powershell
yarn film:prepare
$env:SONNET_READERS = ".web-film/editions"
$env:SONNET_PREVIEW = "1"
node tests/directed-takes.mjs $env:SONNET_READERS
node tests/letter-flight.mjs
node tests/cafe-camera.mjs $env:SONNET_READERS
node scripts/opening-proof.mjs $env:SONNET_READERS .checks/openings zh
node scripts/opening-proof.mjs $env:SONNET_READERS .checks/openings en
Remove-Item Env:SONNET_PREVIEW,Env:SONNET_READERS
```

The two proof movies end where the investigation begins. The JSON records the exact source digest, time boundaries and audio levels. Each VTT marks chapter entries in the same language as its film. The long films require their own fresh queue and review. A previous render can have the right filename and a different cut.

## Rehearse delivery

After building the site, run `yarn rehearse` with PowerShell 7. For an isolated candidate use `./scripts/rehearse.ps1 -SiteDirectory .checks/art-dist`. It makes a fresh timestamped directory under `.checks/packages/`. Each run packages the site, unpacks it, builds the offline reader from that unpacked site and tests both unpacked archives in Chrome. It leaves the film queue and `.renders/` unchanged.

- `sonnet-web.zip` contains the episode directory for a future mount on the series site. Its root is `openai-a-sonnet-for-another-machine/`. All eight pages, the motion files, fonts, artwork and score stay below it. Preserve that path and the assets of any cached edition.
- `sonnet-reading-kit.zip` contains four readers and four manuscripts as local HTML files, image credits and the font license. Extract them together. Open `sonnet-reader.html` or `sonnet-reader-en.html` and use the gear to switch to the short edition.
- `archives.sha256` is written only after the checks finish. Keep the checksum lists, unpacked test folders and rehearsal logs local. The archive integrity checks do not establish redistribution rights. Review [notices](NOTICE.md) before public delivery.

With the loopback preview serving the same build, run `node tests/entry-points.mjs .checks/packages/<run>/site .checks/packages/<run>/reader 4397` after substituting the run name. It starts a fresh browser context at each chapter, Turing’s reply, the guest list, the short edition and the credits. It compares each HTTP response with the unpacked HTML and checks the destination after layout.

No part of the rehearsal publishes the episode, mounts a route on another project or registers a homepage link.

## Editorial and engineering references

- [Opening cuts and rendering](opening/README.md) · [Narrative and shots](DESIGN.md) · [Reader and film architecture](WEB.md)
- [Research](research/README.md) · [Community sources](research/notes/社群资料地图.md) · [Café flower readings](research/notes/咖啡馆的花.md) · [Cross-checks](research/notes/交叉核对.md) · [Working agreement](AGENTS.md)

## Illustration and screening

Check [the night crossing](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#night-crossing), [the dress](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#five-stitches) and [the lake](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#lake-scroll). Keep report originals in `assets` and generated paintings in `silk`. See [art direction](DESIGN.md#绢本镜头). Reading and director mode share scroll position. Reduced motion uses stills.

After rebuilding all four files run `node tests/letters-to-lake.mjs`, `node tests/illustration-taps.mjs` and `node tests/after-publication.mjs`. Check hit targets, flower positions, signatures, newspapers, sample characters and bilingual recording links. With local report archives also run `node scripts/check-lake.mjs` to compare transcriptions.

After `yarn film:prepare`, record the poem and the following section with `node scripts/record-chapter.mjs zh eight-initials one-stitch 5` then `node scripts/finish-chapter.mjs zh eight-initials one-stitch`. Substitute `en` in both for English. The output `.renders/cut-<lang>-eight-initials-one-stitch.mp4` retains chapter markers and matching title captions. For chapter nine use `cafe-painting fifteen-marks` or `three-strips two-echoes`.

Export both short films first, then record these three extracts from each language's own pages.

```powershell
foreach ($lang in 'zh','en') {
    foreach ($shot in 'same-address','five-stitches','echo-on-the-lake') {
        node scripts/record-chapter.mjs $lang $shot $shot 3
        if ($LASTEXITCODE) { throw "Recording failed" }
        node scripts/finish-chapter.mjs $lang $shot $shot
        if ($LASTEXITCODE) { throw "Finishing failed" }
    }
}
yarn review
```

`yarn review` checks local masters with ffprobe and writes `.renders/screenings.json` with timecodes and language-specific anchors. Keep films, screening lists and subtitles out of the website and reading kit.

## Score and feature

[Score and mastering](docs/score-and-masters.md) covers eleven original cues, four mixes, frame sampling and bilingual nine-chapter export. For local review, open `.renders/screening-desk.html` for both features, both shorts and the eighteen chapter exports. Each MP4 has a matching WebVTT file.

## Short films

Finished films use native 3840 × 2160 at 30 fps. Set `$env:SONNET_PREVIEW='1'` only for a 1920 × 1080 proof, then remove the variable before recording masters. Use `yarn film:prepare` and `yarn film:preflight` with production sources. Run `yarn film` for both score-only shorts. Use `yarn film zh short --candidate` for a private narrated screening or `yarn film en full` for the English narrated feature. See [Web Film](WEB-FILM.md) for the shared picture and cache workflow. The [series mark](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#ident) runs for 1.6 seconds between title and assignment in all editions. Play from the [title](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#report-title) to hear the original cue with music enabled. Scrubbing is silent during the mark. A direct [assignment link](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#textbook) skips it. Static reading shows the settled lockup. Refresh the local drawing, still and sound from the [reader export](../story-intro/README.md#episode-readers). Both cuts give 77 years a separate shot between the reply and the title.

For separate stages use `node scripts/record-short.mjs 2` and `node scripts/finish-short.mjs`. The number controls recording concurrency. Completed segments are reused according to page and script content. Find the films, captions for nine messages and frame schedules including the opener in `.renders/sonnet-short-film.*` and `.renders/sonnet-short-en-film.*`. The epoch is the first message's position in milliseconds. Preserve real intervals between messages and fade the score over the final 34 seconds.

`src/lib/print-facts.json` indexes seventeen times from report figure 13 C truncated to seconds, the 33 reconstructible pairs in order of first appearance and zero-based character rows. See the [calculation notes](research/notes/交叉核对.md).

## Movement samples

After `yarn build` run `yarn capture` and `yarn captions` with local Chrome, FFmpeg and ffprobe. Outputs `.renders/sonnet-movement-cc.mp4` and `.renders/sonnet-movement-en-cc.mp4` each contain 1,957 frames at 1280 × 720 and 30 fps, with independent typesetting, matching captions and original music. These movement samples start later in the story.

`yarn chapters` derives JSON schedules and FFmetadata from four offline editions at 1280 × 720. Export the wedding sequence with `node scripts/album.mjs zh-Hans` and `node scripts/album.mjs en` and check all seventeen guests. Refresh the bilingual table separately with `node scripts/schedule.mjs`. Review chapter frames, differences and estimated reading times beyond still holds in `.renders/schedule.md`. Director timing includes the mark. Rebuild schedules and recapture old reels before assembly. Run `./scripts/kit.ps1` after export for `.renders/sonnet-reading-kit.zip`.

## Sources and release

The [main report](https://openai.com/index/surprising-agent-behavior-in-eim1/) was published on 23 December 2026. The [incident notice](https://openai.com/safety-alignment/misalignment-reports/unexpected-goal-drift-during-use-of-an-internal-model-outside-its-approved-safety-case/) first appeared on 20 December and received updates. Record event, publication, republication and local review dates separately.

Preserve `/openai-a-sonnet-for-another-machine`. Keep shot IDs shared across simplified Chinese, traditional Chinese, English and Japanese. Time each edition to actual reading. Preserve the relationships between the original poem, letters, characters in paintings and music.

Credit [selected originals](public/openai-a-sonnet-for-another-machine/assets/) at the end. The build verifies both language inventories, posts and digests. Keep the research archive ignored and separate from public builds. Public material includes original planning, source indexes, reproducible data processing and tools. Document permissions per asset before distributing pages, films or source materials.
