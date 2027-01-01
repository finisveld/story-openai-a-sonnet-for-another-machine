"""Subset the OFL print font for our own HTML. Pass the original variable font to refresh."""
from pathlib import Path
from fontTools import subset
import sys

root = Path(__file__).resolve().parents[1]
texts = [f.read_text(encoding='utf-8') for f in (root/'src').rglob('*')
         if f.suffix in {'.astro','.mjs','.ts','.css','.json'} and not f.name.endswith('.test.mjs')]
chars = set(c for c in ''.join(texts) if ord(c) >= 0x3000)
options = subset.Options()
options.flavor = 'woff2'
options.name_IDs = ['*']
font = subset.load_font(str(sys.argv[1]), options, lazy=True)
worker = subset.Subsetter(options=options)
worker.populate(text=''.join(sorted(chars)))
worker.subset(font)
out = root/'public'/'openai-a-sonnet-for-another-machine'/'press'/'reader.woff2'
subset.save_font(font, str(out), options)
print(len(chars), 'characters,', out.stat().st_size, 'bytes')
