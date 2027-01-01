# A Sonnet for Another Machine · Film covers

Open [index.html](index.html) locally for the Chinese cover. Append `?lang=en` to its URL for [English](index.html?lang=en). Both editions use the same original Canvas illustration. Fourteen gold traces cross the silver swan's wing, and the point of light below its bill returns in the lake. The SVG titles have separate line breaks and spacing.

Run `node cover/render.mjs` from the story root with the project's Playwright Core and Chrome. Set `BROWSER_PATH` to select another Chromium executable. The renderer checks the titles, frame bounds and Chinese font offline before capture. No reader build or report images are needed.

| Edition | 3840 × 2160 PNG | 1920 × 1080 JPEG |
| --- | --- | --- |
| Chinese | `.renders/covers/sonnet-zh.png` | `.renders/covers/sonnet-zh.jpg` |
| English | `.renders/covers/sonnet-en.png` | `.renders/covers/sonnet-en.jpg` |

The Chinese type uses the reader's Noto Serif SC subset (SIL Open Font License, see `OFL.txt` beside `reader.woff2`). The cover looks in the episode's press directory first and also supports the earlier `public/press/` layout. Use system Times New Roman for the English title and series credit to match these renders. Keep renders local under the [story's production terms](../NOTICE.md).
