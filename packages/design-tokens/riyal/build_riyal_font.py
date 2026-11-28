"""Builds apps/web/public/fonts/daab-riyal.woff2: a one-glyph font that draws the official Saudi riyal
symbol (U+20C1) at figure height. It is listed first in every web font stack with unicode-range
U+20C1, so «⃁ 12,400» renders the symbol in the text colour wherever an amount is plain text.

    python -m pip install fonttools brotli
    python packages/design-tokens/riyal/build_riyal_font.py
"""
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path

# Official SAMA symbol, viewBox 0 0 1124.14 1256.39 (y down).
PATHS = [
    "M699.62,1113.02h0c-20.06,44.48-33.32,92.75-38.4,143.37l424.51-90.24c20.06-44.47,33.31-92.75,38.4-143.37l-424.51,90.24Z",
    "M1085.73,895.8c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.33v-135.2l292.27-62.11c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.27V66.13c-50.67,28.45-95.67,66.32-132.25,110.99v403.35l-132.25,28.11V0c-50.67,28.44-95.67,66.32-132.25,110.99v525.69l-295.91,62.88c-20.06,44.47-33.33,92.75-38.42,143.37l334.33-71.05v170.26l-358.3,76.14c-20.06,44.47-33.32,92.75-38.4,143.37l375.04-79.7c30.53-6.35,56.77-24.4,73.83-49.24l68.78-101.97v-.02c7.14-10.55,11.3-23.27,11.3-36.97v-149.98l132.25-28.11v270.4l424.53-90.28Z",
]
W, H = 1124.14, 1256.39
UPM = 1000
HEIGHT = 700  # about the figure height of Alexandria / Sora / IBM Plex
SCALE = HEIGHT / H
SIDE = 50
ADVANCE = round(W * SCALE + 2 * SIDE)

pen = T2CharStringPen(ADVANCE, None)
# x' = SIDE + x*s, y' = (H - y)*s  (flip y so the baseline is at 0)
tpen = TransformPen(pen, (SCALE, 0, 0, -SCALE, SIDE, H * SCALE))
for d in PATHS:
    parse_path(d, tpen)
riyal = pen.getCharString()

empty = T2CharStringPen(0, None)
empty_cs = empty.getCharString()

fb = FontBuilder(UPM, isTTF=False)
fb.setupGlyphOrder([".notdef", "riyal"])
fb.setupCharacterMap({0x20C1: "riyal"})
fb.setupCFF("DaabRiyal-Regular", {"FullName": "Daab Riyal"}, {".notdef": empty_cs, "riyal": riyal}, {})
fb.setupHorizontalMetrics({".notdef": (0, 0), "riyal": (ADVANCE, SIDE)})
fb.setupHorizontalHeader(ascent=900, descent=-250)
fb.setupNameTable({"familyName": "Daab Riyal", "styleName": "Regular"})
fb.setupOS2(sTypoAscender=900, sTypoDescender=-250, usWinAscent=900, usWinDescent=250)
fb.setupPost()

out = Path(__file__).resolve().parents[3] / "apps/web/public/fonts/daab-riyal.woff2"
out.parent.mkdir(parents=True, exist_ok=True)
fb.font.flavor = "woff2"
fb.save(str(out))
print("wrote", out, out.stat().st_size, "bytes")
