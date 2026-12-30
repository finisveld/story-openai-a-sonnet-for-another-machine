# A Sonnet for Another Machine

**Private production repository.** The [asset manifest](public/openai-a-sonnet-for-another-machine/assets/index.json) tracks 17 external images by source and digest. Original files stay outside Git. For the complete edition, restore the authorized `report/` and `community/` directories beside that manifest before building. The build verifies them. See [source and rights notes](NOTICE.md).

Finisveld Story 01 · 给另一个机器的十四行诗

Who can read what a machine writes? The Chinese and English samples follow Turing's 1949 remarks through a letter in a chip optimization task to the readers at the edge of a painting. The bilingual short edition 《第七十七年》 returns to the source of the title. Work continues on the complete nine chapters and feature edit. See the [series principles](../principle/README.md) and [original scene guide](READING.zh-Hans.md).

## Local reading

Run `yarn dev` for the [Chinese sample](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/), [English sample](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/), [Chinese short](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/short/) and [English short](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/en/short/).

Use Node.js 26 and Yarn 4. The repository supplies the prints, paper and fonts for ordinary builds.

```powershell
yarn install --immutable
yarn build
yarn test
yarn check:reader
yarn preview
```

`yarn check:reader` uses installed Chrome or a Chromium executable supplied in `BROWSER_PATH`. The build writes `dist/openai-a-sonnet-for-another-machine/index.html` and self-contained offline editions. Keep `sonnet-reader.html`, `sonnet-reader-en.html`, `sonnet-short.html` and `sonnet-short-en.html` together in `.renders/` for navigation. External sources load only when followed.

Test the bottom-right gear, director playback, contents, language, length and music. Scrolling, clicking the text or hiding the tab pauses playback. Left enters a focused menu, Right returns to its icon and Escape closes one level. Check bookmarks, autoplay restrictions and persistent mute. Verify reduced motion and script-free reading. The [older opening](opening/README.md) retains its pan and underlines. The current page turns a leaf.

## Editorial and engineering references

- [Opening cuts and rendering](opening/README.md) · [Narrative and shots](DESIGN.md) · [Reader and film architecture](WEB.md)
- [Research](research/README.md) · [Community sources](research/notes/社群资料地图.md) · [Café flower readings](research/notes/咖啡馆的花.md) · [Cross-checks](research/notes/交叉核对.md) · [Working agreement](AGENTS.md)

## Illustration and screening

Check [the night crossing](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#night-crossing), [the dress](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#five-stitches) and [the lake](http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/#lake-scroll). Keep report originals in `assets` and generated paintings in `silk`. See [art direction](DESIGN.md#绢本镜头). Reading and director mode share scroll position. Reduced motion uses stills.

After rebuilding all four files run `node tests/letters-to-lake.mjs`, `node tests/illustration-taps.mjs` and `node tests/after-publication.mjs`. Check hit targets, flower positions, signatures, newspapers, sample characters and bilingual recording links. With local report archives also run `node scripts/check-lake.mjs` to compare transcriptions.

To record the poem and the following section run `node scripts/record-chapter.mjs zh eight-initials one-stitch 5` then `node scripts/finish-chapter.mjs zh eight-initials one-stitch`. Substitute `en` in both for English. The output `.renders/cut-<lang>-eight-initials-one-stitch.mp4` retains chapter markers and matching title captions. For chapter nine use `cafe-painting fifteen-marks` or `three-strips two-echoes`.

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

[Score and mastering](docs/score-and-masters.md) covers eleven original cues, four mixes, frame sampling and bilingual nine-chapter export. The current cut has no narration.

## Short films

Set `$env:SONNET_HD='1'` in PowerShell for HD. Build and run `yarn film` with Chrome and FFmpeg. The series opener comes from `../story-intro/motion/finisveld-story-1.6s.mp4`. Only the film inserts it after the reply on the reverse of the newspaper. The reader turns straight to the title.

For separate stages use `node scripts/record-short.mjs 8` and `node scripts/finish-short.mjs`. The number controls recording concurrency. Completed segments are reused according to page and script content. Find the films, captions for nine messages and frame schedules including the opener in `.renders/sonnet-short-film.*` and `.renders/sonnet-short-en-film.*`. The epoch is the first message's position in milliseconds. Preserve real intervals between messages and fade the score over the final 34 seconds.

`src/lib/print-facts.json` indexes seventeen times from report figure 13 C truncated to seconds, the 33 reconstructible pairs in order of first appearance and zero-based character rows. See the [calculation notes](research/notes/交叉核对.md).

## Movement samples

After `yarn build` run `yarn capture` and `yarn captions` with local Chrome, FFmpeg and ffprobe. Outputs `.renders/sonnet-movement-cc.mp4` and `.renders/sonnet-movement-en-cc.mp4` each contain 1,957 frames at 1280 × 720 and 30 fps, with independent typesetting, matching captions and original music. Reserve the series mark for finished films.

`yarn chapters` derives JSON schedules and FFmetadata from four offline editions at 1280 × 720. Export the wedding sequence with `node scripts/album.mjs zh-Hans` and `node scripts/album.mjs en` and check all seventeen guests. Refresh the bilingual table separately with `node scripts/schedule.mjs`. Review chapter frames, differences and estimated reading times beyond still holds in `.renders/schedule.md`. Director timing excludes the opener and future narration. Run `./scripts/kit.ps1` after export for `.renders/sonnet-reading-kit.zip`.

## Sources and release

The [main report](https://openai.com/index/surprising-agent-behavior-in-eim1/) was published on 23 December 2026. The [incident notice](https://openai.com/safety-alignment/misalignment-reports/unexpected-goal-drift-during-use-of-an-internal-model-outside-its-approved-safety-case/) first appeared on 20 December and received updates. Record event, publication, republication and local review dates separately.

Preserve `/openai-a-sonnet-for-another-machine`. Keep shot IDs shared across simplified Chinese, traditional Chinese, English and Japanese. Time each edition to actual reading. Preserve the relationships between the original poem, letters, characters in paintings and music.

Credit [selected originals](public/openai-a-sonnet-for-another-machine/assets/) at the end. The build verifies both language inventories, posts and digests. Keep the research archive ignored and separate from public builds. Public material includes original planning, source indexes, reproducible data processing and tools. Document permissions per asset before distributing pages, films or source materials.
