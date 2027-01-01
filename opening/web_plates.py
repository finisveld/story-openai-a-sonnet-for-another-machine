"""Reprint our existing film engravings with a separate tiled paper stock."""
from pathlib import Path
import numpy as np
from PIL import Image
import press

OUT = Path(__file__).resolve().parents[1] / 'public' / 'openai-a-sonnet-for-another-machine' / 'press'
OUT.mkdir(parents=True, exist_ok=True)
press.S = 3
for draw in [press.quill, press.valve]:
    plate = press.Press(480, 560, 240, 320)
    draw(plate)
    ink = plate.sheet.crop(plate.sheet.getbbox())
    image = Image.new('RGBA', ink.size, (35, 26, 15))
    image.putalpha(ink.point(lambda x: min(x * 1.08, 255)))
    image.thumbnail((1100, 1176), Image.Resampling.LANCZOS)
    image.save(OUT / f'{draw.__name__}.webp', method=6, lossless=True)

# Wrap every scale of fibres before interpolation so no joints show on wide pages.
rng = np.random.default_rng(19490609)
size = 768
def fibres(nx, ny):
    grain = np.tile(rng.normal(0, 1, (ny, nx)).astype('float32'), (3,3))
    patch = Image.fromarray(grain).resize((size*3, size*3), Image.Resampling.BICUBIC)
    return np.array(patch)[size:2*size, size:2*size]

tone = (241 + fibres(7, 5)*1.8 + fibres(68, 45)*1.4 + fibres(93, 425)*3.1
        + fibres(288, 140)*2.3 + rng.normal(0, 4.1, (size, size)))
paper = np.stack((tone, tone-12, tone-37), axis=-1).clip(0,255).astype('uint8')
Image.fromarray(paper).save(OUT/'paper.webp', method=6, quality=91)
