# A Sonnet for Another Machine · Film covers

Open [index.html](index.html) locally for the Chinese cover. Append `?lang=en` to its URL for [English](index.html?lang=en). Both editions use the vermilion postage design. The stamp pairs the quill and valve from the opening with a postmark spanning 77 years. The SVG titles have separate line breaks and spacing.

Run `node cover/render.mjs` from the story root with the project's Playwright Core and Chrome. Set `BROWSER_PATH` to select another Chromium executable. The renderer checks the titles, frame bounds and Chinese font offline before capture. No reader build or report images are needed.

| Edition | 3840 × 2160 PNG | 1920 × 1080 JPEG |
| --- | --- | --- |
| Chinese | `.renders/covers/sonnet-zh.png` | `.renders/covers/sonnet-zh.jpg` |
| English | `.renders/covers/sonnet-en.png` | `.renders/covers/sonnet-en.jpg` |
| Chinese overview | `.renders/covers/sonnet-zh-short.png` | `.renders/covers/sonnet-zh-short.jpg` |
| English overview | `.renders/covers/sonnet-en-short.png` | `.renders/covers/sonnet-en-short.jpg` |

Run `node cover/render.mjs short` for the [Chinese](index.html?cut=short) and [English](index.html?lang=en&cut=short) short covers. They keep the postage design and add a parenthesized overview label above the title. The default command renders only the full covers.

The Chinese type uses the reader's Noto Serif SC subset (SIL Open Font License, see `OFL.txt` beside `reader.woff2`). The cover looks in the episode's press directory first and also supports the earlier `public/press/` layout. Use system Times New Roman for the English title and series credit to match these renders. Keep renders local under the [story's production terms](../NOTICE.md).

## Alternate cover studies

Open the same page with an art parameter. Add `&lang=en` for English.

| URL suffix | Illustration | Palette |
| --- | --- | --- |
| `?art=post` | A stamp pairs the reader’s [opening engravings](../opening/web_plates.py) with a 77-year cancellation. | Vermilion, ivory and ink |
| `?art=book` | Two luminous sets of pages meet at a single spine. | Midnight blue, cyan and violet |
| `?art=dusk` | A red sail crosses the lake below the setting sun. The Chinese title reads vertically from the right column. | Apricot, rose and plum |

Run `node cover/render.mjs --studies` to render all three designs in both languages. Find `sonnet-<art>-<lang>.png`, the matching JPEGs and `comparison.jpg` under `.renders/covers/studies/`. The sheet follows the table from top to bottom, Chinese on the left and English on the right. The earlier silver swan illustration remains available at [index.html?art=lake](index.html?art=lake).
