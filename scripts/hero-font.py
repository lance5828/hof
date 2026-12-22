"""Cut the few glyphs of the home headline out of Archivo so they can be inlined in the HTML.

  python scripts/hero-font.py      needs fonttools and brotli

Re-run after changing the headline. A letter missing from the cut falls back to full Archivo.
"""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HEADLINE = 'Above it all, in Tagaytay'
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src' / 'assets' / 'archivo-hero.woff2'

font = TTFont(ROOT / 'public' / 'fonts' / 'archivo-100_900-normal.woff2')
options = subset.Options(layout_features=['kern', 'mark', 'ccmp'], hinting=False, name_IDs=[1, 2])
cut = subset.Subsetter(options)
cut.populate(text=HEADLINE)
cut.subset(font)
# The weight never changes; the width still opens from 112 to 125 as the fog clears.
font = instantiateVariableFont(font, {'wght': 800, 'wdth': (112, 112, 125)})
font.flavor = 'woff2'
font.save(OUT)
print(OUT.name, OUT.stat().st_size, 'bytes')
