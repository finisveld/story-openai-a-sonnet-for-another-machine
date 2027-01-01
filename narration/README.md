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

## Record a revision

Run commands from the repository root. Prepare the four offline pages, chapter schedules and preflight as described in [Score and mastering](../docs/score-and-masters.md). Keep all four sheets from one picture build. Use PowerShell 7, Node, Chrome, FFmpeg, ffprobe and a Python environment with NumPy, SciPy, SoundFile and pyloudnorm.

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
