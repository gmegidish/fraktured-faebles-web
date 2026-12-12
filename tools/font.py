"""Builds snatcher/font.css, the fixed-width font of the menu edition. Needs fontTools; run only after editing a glyph.

The 5x7 dot patterns of the Apple II text screen, typed in by hand. Lowercase shows as uppercase, as on
the original machine.
"""
import base64
import io
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

DOT = 128
COLUMNS = 7  # five dots of glyph, one blank on each side
ROWS = 8

GLYPHS = """
A     B     C     D     E     F     G     H     I     J
..#.. ####. .###. ####. ##### ##### .#### #...# .###. ....#
.#.#. #...# #...# #...# #.... #.... #.... #...# ..#.. ....#
#...# #...# #.... #...# #.... #.... #.... #...# ..#.. ....#
#...# ####. #.... #...# ####. ####. #.... ##### ..#.. ....#
##### #...# #.... #...# #.... #.... #..## #...# ..#.. ....#
#...# #...# #...# #...# #.... #.... #...# #...# ..#.. #...#
#...# ####. .###. ####. ##### #.... .#### #...# .###. .###.

K     L     M     N     O     P     Q     R     S     T
#...# #.... #...# #...# .###. ####. .###. ####. .###. #####
#..#. #.... ##.## #...# #...# #...# #...# #...# #...# ..#..
#.#.. #.... #.#.# ##..# #...# #...# #...# #...# #.... ..#..
##... #.... #.#.# #.#.# #...# ####. #...# ####. .###. ..#..
#.#.. #.... #...# #..## #...# #.... #.#.# #.#.. ....# ..#..
#..#. #.... #...# #...# #...# #.... #..#. #..#. #...# ..#..
#...# ##### #...# #...# .###. #.... .##.# #...# .###. ..#..

U     V     W     X     Y     Z     0     1     2     3
#...# #...# #...# #...# #...# ##### .###. ..#.. .###. #####
#...# #...# #...# #...# #...# ....# #...# .##.. #...# ....#
#...# #...# #...# .#.#. .#.#. ...#. #..## ..#.. ....# ...#.
#...# #...# #.#.# ..#.. ..#.. ..#.. #.#.# ..#.. ..##. ..##.
#...# #...# #.#.# .#.#. ..#.. .#... ##..# ..#.. .#... ....#
#...# .#.#. ##.## #...# ..#.. #.... #...# ..#.. #.... #...#
.###. ..#.. #...# #...# ..#.. ##### .###. .###. ##### .###.

4     5     6     7     8     9     !     ?     .     ,
...#. ##### ..### ##### .###. .###. ..#.. .###. ..... .....
..##. #.... .#... ....# #...# #...# ..#.. #...# ..... .....
.#.#. ####. #.... ...#. #...# #...# ..#.. ...#. ..... .....
#..#. ....# ####. ..#.. .###. .#### ..#.. ..#.. ..... .....
##### ....# #...# .#... #...# ....# ..#.. ..#.. ..... ..#..
...#. #...# #...# .#... #...# ...#. ..... ..... ..... ..#..
...#. .###. .###. .#... .###. ###.. ..#.. ..#.. ..#.. .#...

:     ;     '     "     -     _     (     )     /     +
..... ..... ..#.. .#.#. ..... ..... ..#.. ..#.. ..... .....
..... ..... ..#.. .#.#. ..... ..... .#... ...#. ....# ..#..
..#.. ..#.. ..#.. .#.#. ..... ..... #.... ....# ...#. ..#..
..... ..... ..... ..... ##### ..... #.... ....# ..#.. #####
..#.. ..#.. ..... ..... ..... ..... #.... ....# .#... ..#..
..... ..#.. ..... ..... ..... ..... .#... ...#. #.... ..#..
..... .#... ..... ..... ..... ##### ..#.. ..#.. ..... .....

*     =     <     >     #     &     [     ]     $     %
..#.. ..... ...#. .#... .#.#. .#... ##### ##### ..#.. ##...
#.#.# ..... ..#.. ..#.. .#.#. #.#.. ##... ...## .#### ##..#
.###. ##### .#... ...#. ##### #.#.. ##... ...## #.#.. ...#.
..#.. ..... #.... ....# .#.#. .#... ##... ...## .###. ..#..
.###. ##### .#... ...#. ##### #.#.# ##... ...## ..#.# .#...
#.#.# ..... ..#.. ..#.. .#.#. #..#. ##... ...## ####. #..##
..#.. ..... ...#. .#... .#.#. .##.# ##### ##### ..#.. ...##

▼
.....
.....
#####
#####
.###.
..#..
.....
"""


def read_glyphs():
    glyphs = {}
    for block in GLYPHS.strip().split("\n\n"):
        names, *rows = block.split("\n")
        for index, character in enumerate(names.split()):
            glyphs[character] = [row.split()[index] for row in rows]
    return glyphs


def outline(rows):
    """One rectangle per horizontal run of dots; the bottom row of the cell stays empty."""
    pen = TTGlyphPen(None)
    for row, dots in enumerate(rows):
        bottom = (len(rows) - 1 - row) * DOT
        start = 0
        for column in range(len(dots) + 1):
            if column < len(dots) and dots[column] == "#":
                continue
            if column > start:
                left, right = (start + 1) * DOT, (column + 1) * DOT
                pen.moveTo((left, bottom))
                pen.lineTo((left, bottom + DOT))
                pen.lineTo((right, bottom + DOT))
                pen.lineTo((right, bottom))
                pen.closePath()
            start = column + 1
    return pen.glyph()


glyphs = read_glyphs()
outlines = {".notdef": outline([]), "space": outline([])}
names = {ord(" "): "space"}
for character, rows in glyphs.items():
    name = f"uni{ord(character):04X}"
    outlines[name] = outline(rows)
    names[ord(character)] = name
    names[ord(character.lower())] = name

builder = FontBuilder(ROWS * DOT, isTTF=True)
builder.setupGlyphOrder(list(outlines))
builder.setupCharacterMap(names)
builder.setupGlyf(outlines)
builder.setupHorizontalMetrics({name: (COLUMNS * DOT, getattr(glyph, "xMin", 0)) for name, glyph in outlines.items()})
builder.setupHorizontalHeader(ascent=7 * DOT, descent=-DOT)
builder.setupNameTable({"familyName": "Fraktured", "styleName": "Regular"})
builder.setupOS2(sTypoAscender=7 * DOT, sTypoDescender=-DOT, usWinAscent=7 * DOT, usWinDescent=DOT)
builder.setupPost(isFixedPitch=1)
builder.font.flavor = "woff"
buffer = io.BytesIO()
builder.save(buffer)

# Embedded, so the page also works when opened straight from disk.
encoded = base64.b64encode(buffer.getvalue()).decode()
Path(__file__).parent.parent.joinpath("snatcher/font.css").write_text(
    "/* Generated by tools/font.py */\n"
    f'@font-face {{ font-family: "Fraktured"; src: url("data:font/woff;base64,{encoded}") format("woff"); }}\n'
)
print(f"{len(glyphs)} glyphs, {len(encoded)} characters")
