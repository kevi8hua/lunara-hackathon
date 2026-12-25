"""Subset the display face to the characters a game really uses.
usage: python3 fonts.py <source.ttf> <out.woff2> <file or folder>..."""
import sys, os, glob
from fontTools import subset
from fontTools.ttLib import TTFont

src, out, places = sys.argv[1], sys.argv[2], sys.argv[3:]
text = set('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz .,:;!?+-/%()·×「」，。：；！？、（）%')
for p in places:
    for f in (glob.glob(p + '/**/*', recursive=True) if os.path.isdir(p) else [p]):
        if f.endswith(('.js', '.html')): text |= {c for c in open(f, encoding='utf8').read() if '\u3000' <= c <= '\u9fff' or '\uff00' <= c <= '\uffef'}
font = TTFont(src); have = set(font.getBestCmap()); miss = sorted(c for c in text if ord(c) not in have)
o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['kern']; o.hinting = False; o.desubroutinize = True; o.name_IDs = [0, 1, 2, 13, 14]
s = subset.Subsetter(o); s.populate(unicodes=[ord(c) for c in text]); s.subset(font); subset.save_font(font, out, o)
print(len(text), 'characters', os.path.getsize(out) // 1024, 'KB', 'missing:', ''.join(miss))
