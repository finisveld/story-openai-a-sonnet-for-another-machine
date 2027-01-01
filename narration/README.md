# Narration for A Sonnet for Another Machine

The [Chinese](zh-Hans/01.md) and [English](en/01.md) scripts each follow their own picture clock through nine chapters. [Year Seventy-Seven in Chinese](zh-Hans/short.md) and [in English](en/short.md) have their own readings and timing. For local listening, open `.renders/narration/index.html` in Chrome. The page works offline. Search for a line, select it, then switch to the picture. **Solo voice** keeps the same position in the film while muting the original score.

## The page and the performance

A second-level heading is the exact shot ID. A blockquote gives direction or explains a silence. Only the text after the vertical bar is dialogue. The two numbers before it specify the opening and closing seconds of a recording window relative to the first frame of the scene. The take starts on that clock. Its measured duration sets the actual end. The reader holds the opening question, reply, title and 48-frame series signature without narration. Leave the nine messages, the final reading of the page and the ending to the audience.

Keep the records and captions in the original orthography. Local `readings.json` files supply literal pronunciation hints exclusively to the speech engine. Exact lines take precedence over phrase hints. Check both the affected passage and any other occurrences before accepting a change. Preserve the distinction between quotations, translations, reconstructions and interpretation in the [source guide](../README.md).

| Chapter | Chinese | English |
| --- | --- | --- |
| 1 | [01](zh-Hans/01.md) | [01](en/01.md) |
| 2 | [02](zh-Hans/02.md) | [02](en/02.md) |
| 3 | [03](zh-Hans/03.md) | [03](en/03.md) |
| 4 | [04](zh-Hans/04.md) | [04](en/04.md) |
| 5 | [05](zh-Hans/05.md) | [05](en/05.md) |
| 6 | [06](zh-Hans/06.md) | [06](en/06.md) |
| 7 | [07](zh-Hans/07.md) | [07](en/07.md) |
| 8 | [08](zh-Hans/08.md) | [08](en/08.md) |
| 9 | [09](zh-Hans/09.md) | [09](en/09.md) |

## Finish one edition

Run commands from the repository root. Prepare the four offline pages, chapter schedules and preflight as described in [Score and mastering](../docs/score-and-masters.md). Keep all four sheets from one picture build. Use PowerShell 7, Node, Chrome, FFmpeg, ffprobe and a Python environment with NumPy, SciPy, SoundFile and pyloudnorm.

```powershell
yarn film:prepare
yarn film:preflight
yarn film zh short
yarn film en full
```

Choose one language (`zh` or `en`) and one cut (`short` or `full`). The command checks the script, selects the takes and stops before any purchase if a recording is missing. Add **`--submit`** only to authorize paid synthesis of the missing lines through MOSS. After the last take, the same command checks the actual recording windows, builds and tests the mix, renders the prepared Web Film picture or reuses cached blocks, adds both optional caption tracks and reopens the film to check the timing, sound and text. It replaces the local MP4 only after verification. Rerun the command to resume after an interruption. Publication is separate.

| Option | Local result for `zh short` |
| --- | --- |
| `--candidate` | `.web-film/screenings/zh-short/film-4k.mp4` with review evidence |
| Default | `.renders/narration/zh-short/film-4k.mp4` at 3840 × 2160 |
| `--listen-only` | `.renders/narration/listen-only/zh-short/` with voice, mix, transcript and caption files. Skips picture work. |
| `--preview` | `.renders/narration/preview/zh-short/preview-1080p.mp4` at 1920 × 1080 |

Select `--workers 3` to use three capture workers or `--encoder nvenc` for NVIDIA encoding. The defaults are two workers and automatic encoder selection. The page, browser version, edit, density and encoder settings determine which picture cache is eligible. The picture must decode with the expected frame count and dimensions. Leave the reader and recorder unchanged during a run. Complete one capture of a given edition before starting another at a different density in the same studio.

Use `--python PATH` to select a Python interpreter. By default the command uses the local `.cache/voice-tools` environment if present, then `python` on PATH. The optional `--studio PATH` selects a private project root containing `.renders`. For a full feature, its recorder sources must match the checkout. Audio and films are written in the current checkout. Refresh the four-edition listening room and printable script after an edit with the two commands below under **Assemble and check**.

## Inspect plans or record individual revisions

These lower-level operations are useful for diagnosing a changed line or inspecting a batch before any purchases. Use the command above for the complete handoff.

```powershell
$studio = '.renders'
$cache = '.cache/sonnet-voice'
$out = '.renders/narration'
node scripts/narration.mjs $studio
foreach ($lang in 'zh','en') {
    node scripts/voice-plan.mjs $studio $cache $lang 01 02 03 04 05 06 07 08 09 short
    if ($LASTEXITCODE) { throw 'Check timing and readings' }
}
$plans = Get-ChildItem -LiteralPath $cache -Filter '*.json' |
    Where-Object Name -Match '^(zh|en)-(0[1-9]|short)\.json$'
./scripts/record-narration.ps1 -Plan $plans.FullName
```

The final command reports the number of new recordings without contacting the service. To submit those takes through the workspace MOSS API, add `-Submit`. The wrapper uses the Chinese and English voices selected for *Mathematics in 2026* with `moss-tts-2.0-pro-preview`. Keep authentication and the voice configuration in the shared MOSS tool. The input is one spoken line per request. The cache is scoped to this voice pair and model. Choose a separate cache for a different voice or model. Unchanged inputs reuse the existing recordings. An unresolved request leaves a marker and prevents an automatic retry. Confirm its outcome before resubmitting.

## Assemble and check

```powershell
foreach ($lang in 'zh','en') {
    foreach ($cut in 'short','full') {
        python scripts/voice-master.py $cache $out $lang $cut
        if ($LASTEXITCODE) { throw 'Check the take and its window' }
        node scripts/voice-mix.mjs $studio "$out/$lang-$cut"
        if ($LASTEXITCODE) { throw 'Check picture and audio clocks' }
        python scripts/check-narration.py $cache "$out/$lang-$cut"
        if ($LASTEXITCODE) { throw 'Check narration' }
    }
}
node scripts/print-narration.mjs $cache $out
node scripts/listening-room.mjs $studio $cache $out
```

The dry master is mono 48 kHz, 24-bit PCM. Each picture frame occupies 1,600 samples. A take keeps its speech speed and has a target level of −18.9 LUFS with peak headroom. The stereo mix lowers the existing score by up to 4.6 dB for speech. It uses a 480 ms fade down and a 1.32 s recovery, bridging gaps between nearby phrases. The 1.6-second series mark stays on the original clock. The compact listening copy shortens gaps only. To change the bed level, edit the gain in `duck` and repeat the mix and mux steps with the existing voice tracks.

The printable bilingual script is `recorded-script.pdf` in the output root. Each contents entry links to the first line of a chapter. The two times under a line ID are the actual start and end of the selected take in the film. The timecode in the compact listening copy is different.

| File in each edition directory | Use |
| --- | --- |
| `listen.mp3`, `listen.wav` | Continuous read for listening or text review |
| `voice.wav` | Isolated, timed voice for an edit beginning at picture frame zero |
| `mix.wav`, `mix.m4a` | Timed stereo PCM and AAC with the original soundtrack |
| `narration.txt`, `cues.csv`, `timing.json` | Spoken script, cue sheet and exact sample offsets |
| `voice.srt`, `voice.vtt` | Narration subtitles on the film clock |
| `screen.html` | Offline picture used by the listening page |
| `film-4k.mp4` | Native 3840 × 2160 picture, stereo mix and two optional text tracks |

Use the original reels from the matching [local export](../docs/score-and-masters.md#local-export). The first argument of the dubbing command is the studio root **containing** its `.renders` directory. Use `.` for the standard checkout. Use the same preview setting for capture and assembly. No picture is scaled during dubbing.

```powershell
$folders = 'zh-short','en-short','zh-full','en-full' | ForEach-Object { "$out/$_" }
node scripts/dub-film.mjs . @folders
python scripts/check-narration.py $cache @folders --movie film-4k.mp4
node scripts/listening-room.mjs $studio $cache $out
```

The checker compares the dry track with the listening WAV sample for sample, checks silent gaps, take identities and lengths, and compares both embedded text tracks with the original captions. Listen for names, homophones and quoted verse in context. Keep caches, review pages, generated audio and private films outside Git and the public tree.
