"""Make the opener on a 60 Hz frame clock. Run from the story repository."""
from pathlib import Path
from ctypes import CDLL, c_void_p, c_int
import argparse
import json
import os
import subprocess as sp

from PIL import Image
import numpy as np

ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'.renders'
BUILD=ROOT/'.checks'
BUMP=ROOT.parent/'story-intro'
FPS=60
WIDTH=1920
HEIGHT=1080
FPS_AUDIO=48000
SAMPLES=FPS_AUDIO//FPS
FF=['ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y']
CLOCK=json.loads(sp.check_output(['node',str(ROOT/'opening/timeline.mjs')]))
N=len(CLOCK['opener'])
T=len(CLOCK['outro'])
M=CLOCK['ident']
assert (FPS,N,M,T)==(CLOCK['fps'],720,96,576)


class Lens:
    def __init__(self):
        self.paper = np.fromfile(BUILD/'paper.raw',dtype='u1').reshape(3200,8320,2)
        self.title = np.fromfile(BUILD/'title.raw',dtype='u1').reshape(3200,6400,2)
        self.red = np.fromfile(BUILD/'note.raw',dtype='u1').reshape(3200,6400)
        self.pixels = np.empty((HEIGHT,WIDTH,3),dtype='u1')
        self.jobs = min(os.cpu_count() or 1,16)
        self.render = CDLL(str(BUILD/('lens.dll' if os.name=='nt' else 'lens.so'))).expose
        self.render.argtypes=[c_void_p,c_int,c_int,c_void_p,c_void_p,c_int,c_void_p,c_int]
        self.render.restype=None

    def at(self,frame):
        if not 0 <= frame < N+M+T:
            raise ValueError(f'Expected a frame from 0 to {N+M+T-1}, got {frame}')
        if N <= frame < N+M:
            pkt = sp.check_output(ident_command(frame-N))
            return np.frombuffer(pkt, dtype='u1').reshape(HEIGHT, WIDTH, 3)
        end=frame>=N+M
        index=frame-N-M if end else frame
        curve=np.array(CLOCK['outro' if end else 'opener'][index],dtype='f4')
        tex=self.title if end else self.paper
        self.render(self.pixels.ctypes.data,WIDTH,HEIGHT,tex.ctypes.data,
                    self.red.ctypes.data if end else None,index,curve.ctypes.data,self.jobs)
        return self.pixels


def compile_lens():
    dll='lens.dll' if os.name=='nt' else 'lens.so'
    sp.run(['clang++','-O3','-march=native','-ffast-math','-shared','-std=c++17',
            *([] if os.name=='nt' else ['-fPIC','-pthread']),
            str(ROOT/'opening/lens.cpp'),'-o',str(BUILD/dll)],check=True)


def album():
    return BUMP/'motion/finisveld-story-1.6s.mp4',BUMP/'audio/finisveld-story-1.6s.wav'


def ident_command(index=None):
    scale = 'scale=in_color_matrix=bt709:out_range=pc'
    filters = scale if index is None else f"select='eq(n,{index})',{scale}"
    return FF+['-i',str(album()[0]),'-vf',filters,'-fps_mode','passthrough',
               '-pix_fmt','rgb24','-f','rawvideo','-']


def load_sound(file):
    data=sp.check_output(FF+['-i',str(file),'-ac','2','-ar',str(FPS_AUDIO),'-f','f32le','-'])
    return np.frombuffer(data,dtype='<f4').reshape(-1,2)


def source(folder):
    found=list(folder.glob('*.wav'))
    if len(found)!=1: raise ValueError(f'Expected exactly one local WAV in {folder}.')
    return load_sound(found[0])


def mix():
    paper=source(ROOT/'private/take/paper')
    motif=source(ROOT/'private/take/words')
    signature=load_sound(album()[1])
    assert len(signature)==M*SAMPLES and len(paper)==N*SAMPLES and len(motif)==T*SAMPLES
    track=np.zeros(((N+M+T)*SAMPLES,2),dtype='<f4')
    def clip(begin,finish,where,gain):
        a,b,c=[round(s*FPS_AUDIO) for s in (begin,finish,where)]
        excerpt=paper[a:b]*10**(gain/20)
        r=min(len(excerpt)//2,round(.068*FPS_AUDIO))
        ramp=np.sin(np.linspace(0,np.pi/2,r))[:,None]**2
        excerpt[:r]*=ramp
        excerpt[-r:]*=ramp[::-1]
        track[c:c+b-a]+=excerpt
    clip(.06,4.56,0,15)
    clip(5.43,9.80,4.66,14)
    clip(9.82,11.07,9.75,12)
    track[N*SAMPLES:(N+M)*SAMPLES]=signature*.59
    track[(N+M)*SAMPLES:]=motif*1.42
    assert np.max(np.abs(track))<.97
    sp.run(FF+['-ar','48000','-ac','2','-f','f32le','-i','-','-c:a','pcm_s24le',
               str(BUILD/'mix.wav')],input=track.tobytes(),check=True)


def export(lens, picture_only=False):
    if not picture_only:
        mix()
    master=OUT/'Sonnet-opening-zh-Hans.mp4'
    short=OUT/'Sonnet-cold-open-zh-Hans.mp4'
    # Cut on a keyframe, so both the long and the ident-ending version share
    # a single video encode. Each soundtrack is trimmed at the sample boundary.
    common=['-c:v','libx264','-crf','15','-preset','veryfast','-threads','12',
            '-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
            '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
            '-force_key_frames','12,13.6','-x264-params','open-gop=0:bframes=0',
            '-movflags','+faststart']
    video=BUILD/'picture.mp4'
    cmd=FF+['-f','rawvideo','-pix_fmt','rgb24','-s','1920x1080','-r','60','-i','-',*common,str(video)]
    with sp.Popen(cmd,stdin=sp.PIPE) as movie_out:
        def part(a,b):
            for i in range(a,b):
                movie_out.stdin.write(memoryview(lens.at(i)))
                if i%120==0:print(f'Exposing frame {i+1} / {N+M+T}',flush=True)
        part(0,N)
        with sp.Popen(ident_command(),stdout=sp.PIPE) as ident:
            for i in range(M):
                pkt=ident.stdout.read(HEIGHT*WIDTH*3)
                if len(pkt)!=HEIGHT*WIDTH*3:raise RuntimeError('Short series ident')
                movie_out.stdin.write(pkt)
            assert not ident.stdout.read(1) and ident.wait()==0
        part(N+M,N+M+T)
        movie_out.stdin.close()
        if movie_out.wait():raise RuntimeError('Video encode failed')
    if picture_only:
        print(video)
        return
    for dst,length in ((master,N+M+T),(short,N+M)):
        sp.run(FF+['-i',str(video),'-i',str(BUILD/'mix.wav'),'-t',str(length/FPS),
                   '-c:v','copy','-c:a','aac','-b:a','256k','-movflags','+faststart',str(dst)],check=True)
        print(dst.name, length, 'frames')


if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--reuse',action='store_true',help='Use existing plates and compiled lens.')
    output = ap.add_mutually_exclusive_group()
    output.add_argument('--frames',nargs='+',type=int,help='Only expose the specified zero-based frames.')
    output.add_argument('--picture-only',action='store_true',help='Write .checks/picture.mp4 without loading any audio.')
    opt=ap.parse_args()
    OUT.mkdir(exist_ok=True)
    BUILD.mkdir(exist_ok=True)
    if not opt.reuse:
        import press
        compile_lens()
        press.plates(BUILD)
    lens=Lens()
    if opt.frames:
        for index in opt.frames:
            img=Image.fromarray(lens.at(index))
            img.save(BUILD/f'gate-{index}.png')
            img.resize((1000,562),Image.Resampling.LANCZOS).save(BUILD/f'small-{index}.png')
    else:
        export(lens, opt.picture_only)
