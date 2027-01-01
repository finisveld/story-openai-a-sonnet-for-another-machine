"""Lay the original takes on the director clock and make a separate gap-shortened audition."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile

import numpy as np
import pyloudnorm as pyln
from scipy.signal import resample_poly
import soundfile as sf

RATE = 48000
FPS = 30
STEP = RATE // FPS
METER = pyln.Meter(RATE)
CHAPTERS = [f'{i:02}' for i in range(1, 10)]


def read_take(folder, cue):
    name = hashlib.sha256(cue['spoken'].encode()).hexdigest()[:20]
    if name != cue['take'] or (folder / f'{name}.txt').read_text(encoding='utf8') != cue['spoken']:
        raise ValueError('Reading mismatch at ' + cue['key'])
    data, rate = sf.read(folder / f'{name}.wav', dtype='float32', always_2d=True)
    if rate != RATE or len(data) < RATE // 2 or not np.isfinite(data).all():
        raise ValueError('Invalid audio for ' + cue['key'])
    audio = data.mean(axis=1)
    # Use the dialogue level of Mathematics in 2026, with extra peak margin for the film score.
    loudness = METER.integrated_loudness(audio)
    peak = np.max(np.abs(resample_poly(audio, 4, 1)))
    if not np.isfinite(loudness) or peak < .01:
        raise ValueError('Silent take at ' + cue['key'])
    gain = min(10 ** ((-18.9 - loudness) / 20), .78 / float(peak))
    audio *= gain
    audio[:96] *= np.linspace(0, 1, 96)
    audio[-288:] *= np.linspace(1, 0, 288)
    return audio, round(loudness + 20 * np.log10(gain), 2)


def stamp(ms, sep=','):
    minutes, tail = divmod(int(ms), 60000)
    return f'{minutes // 60:02}:{minutes % 60:02}:{tail // 1000:02}{sep}{tail % 1000:03}'


def phrases(text, en):
    # Preserve punctuation and language-specific word spacing. Prefer complete thoughts.
    tokens = re.findall(r'\S+\s*', text) if en else re.findall(
        r'(?:[a-zA-Z]+(?: [a-zA-Z]+)*|.)[，。！？、」』”）…》.!?,]*\s*', text)
    ideal, limit = (50, 76) if en else (17, 28)
    best = [(0, [])]
    for end in range(1, len(tokens) + 1):
        options = []
        for i in range(end - 1, -1, -1):
            line = ''.join(tokens[i:end]).strip()
            if len(line) > limit and i < end - 1:
                break
            price, earlier = best[i]
            cost = ((len(line) - ideal) / ideal) ** 2 + .16
            if end < len(tokens):
                if re.search(r'[。.!?！？][”」』]?$', line):
                    cost -= .12
                elif not re.search('[,，、…]$', line):
                    cost += .52 if en else 2.5
                if line.endswith(('「', '“', '《', ' E', ' I')):
                    cost += 4
            options.append((price + cost, earlier + [line]))
        best.append(min(options, key=lambda pair: pair[0]))
    return best[-1][1]


def wrap(line, en):
    # An English quotation embedded in the Chinese script uses Latin line lengths.
    en = en or not re.search(r'[\u3400-\u9fff]', line)
    width = 42 if en else 19
    if len(line) <= width:
        return line
    def cost(n):
        bad = int(line[n-1] in '「《“' or line[n] in '」，。？！、”》.,!?')
        pause = int(line[n-1] in '，。,！？')
        excess = max(0, len(line[:n].rstrip()) - width, len(line[n:].lstrip()) - width)
        return abs(n - len(line) / 2) + 20 * bad + 8 * excess - (3 if en else 6) * pause
    places = [i for i in range(1, len(line)) if line[i] == ' ' or
              (not en and not re.match(r'[A-Za-z]{2}',line[i-1:i+1]))]
    if not places:
        return line
    pivot = min(places, key=cost)
    return line[:pivot].strip() + '\n' + line[pivot:].strip()


def captions(audio, text, en, start):
    parts = phrases(text, en)
    # Look for actual low-energy pauses close to the phrase boundaries in this recording.
    power = (audio[:len(audio)//480*480].reshape(-1,480) ** 2).mean(axis=1)
    levels = 10 * np.log10(np.convolve(power, np.ones(7) / 7, 'same') + 1e-10)
    pos = np.arange(len(levels)) * 10
    duration = round(len(audio) / 48)
    total = sum(map(len, parts))
    marks, length = [0], 0
    for i, line in enumerate(parts[:-1]):
        length += len(line)
        guess = duration * length / total
        cost = np.maximum(levels, -56) + 24 * ((pos - guess) / 640) ** 2
        allowed = (pos >= marks[-1] + 850) & (pos <= duration - 850 * (len(parts)-i-1))
        if not allowed.any():
            parts, marks = [text], [0]
            break
        marks.append(int(pos[allowed][np.argmin(cost[allowed])]))
    marks.append(duration + 100)
    offset = round(start / 48)
    return [(offset + a, offset + b, wrap(line, en)) for a,b,line in zip(marks, marks[1:], parts)]


def gap(track, frames):
    if frames < 0:
        raise ValueError('Overlapping voice regions')
    while frames:
        count = min(frames, RATE * 5)
        track.write(np.zeros(count, dtype='float32'))
        frames -= count


def write_subtitles(folder, subs):
    if any(a[1] > b[0] for a,b in zip(subs, subs[1:])):
        raise ValueError('Overlapping captions')
    if any(a >= b or re.search(r'^[。！？，、》」』”.,!?]',line,re.M) for a,b,line in subs):
        raise ValueError('Check subtitle wrapping')
    for ext, sep in [('srt', ','), ('vtt', '.')]:
        with (folder / ('voice.' + ext)).open('w', encoding='utf8', newline='\n') as out:
            if ext == 'vtt':
                out.write('WEBVTT\n\n')
            for i, (a,b,line) in enumerate(subs, 1):
                if ext == 'srt':
                    out.write(f'{i}\n')
                out.write(f'{stamp(a,sep)} --> {stamp(b,sep)}\n{line}\n\n')


def assemble(cache, plans, stage):
    lang = plans[0]['language']
    stem = plans[0]['stem']
    if any(p['language'] != lang or p['stem'] != stem or p['fps'] != FPS for p in plans):
        raise ValueError('Mixed editions')
    first = plans[0]['scenes'][0]['start']
    stop = plans[-1]['scenes'][-1]['end']
    master = dict(language=lang, stem=stem, rate=RATE, fps=FPS, first=first, frames=stop-first,
                  scenes=[], takes=[])
    subs, paragraphs = [], []
    count = 0
    with sf.SoundFile(stage/'voice.wav', 'w', RATE, 1, subtype='PCM_24') as film, \
         sf.SoundFile(stage/'listen.wav', 'w', RATE, 1, subtype='PCM_24') as listen, \
         (stage/'cues.csv').open('w', encoding='utf-8-sig', newline='') as csv_file:
        sheet = csv.writer(csv_file)
        sheet.writerow(['ID','Chapter','Scene','Start','End','Start sample','End sample','Take','Dialogue'])
        for plan in plans:
            for scene in plan['scenes']:
                a, b = scene['start'] - first, scene['end'] - first
                if a != count or b <= a:
                    raise ValueError('Discontinuous picture at ' + scene['id'])
                count = b
                master['scenes'].append(dict(id=scene['id'], chapter=plan['number'], start=a, end=b))
                for i,cue in enumerate(scene['cues']):
                    x, lufs = read_take(cache/lang, cue)
                    start = (cue['start'] - first) * STEP
                    end = start + len(x)
                    hold = scene.get('hold')
                    if hold and end > (hold[0]-first)*STEP and start < (hold[1]-first)*STEP:
                        raise ValueError(f"Reserved interval at {cue['key']}")
                    if start < a*STEP or end > min(cue['end'] - first,b)*STEP:
                        raise ValueError(f"Performance outside window at {cue['key']}: {len(x)/RATE:.3f}s")
                    gap(film, start - film.tell())
                    film.write(x)
                    # Compress only time between recordings on the review copy.
                    if listen.tell():
                        gap(listen, round(RATE * (.43 if i else .92)))
                    else:
                        gap(listen, RATE // 5)
                    audition = listen.tell()
                    listen.write(x)
                    subs.extend(captions(x, cue['text'], lang == 'en', start))
                    master['takes'].append(dict(key=cue['key'], start=start, end=end, listen=audition,
                                                file=cue['take'], lufs=lufs))
                    sheet.writerow([cue['key'], plan['title'], scene['id'], stamp(round(start/48),'.'),
                                    stamp(round(end/48),'.'), start, end, cue['take'], cue['text']])
                    paragraphs.append(cue['text'])
        gap(film, (stop-first)*STEP - film.tell())
        gap(listen, RATE * 4 // 5)
        master['listenSamples'] = listen.tell()
    if not subs or subs[-1][1] > (stop-first)*1000/FPS:
        raise ValueError('Invalid caption range')
    if ''.join(''.join(line.split()) for a,b,line in subs) != ''.join(''.join(p.split()) for p in paragraphs):
        raise ValueError('Subtitle text differs from the narration')
    write_subtitles(stage, subs)
    (stage/'narration.txt').write_text('\n\n'.join(paragraphs)+'\n', encoding='utf8')
    (stage/'timing.json').write_text(json.dumps(master, ensure_ascii=False, indent=2)+'\n',encoding='utf8')
    subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-i',str(stage/'listen.wav'),
                    '-c:a','libmp3lame','-b:a','160k',str(stage/'listen.mp3')],check=True)
    print(lang, len(paragraphs), 'takes,',len(subs),'captions,',stop-first,'frames,',
          stamp(round(master['listenSamples']/48),'.'),'audition',flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('language', choices=('zh', 'en'))
    parser.add_argument('cut', choices=['short', 'full', *CHAPTERS])
    args = parser.parse_args()
    parts = CHAPTERS if args.cut == 'full' else [args.cut]
    plans = [json.loads((args.cache / f'{args.language}-{n}.json').read_bytes()) for n in parts]
    if [p['number'] for p in plans] != ['S' if n == 'short' else n for n in parts]:
        raise ValueError('Unexpected chapter order')
    dest = args.output / (args.language + '-' + args.cut)
    dest.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=dest) as folder:
        stage = Path(folder)
        assemble(args.cache, plans, stage)
        for path in stage.iterdir():
            path.replace(dest / path.name)


if __name__ == '__main__':
    main()
