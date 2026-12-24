#!/usr/bin/env python3
"""Builds "Arcade Caps", a tiny helper font for the letters Pixelify Sans draws
too much like something else at button size: its B reads as a G, C as an O, E as
an epsilon, F as a P, G as a 6, H as a W, S as an 8, T as an up arrow, Z as a 2
and % as two plus signs. Its small e fills in, its small f is a capital F, and
it joins fi into something like an A ("Arst" for first); a new f stops that too.
Each is redrawn here as a plain bitmap, one # per font pixel; the rest of the
alphabet stays as it was.

The new letters stand in for Pixelify's own: arcade/lib/fonts.css hands them the
same family name, for these characters only. So they are cut from the shipped
Pixelify files: the pixel size, stem weight, widths and line height of each
weight are read from there, never typed in.

Nothing on the site runs this. To rebuild the files after changing a letter:

  python3 -m venv /tmp/caps && /tmp/caps/bin/pip install fonttools brotli
  /tmp/caps/bin/python scripts/caps-font.py          write assets/fonts/arcade-caps-*.woff2
  /tmp/caps/bin/python scripts/caps-font.py --show   print the letters too

Then, if letters were added or taken away, change the unicode-range in
arcade/lib/fonts.css and 404.html to the one this prints (a test checks them).
"""
import sys
from pathlib import Path

from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

FONTS = Path(__file__).resolve().parent.parent / 'assets' / 'fonts'
WEIGHTS = {400: 'Regular', 600: 'SemiBold', 700: 'Bold'}

GLYPHS = {
    'B': """
        ####.
        #...#
        #...#
        ####.
        #...#
        #...#
        ####.
    """,
    'C': """
        .###.
        #...#
        #....
        #....
        #....
        #...#
        .###.
    """,
    'E': """
        #####
        #....
        #....
        ####.
        #....
        #....
        #####
    """,
    'F': """
        #####
        #....
        #....
        ####.
        #....
        #....
        #....
    """,
    'G': """
        .###.
        #...#
        #....
        #.###
        #...#
        #...#
        .###.
    """,
    'H': """
        #...#
        #...#
        #...#
        #####
        #...#
        #...#
        #...#
    """,
    'S': """
        .####
        #....
        #....
        .###.
        ....#
        ....#
        ####.
    """,
    'T': """
        #####
        ..#..
        ..#..
        ..#..
        ..#..
        ..#..
        ..#..
    """,
    'Z': """
        #####
        ....#
        ...#.
        ..#..
        .#...
        #....
        #####
    """,
    'e': """
        .....
        .....
        .###.
        #...#
        #####
        #....
        .####
    """,
    'f': """
        ..##.
        .#...
        ####.
        .#...
        .#...
        .#...
        .#...
    """,
    '%': """
        ###...#.
        #.#..#..
        ###..#..
        ...##...
        ..#..###
        ..#..#.#
        .#...###
    """,
}
ROWS = {ch: art.split() for ch, art in GLYPHS.items()}

# Kerning can't reach from one font file into another. Pixelify tucks small
# letters in under the arms of T and F, and pulls e towards the letter before
# it, so these give up about what that came to on average over the site's own
# text. The new f is a pixel narrower. All together, lines keep their length.
# (left, right), in units of 1/1000 em.
TUCK = {'T': (0, 60), 'F': (0, 50), 'e': (20, 0), 'f': (0, 90)}


def edges(font, ch, axis):
    """Every x (axis 0) or y (axis 1) that a letter's outline touches, in order."""
    pen = DecomposingRecordingPen(font.getGlyphSet())
    font.getGlyphSet()[font.getBestCmap()[ord(ch)]].draw(pen)
    return sorted({pt[axis] for _, args in pen.value for pt in args})


def spans(v):
    """Turns sorted edges into (start, end) per pixel. The font's pixels are a
    little bigger than their spacing, so each one overlaps the next: start 0,
    start 1, end 0, start 2, end 1 ... end."""
    starts = [v[0], *v[1:-1:2]]
    ends = [*v[2:-1:2], v[-1]]
    assert len(starts) == len(ends)
    return list(zip(starts, ends))


def pixel_grid(font):
    """X touches all five columns and K all seven rows, so they give the grid.
    Wider characters carry on at the same spacing."""
    cols, rows = spans(edges(font, 'X', 0)), spans(edges(font, 'K', 1))
    assert (len(cols), len(rows)) == (5, 7), 'Pixelify Sans has changed shape'
    step = (cols[4][0] - cols[0][0]) / 4
    for i in range(5, 8):
        cols.append(tuple(round(x + step * i) for x in cols[0]))
    return cols, rows[::-1]


def outline(rows, grid):
    """The outside edge of a bitmap, as closed loops with the ink on the right."""
    cols, lines = grid
    boxes = [(*cols[x], *lines[y]) for y, row in enumerate(rows) for x, c in enumerate(row) if c == '#']
    xs = sorted({x for b in boxes for x in b[:2]})
    ys = sorted({y for b in boxes for y in b[2:]})
    ink = {
        (i, j)
        for i in range(len(xs) - 1)
        for j in range(len(ys) - 1)
        if any(l <= xs[i] < r and b <= ys[j] < t for l, r, b, t in boxes)
    }
    step = {}
    for i, j in ink:
        for beside, a, b in (
            ((i - 1, j), (i, j), (i, j + 1)),
            ((i, j + 1), (i, j + 1), (i + 1, j + 1)),
            ((i + 1, j), (i + 1, j + 1), (i + 1, j)),
            ((i, j - 1), (i + 1, j), (i, j)),
        ):
            if beside not in ink:
                assert a not in step, 'two pixels meet only at a corner'
                step[a] = b
    loops = []
    while step:
        at = start = min(step)
        loop = []
        while True:
            loop.append(at)
            at = step.pop(at)
            if at == start:
                break
        n = len(loop)
        turns = [
            p
            for k, p in enumerate(loop)
            if (loop[k - 1][0] == p[0]) != (p[0] == loop[(k + 1) % n][0])
        ]
        loops.append([(xs[i], ys[j]) for i, j in turns])
    return loops


def build(weight, style):
    base = TTFont(FONTS / f'pixelify-sans-latin-{weight}-normal.woff2')
    cols, lines = pixel_grid(base)

    opts = subset.Options()
    opts.layout_features = []
    opts.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    opts.drop_tables += ['STAT', 'GDEF', 'GPOS', 'GSUB']
    opts.notdef_outline = False
    cut = subset.Subsetter(opts)
    cut.populate(text=''.join(ROWS))
    cut.subset(base)

    names = base.getBestCmap()
    for ch, rows in ROWS.items():
        trim_left, trim_right = TUCK.get(ch, (0, 0))
        moved = [(l - trim_left, r - trim_left) for l, r in cols]
        pen = TTGlyphPen(None)
        for loop in outline(rows, (moved, lines)):
            pen.moveTo(loop[0])
            for pt in loop[1:]:
                pen.lineTo(pt)
            pen.closePath()
        name = names[ord(ch)]
        base['glyf'][name] = pen.glyph()
        width, _ = base['hmtx'][name]
        base['hmtx'][name] = (width - trim_left - trim_right, cols[0][0] - trim_left)

    # Its own name, as a changed copy should have. The copyright line stays.
    table = base['name']
    full = f'Arcade Caps {style}'
    ps = f'ArcadeCaps-{style}'
    owner = table.getDebugName(0)
    table.names = []
    for i, s in {
        0: f'{owner}. Arcade Caps: redrawn letters for Sketch Arcade, 2026.',
        1: 'Arcade Caps' if weight in (400, 700) else full,
        2: style if weight in (400, 700) else 'Regular',
        3: f'1.000;NONE;{ps}',
        4: full,
        5: 'Version 1.000',
        6: ps,
        13: 'This Font Software is licensed under the SIL Open Font License, Version 1.1.',
        14: 'https://scripts.sil.org/OFL',
    }.items():
        table.setName(s, i, 3, 1, 0x409)

    base.recalcTimestamp = False
    base.flavor = 'woff2'
    out = FONTS / f'arcade-caps-{weight}.woff2'
    base.save(out)
    return out


def unicode_range(chars):
    runs = []
    for c in sorted(map(ord, chars)):
        if runs and c == runs[-1][1] + 1:
            runs[-1][1] = c
        else:
            runs.append([c, c])
    return ', '.join(f'U+{a:04X}' + (f'-{b:04X}' if b > a else '') for a, b in runs)


if __name__ == '__main__':
    if '--show' in sys.argv:
        for ch, rows in ROWS.items():
            print(ch, *rows, '', sep='\n')
    for w, style in WEIGHTS.items():
        out = build(w, style)
        print(f'{out.name}: {out.stat().st_size} bytes')
    print('unicode-range: ' + unicode_range(ROWS))
