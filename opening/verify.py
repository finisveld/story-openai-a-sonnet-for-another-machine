"""Compare the two local exports on decoded video frames and PCM sample boundaries."""
from fractions import Fraction
import json
import subprocess as sp

import numpy as np

from film import FF, FPS, FPS_AUDIO, HEIGHT, M, N, OUT, SAMPLES, T, WIDTH, album, load_sound


def inspect(path, frames):
    probe = sp.check_output(['ffprobe', '-v', 'error', '-show_streams', '-of', 'json', str(path)])
    video, sound = json.loads(probe)['streams']
    assert (video['codec_name'], video['width'], video['height']) == ('h264', WIDTH, HEIGHT)
    assert video['pix_fmt'] == 'yuv420p' and video['color_space'] == 'bt709'
    assert Fraction(video['avg_frame_rate']) == FPS and int(video['nb_frames']) == frames
    assert (sound['codec_name'], int(sound['sample_rate']), sound['channels']) == ('aac', FPS_AUDIO, 2)
    for stream in (video, sound):
        assert stream['start_pts'] == 0
        assert int(stream['duration_ts']) * Fraction(stream['time_base']) == Fraction(frames, FPS)

    # Exercise the actual decoder. Check every timestamp as well as the image.
    data = sp.check_output(FF + ['-xerror', '-i', str(path), '-map', '0:v:0',
                                 '-fps_mode', 'passthrough', '-f', 'framecrc', '-'])
    rows = [line.split(b',') for line in data.splitlines() if not line.startswith(b'#')]
    assert [int(row[2]) for row in rows] == list(range(frames))

    # AAC padding can extend beyond the duration specified in the MP4 edit list.
    pcm = load_sound(path)[:frames*SAMPLES]
    assert pcm.shape == (frames*SAMPLES, 2)
    assert np.max(np.abs(pcm)) < 1
    paper = pcm[:N*SAMPLES]
    assert np.max(np.abs(paper)) > .01
    assert np.max(np.abs(paper[-FPS_AUDIO+1024:-1024])) < .0001
    ident = pcm[N*SAMPLES:(N+M)*SAMPLES]
    expected = load_sound(album()[1]) * .59
    similarity = np.corrcoef(ident.ravel(), expected.ravel())[0,1]
    assert similarity > .99, similarity
    if frames > N+M:
        assert np.max(np.abs(pcm[(N+M)*SAMPLES:])) > .01
    print(f'{path.name}: {len(rows)} frames, {len(pcm)} stereo samples, ident correlation {similarity:.5f}')
    return rows


if __name__ == '__main__':
    short = inspect(OUT/'Sonnet-cold-open-zh-Hans.mp4', N+M)
    full = inspect(OUT/'Sonnet-opening-zh-Hans.mp4', N+M+T)
    assert short == full[:len(short)]
    print('Same decoded picture through the final frame of the ident.')
