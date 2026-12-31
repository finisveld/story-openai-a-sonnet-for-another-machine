# Opening studies for A Sonnet for Another Machine

The [current film proof](../README.md#review-the-directed-cut) runs from the newspaper through the silver swan. The film and [web playback](../WEB.md#camera-and-reader) join the title to the assignment with the same 1.6-second series mark. The older studies below preserve the original design and edit for comparison.

## Early horizontal study

`sonnet-reader` · Simplified Chinese · 1920 × 1080 · 60 fps · BT.709

Start with the longer cut to follow *another machine* from Turing's response to the report title. The shorter cut ends on the series mark. Both are narration-free. The web study at that time skipped the series mark.

| Local film | Length | Content |
| --- | --- | --- |
| `.renders/Sonnet-opening-zh-Hans.mp4` | 23.2 s | Newspaper, series mark, bilingual title and footnote |
| `.renders/Sonnet-cold-open-zh-Hans.mp4` | 13.6 s | Newspaper and series mark |

## Picture and sound

- **Frames 0–719** show two columns on one sheet. The quill sits beside the editorial question prompted by Jefferson's lecture. Underline 「十四行诗」, pan to Turing's response beside the valve and underline 「另一台机器」. Paper friction fades to silence in the last second.
- **Frames 720–815** turn the lower-right corner to reveal dark green. Use the [series](../../story-intro/README.md) 1.6-second picture and separate cue. Mute the embedded track.
- **Frames 816–1391** restore *another machine* on paper and extend the English title leftward. Add the footnote, Chinese title and report date in sequence. Group the lines above and below as 4, 4, 4, 2. Start the title cue here. The first [scripted line](../DESIGN.md) remains unrecorded.

## Reproduction

Run from the episode repository root. The tested Windows setup uses Python 3.14, Pillow 13, NumPy 2.5, Node.js 26, `clang++` with a C++17 standard library, FFmpeg 9 and ffprobe. Enable libx264 and AAC encoding.

[Typesetting](press.py) reads `C:/Windows/Fonts` by default. Alternatively set `FINISVELD_FONTS` to a local directory containing `NotoSerifSC-VF.ttf`, `times.ttf`, `timesbd.ttf`, `timesi.ttf`, `OLDENGL.TTF`, `BOD_B.TTF`, `BELLB.TTF` and `georgia.ttf`. These source fonts stay local.

Use the sibling `../story-intro/motion/finisveld-story-1.6s.mp4`. Picture checks run without private audio.

```powershell
node --test opening/camera.test.mjs
python -B opening/film.py --picture-only
python -B opening/film.py --reuse --frames 0 238 322 522 700 720 809 816 1100
```

Inspect `.checks/picture.mp4`, zero-based full-size `.checks/gate-*.png` and `small-*.png` thumbnails. Use `--reuse` after changes to [camera](camera.mjs) or [timeline](timeline.mjs). Rebuild plates and recompile without that option after typesetting, font or [lens](lens.cpp) changes.

Sound generated the paper and title tracks for this cut. Reproducing the mix requires the original WAVs. Audition replacements and adjust levels and edit points in [film.py](film.py).

| Local input | Content |
| --- | --- |
| Sole WAV in `private/take/paper/` | 12 s paper Foley |
| `../story-intro/audio/finisveld-story-1.6s.wav` | 1.6 s series cue with [notice](../../story-intro/NOTICE.md) |
| Sole WAV in `private/take/words/` | 9.6 s title music |

```powershell
python -B opening/film.py
python -B opening/verify.py
```

Both MP4s share one picture encode with separate 48 kHz stereo mixes. [Verification](verify.py) decodes both, checks timing and shared pictures frame by frame, then checks audio length, fade to silence and cue sync. Keep `private/`, `.checks/` and `.renders/` local.

## Historical material

The newspaper is marked 「史料重排」. The columns were written for the film. The pen, inkwell and valve are procedural illustrations. Dates refer separately to lecture and publication. The Chinese right column is marked 「节译」. See [opening evidence](../research/notes/社群资料地图.md#开场史料).

- Jefferson's [first page](https://pmc.ncbi.nlm.nih.gov/articles/PMC2050428/) and [page 1110](https://pmc.ncbi.nlm.nih.gov/articles/PMC2050428/?page=6) document the lecture date, creative conditions and short English quotation.
- The [Computer History Museum timeline](https://www.computerhistory.org/timeline/1949/) dates Turing's response in The Times to 11 June 1949.
- [Report footnote 1](https://openai.com/index/surprising-agent-behavior-in-eim1/#citation-bottom-1) explains the title. The final ¹ points there.
