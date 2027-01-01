"""Verify the delivered audio, timeline, original text and optional movie tracks offline."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import re
import subprocess

import numpy as np
import soundfile as sf

RATE = 48000
STEP = 1600


def require(condition, message):
    if not condition:
        raise ValueError(message)


def probe(path):
    return json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-show_streams', '-show_chapters', '-of', 'json', str(path)]))


def audio_digest(path):
    return subprocess.check_output([
        'ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-i', str(path), '-map', '0:a:0',
        '-c:a', 'copy', '-f', 'hash', '-hash', 'sha256', '-'])


def captions(text):
    def stamp(t):
        h, m, s, ms = map(int, re.split(r'[:,.]', t))
        return ((h * 60 + m) * 60 + s) * 1000 + ms
    previous = 0
    result = []
    for block in text.lstrip('\ufeff').strip().split('\n\n'):
        if block == 'WEBVTT':
            continue
        lines = block.splitlines()
        if lines[0].isdigit():
            lines = lines[1:]
        a, b = [stamp(part) for part in lines[0].split(' --> ')]
        require(previous <= a < b and len(lines) > 1, 'Invalid subtitles at ' + lines[0])
        result.append((a, b, '\n'.join(lines[1:])))
        previous = b
    return result


def check_movie(movie, timing):
    info = probe(movie)
    tracks = [s for s in info['streams'] if s['codec_type'] == 'subtitle']
    video, audio = info['streams'][:2]
    lang = 'eng' if timing['language'] == 'en' else 'zho'
    width, height = (3840, 2160) if movie.name == 'film-4k.mp4' else (1920, 1080)
    require((video['width'], video['height']) == (width, height) and
            video['avg_frame_rate'] == '30/1' and int(video['nb_frames']) == timing['frames'],
            'Wrong picture format')
    require(len(info['chapters']) == len(timing['scenes']), 'Wrong number of chapters')
    check_audio(audio, timing['frames'])
    require(audio_digest(movie) == audio_digest(movie.parent / 'mix.m4a'), 'Film audio differs from the mix')
    require(len(tracks) == 2 and all(t['disposition']['default'] == 0 and
            t['tags']['language'] == lang for t in tracks), 'Wrong subtitle selection')
    for i, name in enumerate(['picture.vtt', 'voice.vtt']):
        extracted = subprocess.check_output(['ffmpeg', '-nostdin', '-v', 'error', '-i', str(movie),
                                             '-map', f'0:s:{i}', '-f', 'srt', '-'])
        expected = captions((movie.parent / name).read_text(encoding='utf8'))
        actual = captions(extracted.decode('utf8').replace('\r', ''))
        require(actual == expected, f'{name} differs after muxing {movie.name}')
    print(movie.name, f'{width}x{height}', len(info['chapters']), 'chapters, both caption tracks match')


def check_audio(track, frames):
    require(track['codec_name'] == 'aac' and track['channels'] == 2 and
            track['time_base'] == '1/48000' and track['start_pts'] == 0 and
            track['duration_ts'] == frames * STEP, 'Audio is off the picture clock')


def silence(track, end):
    require(track.tell() <= end <= len(track), 'Samples outside track or overlap at ' + str(end))
    while track.tell() < end:
        require(not track.read(min(end - track.tell(), RATE * 15), dtype='int32').any(),
                'Unexpected sound before sample ' + str(end))


def check(cache, folder, movies):
    timing = json.loads((folder / 'timing.json').read_bytes())
    language = timing['language']
    require((timing['fps'], timing['rate'], timing['first']) == (30, RATE, 0), 'Wrong time base')
    ids = ['short'] if 'short' in timing['stem'] else [f'{i:02}' for i in range(1, 10)]
    plans = [json.loads((cache / f'{language}-{name}.json').read_bytes()) for name in ids]
    scenes = [scene for plan in plans for scene in plan['scenes']]
    for scene, stamp in zip(scenes, timing['scenes'], strict=True):
        require(all(scene[field] == stamp[field] for field in ['id', 'start', 'end']), 'Scene mismatch')
    cues = [cue for scene in scenes for cue in scene['cues']]
    text = (folder / 'narration.txt').read_text(encoding='utf8').strip().split('\n\n')
    require(text == [c['text'] for c in cues], 'Words changed in the transcript')
    sheet = list(csv.DictReader((folder / 'cues.csv').read_text(encoding='utf-8-sig').splitlines()))
    subs = captions((folder / 'voice.vtt').read_text(encoding='utf8'))
    require(subs == captions((folder / 'voice.srt').read_text(encoding='utf8')), 'Sidecars differ')
    count = timing['frames'] * STEP
    check_audio(probe(folder / 'mix.m4a')['streams'][0], timing['frames'])
    mix = sf.info(folder / 'mix.wav')
    require((mix.samplerate, mix.frames, mix.channels, mix.subtype) == (RATE, count, 2, 'PCM_24'),
            'Wrong mix length or format')
    last = 0
    peak = 0
    gains = []
    with sf.SoundFile(folder / 'voice.wav') as film, sf.SoundFile(folder / 'listen.wav') as review, \
            sf.SoundFile(folder / 'mix.wav') as stereo:
        for track, length in [(film, count), (review, timing['listenSamples'])]:
            require((track.samplerate, len(track), track.channels, track.subtype) == (RATE, length, 1, 'PCM_24'),
                    'Wrong voice length or format')
        for cue, take, row in zip(cues, timing['takes'], sheet, strict=True):
            key = cue['key']
            start, end = take['start'], take['end']
            name = hashlib.sha256(cue['spoken'].encode()).hexdigest()[:20]
            source = sf.info(cache / language / (name + '.wav'))
            require(key == take['key'] == row['ID'] and name == cue['take'] == take['file'] == row['Take']
                    and row['Dialogue'] == cue['text'], 'Unexpected performance at ' + key)
            require(start == cue['start'] * STEP == int(row['Start sample']) and end == int(row['End sample'])
                    and end <= cue['end'] * STEP and source.frames == end - start and source.samplerate == RATE,
                    'Retimed or truncated performance at ' + key)
            silence(film, start)
            silence(review, take['listen'])
            x = film.read(end-start, dtype='int32')
            require(np.array_equal(x, review.read(end-start, dtype='int32')), 'Audition differs at ' + key)
            volume = max(abs(int(x.min())), int(x.max())) / 2**31
            require(.01 < volume < .8, 'Check level at ' + key)
            peak = max(peak, volume)
            # Recover the dry voice gain from the centre of the actual mix. Even a small
            # sync error or a superseded reading destroys the sample correlation.
            stereo.seek(start)
            pair = stereo.read(end-start, dtype='float32')
            voice = x.astype(np.float32) / 2147483648.
            centre = (pair[:,0] + pair[:,1]) * .5
            gain = float(np.dot(voice, centre) / np.dot(voice, voice))
            require(.8 < gain < 1.2, 'Check dialogue sync or level at ' + key)
            gains.append(gain)
            require(last < len(subs) and subs[last][0] == round(start/48), 'Caption start at ' + key)
            first = last
            while last < len(subs) and subs[last][0] < round(end/48):
                last += 1
            body = ''.join(line for a, b, line in subs[first:last])
            require(''.join(body.split()) == ''.join(cue['text'].split()) and
                    subs[last-1][1] == round(start/48) + round((end-start)/48) + 100, 'Caption text or end at ' + key)
        silence(film, count)
        silence(review, timing['listenSamples'])
    require(last == len(subs), 'Unexpected trailing captions')
    print(folder.name, len(cues), 'takes,', len(subs), 'captions,', count, 'samples, peak', round(peak, 4),
          'all gaps silent, dialogue gain', round(min(gains), 3), 'to', round(max(gains), 3), flush=True)
    for movie in movies:
        check_movie(folder / movie, timing)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path)
    parser.add_argument('folders', type=Path, nargs='+')
    parser.add_argument('--movie', choices=['film-4k.mp4', 'preview-1080p.mp4'], action='append', default=[])
    args = parser.parse_args()
    for folder in args.folders:
        check(args.cache, folder, args.movie)
