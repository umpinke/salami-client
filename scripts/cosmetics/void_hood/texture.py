"""Kapuze der Leere: fast schwarzer Stoff mit weichen Falten, Runensaum, Sterne und glühende Augen in der Schwärze."""

CLOTH = {
    "k": "#100a1f",  # Tiefe der Falte
    "d": "#181030",  # Schatten
    "c": "#21173e",  # Grundton
    "m": "#2d2055",  # Halblicht
    "l": "#372866",  # Licht
    "h": "#4a3888",  # Kante
    "p": "#5d42ad",  # Stickerei, gedämpft
    "v": "#8a5cff",  # Violett
    "u": "#2d8f9e",  # Türkis, gedämpft
    "t": "#4fe3e0",  # Türkis
    "w": "#d5fffb",  # Funkeln
}


def cloth(width, height, folds, light="top"):
    """Stoff: Grundton mit gesetzten Falten (Spalte oben, Spalte unten, erste, letzte Zeile): Licht links, Tiefe rechts."""
    grid = [["c"] * width for _ in range(height)]

    def put(r, c, char):
        if 0 <= r < height and 0 <= c < width:
            grid[r][c] = char

    for start, end, first, last in folds:
        span = max(1, last - first)
        for r in range(first, last + 1):
            c = round(start + (end - start) * (r - first) / span)
            inner = first < r < last
            put(r, c - 2, "m")
            put(r, c - 1, "l" if inner else "m")
            put(r, c, "k" if inner else "d")
            if inner:
                put(r, c + 1, "d")
    if light == "top":
        grid[0] = ["l" if c in "cm" else "h" if c == "l" else "m" for c in grid[0]]
    return grid


def stitch(grid, row, col, lines):
    """Stickerei darüberlegen, '.' lässt den Stoff stehen."""
    for r, line in enumerate(lines):
        for c, char in enumerate(line):
            if char != ".":
                grid[row + r][col + c] = char
    return grid


def picture(rows, palette=CLOTH, **options):
    rows = ["".join(row) for row in rows]
    used = set("".join(rows))
    return {"palette": {k: v for k, v in palette.items() if k in used}, "rows": rows, **options}


def mirror(rows):
    return [row[::-1] for row in rows]


def turned(grid):
    return [list(column) for column in zip(*grid)]


# Dach (von oben): Spalte 0 am First, unterste Zeile vorn. Falten fallen vom First zur Kante.
ROOF = turned(cloth(13, 10, [(2, 3, 1, 9), (6, 5, 1, 7), (11, 10, 1, 9)], light=None))
for row in ROOF:
    row[0] = "h"
    row[1] = "l" if row[1] in "cm" else row[1]
stitch(ROOF, 6, 3, [".p.", "ptp", ".p."])
stitch(ROOF, 3, 7, ["u"])
stitch(ROOF, 11, 6, ["v"])

# Seite: Spalte 0 vorn. Mondsichel mit Stern zwischen den Falten.
SIDE = cloth(12, 10, [(1, 1, 0, 8), (11, 11, 0, 7)])
stitch(SIDE, 1, 3, [
    "..vvv.",
    ".vvp..",
    "vvp...",
    "vvp...",
    ".vvp..",
    "..vvv.",
])
stitch(SIDE, 3, 8, ["t"])
stitch(SIDE, 1, 9, ["p"])

# Rückwand: oben hängt der Zipfel davor, die untersten Zeilen verdeckt der Schulterkragen.
BACK = cloth(14, 11, [(3, 3, 0, 7), (12, 12, 0, 7), (8, 7, 1, 7)], light=None)
for r in range(8, 11):
    BACK[r] = ["d"] * 14
stitch(BACK, 3, 0, ["p"])
stitch(BACK, 5, 4, ["u"])
stitch(BACK, 4, 13, ["v"])


def runes(glyphs, colors, base):
    """Erfundene Zeichen (keine echten Runen) nebeneinander, je eine Spalte Abstand."""
    height = len(glyphs[0])
    rows = []
    for r in range(height):
        rows.append(".".join(glyph[r].replace("x", color) for glyph, color in zip(glyphs, colors)).replace(".", base))
    return rows


# Schulterkragen hinten: Runenband, in der Mitte die Raute der Leere
BAND = runes(
    [
        [".xx", "x..", "x.x", ".x."],
        ["x.x", ".x.", "...", "xxx"],
        [".x.", "...", "x.x", "xxx"],
        [".x.", "x.x", "x.x", ".x."],
        ["xxx", "x.x", "...", ".x."],
        ["xxx", "...", ".x.", "x.x"],
        ["xx.", "..x", "x.x", ".x."],
    ],
    "vuvtvuv",
    "d",
)
BAND = ["l" * 29, "d" * 29, *("d" + row + "d" for row in BAND), "d" * 29, "h" * 29]

# Runensaum am Gesicht: 0,3 Pixel je Bildpunkt
HEM = {"a": "#2c1f63", "v": "#9a72ff", "t": "#4fe3e0"}
SIGNS = [["xx.", "..x", "xx."], [".x.", "x.x", ".x."], ["x..", ".xx", "x.."], ["x.x", "...", ".x."], ["xxx", "...", "x.x"]]
RUNES = runes(SIGNS, "vtvtv", "a")
RUNES_UP = ["aaa"]
for sign, color in zip([SIGNS[1], SIGNS[3], SIGNS[4], SIGNS[1]], "tvtv"):
    RUNES_UP += runes([sign], color, "a") + ["aaa"]

# Leere: 0,5 Pixel je Bildpunkt, Schein um die beiden Augen, ein paar Sterne
VOID = {"0": "#07050d", "1": "#110c22", "2": "#1d133c", "3": "#2f1b66", "4": "#4a2ba0", "s": "#6a5aa8", "u": "#2d8f9e", "w": "#e6fbff"}


def void(width=19, height=16):
    grid = [["0"] * width for _ in range(height)]
    for r in range(height):
        for c in range(width):
            x, z = -4.75 + (c + 0.5) * 0.5, 8.3 - (r + 0.5) * 0.5125
            side = abs(x)
            tilt = 3.2 + (side - 1.8) * 0.27
            d = (((side - 1.95) / 1.5) ** 2 + ((z - tilt) / 1.15) ** 2) ** 0.5
            grid[r][c] = "4" if d < 0.75 else "3" if d < 1.1 else "2" if d < 1.5 else "1" if d < 2.0 else "0"
    for r, c, char in ((5, 11, "w"), (4, 8, "s"), (13, 5, "u"), (14, 11, "s")):
        grid[r][c] = char
    return grid


SILVER = {"a": "#4a4b63", "b": "#7d7f99", "c": "#a4a7c0", "d": "#dfe3f5"}

TEXTURES = {
    "dach_l": picture(ROOF, fit=True),
    "dach_r": picture(mirror(ROOF), fit=True),
    "seite_l": picture(SIDE, texel=0.82),
    "seite_r": picture(mirror(SIDE), texel=0.82),
    "hinten": picture(BACK, fit=True),
    "stoff": picture(["mlmcdkdccm"], texel=0.8),
    "schulter": picture(BAND, fit=True),
    "fetzen": picture(["l", "m", "c", "d", "k", "m", "c"], texel=0.6),
    "fetzen_tief": picture(["mcd", "lcd", "mmc", "lpm", "ppl"], fit=True),
    "saum": picture(RUNES, HEM, fit=True),
    "saum_hoch": picture(RUNES_UP, HEM, fit=True),
    "leere": picture(void(), VOID, fit=True),
    "auge": picture(["taaat", "awwwa", "taaat"], {"t": "#4fe3e0", "a": "#a8fbf5", "w": "#ffffff"}, fit=True),
    "silber": picture(["ddccccb", "bbbbaab"], SILVER, fit=True),
    "amulett": picture(["ktttttk", "twwwwwt", "ktttttk"], {"k": "#241a45", "t": "#4fe3e0", "w": "#dcfffc"}, fit=True),
    "kragen": picture(["cmdcdmc", "mlcdclm", "mlmcmlm", "ppppppp"], fit=True),
}

USE = {
    "dach_l": {"top": "dach_l"},
    "dach_r": {"top": "dach_r"},
    "giebel_*": {"front": "stoff", "back": "stoff", "top": "stoff"},
    "stirn*": {"front": "stoff", "back": "stoff", "top": "stoff"},
    "seite_l": {"left": "seite_l", "front": "stoff"},
    "rand_l": {"left": "seite_l", "front": "stoff"},
    "seite_r": {"right": "seite_r", "front": "stoff"},
    "rand_r": {"right": "seite_r", "front": "stoff"},
    "hinten": {"back": "hinten"},
    "kragen*": {"front": "kragen"},
    "schulter_l": {"top": "fetzen"},
    "schulter_r": {"top": "fetzen"},
    "fetzen_l": {"top": "fetzen"},
    "fetzen_r": {"top": "fetzen"},
    "schulter_hinten": {"back": "schulter"},
    "fetzen_hinten": {"back": "fetzen_tief"},
    "saum_stirn_*": {"front": "saum"},
    "saum_rand_*": {"front": "saum_hoch"},
    "zipfel*": {"all": "stoff", "left": "fetzen", "right": "fetzen"},
    "leere": {"front": "leere"},
    "auge_*": {"front": "auge"},
    "dreieck_*": {"front": "silber"},
    "amulett_auge": {"front": "amulett"},
}

COLORS = {
    "*": "#21173e",
    "fetzen_*": "#2d2055",
    "schulter_*": "#2d2055",
    "fetzen_spitze": "#5d42ad",
    "saum_*": "#3f2d86",
    "leere": "#0b0814",
    "auge_*": "#4fe3e0",
    "dreieck_*": "#7d7f99",
    "amulett_auge": "#4fe3e0",
    "amulett_pupille": "#0b0814",
}
