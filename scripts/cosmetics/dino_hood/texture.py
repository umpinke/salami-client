"""Dino-Kapuze: grüne Schuppen mit gesetzten dunklen Flecken, heller Maulrand, Bauchfarbe am Kinn, Zacken mit Verlauf."""

GREENS = {
    "h": "#8fcf5a",  # hell: Kanten, Maulrand
    "l": "#74bb49",  # Licht
    "g": "#5fa83c",  # Grundton
    "n": "#569b37",  # Schuppenkante (leise)
    "m": "#4b8c32",  # Fleckrand / Schatten
    "d": "#3f7f2c",  # Fleck
}

BLOBS = {
    "gross": [".mdd.", "mdddd", "ddddm", ".ddm."],
    "breit": [".ddd", "dddm", ".mm."],
    "klein": ["dd", "dm"],
    "lang": ["dd.", "ddd", ".mm"],
    "punkt": ["d"],
}


def skin(width, height, blobs, front=None, top="l", bottom="m"):
    """Schuppenhaut: versetzte leise Bögen auf dem Grundton, darüber Flecken, oben Licht, unten Schatten."""
    grid = [["g"] * width for _ in range(height)]
    for r in range(height):
        for c in range(width):
            shift = 0 if r % 4 < 2 else 2
            if r % 2 == 1 and (c + shift) % 4 in (0, 1):
                grid[r][c] = "n"
            if r % 4 == 0 and (c + shift) % 8 == 0:
                grid[r][c] = "l"
    for kind, col, row in blobs:
        for r, line in enumerate(BLOBS[kind]):
            for c, char in enumerate(line):
                if char != "." and 0 <= row + r < height and 0 <= col + c < width:
                    grid[row + r][col + c] = char
    if top:
        grid[0] = [top] * width
    if bottom:
        grid[-1] = [bottom] * width
    if front is not None:
        for r in range(height):
            grid[r][front] = "h"
    return ["".join(line) for line in grid]


def mirror(rows):
    return [row[::-1] for row in rows]


def picture(rows, palette=GREENS, **options):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in palette.items() if k in used}, "rows": rows, **options}


SIDE = skin(12, 12, [("gross", 3, 2), ("klein", 9, 1), ("lang", 9, 5), ("klein", 2, 7), ("breit", 6, 7), ("punkt", 8, 4), ("punkt", 10, 9)], front=0)
BACK = skin(13, 13, [("breit", 1, 2), ("gross", 8, 3), ("klein", 3, 6), ("lang", 0, 8), ("klein", 10, 9), ("punkt", 8, 8), ("punkt", 4, 10), ("punkt", 11, 1)])
ROOF = skin(12, 12, [("lang", 1, 1), ("breit", 8, 2), ("klein", 3, 4), ("klein", 9, 5), ("punkt", 1, 5), ("punkt", 7, 9)], bottom=None)
# Unter den Augenhöhlen liegt das Dach verdeckt: dort nichts zeichnen (Zeilen 7–10, außen je drei Spalten).
ROOF = [row if not 7 <= r <= 10 else "..." + row[3:9] + "..." for r, row in enumerate(ROOF)]

SPIKES = {"a": "#c9601c", "b": "#e27a24", "c": "#f08a2c", "e": "#f8a546", "f": "#ffc56b"}
CREAM = {"a": "#cdb978", "b": "#e0d08f", "c": "#efe3a4", "e": "#f8f0c4"}

TEXTURES = {
    "seite_l": picture(SIDE, fit=True),
    "seite_r": picture(mirror(SIDE), fit=True),
    "hinten": picture(BACK, fit=True),
    "decke": picture(ROOF, fit=True),
    # Schnauze: Licht oben, Flecken, heller Rand am Maul (Bildhöhe = Fläche)
    "lippe": picture(["lllllllllll", "gdmggnggggn", "nggngggmddg", "hhhhhhhhhhh"], fit=True),
    "lippe_kurz": picture(["llll", "gndm", "nggg", "hhhh"], fit=True),
    # Material für Kleinteile
    "schuppen": picture(["lggngggd", "gnnggmdd", "gggglggm", "ngggnngg"], texel=0.7),
    "lid": picture(["mmmmm", "gdmdg", "ggdgg", "lllll", "hhhhh"], fit=True),
    "bauch": picture(["eeeeeeeeeeee", "cccbccccbccc", "bbabbbbbbabb"], CREAM, fit=True),
    "rachen": picture(["c", "b", "b", "b", "a", "a"], {"a": "#b24a60", "b": "#cb5b70", "c": "#e0788a"}, fit=True),
    "augapfel": picture(["aaaa", "bbbb", "wwww", "wwww", "wwww", "bbbb"], {"a": "#b4bfd4", "b": "#e2e8f2", "w": "#ffffff"}, fit=True),
    "pupille": picture(["k", "k", "k", "v"], {"k": "#1d1a24", "v": "#4a3d68"}, fit=True),
    # Zacken sind um 45 Grad gedreht: Bänder quer zur Diagonale ergeben einen Verlauf Fuß → Spitze.
    "zacke_auf": picture(["".join("bcf"[abs(c - r)] for c in range(3)) for r in range(3)], SPIKES, fit=True),
    "zacke_ab": picture(["".join("bcf"[abs(c + r - 2)] for c in range(3)) for r in range(3)], SPIKES, fit=True),
    "schraeg_auf": picture(list("fecb"), SPIKES, fit=True),
    "schraeg_ab": picture(list("bcef"), SPIKES, fit=True),
}

USE = {
    "haube_seite_l": {"left": "seite_l"},
    "haube_seite_r": {"right": "seite_r"},
    "haube_hinten": {"back": "hinten", "left": "schuppen", "right": "schuppen"},
    "haube_oben": {"left": "schuppen", "right": "schuppen"},
    "haube_decke": {"top": "decke"},
    "schnauze": {"left": "lippe_kurz", "right": "lippe_kurz", "top": "schuppen"},
    "schnauze_spitze": {"front": "lippe", "top": "schuppen"},
    "nasenruecken": {"top": "schuppen", "front": "schuppen"},
    "augenhoehle_*": {"back": "schuppen"},
    "lid_*": {"top": "lid"},
    "kinn": {"front": "bauch"},
    "unterkiefer": {"front": "schuppen"},
    "kiefer_seite_l": {"left": "lippe_kurz"},
    "kiefer_seite_r": {"right": "lippe_kurz"},
    "gaumen": {"front": "rachen", "bottom": "rachen"},
    "maulrand_*": {"front": "rachen"},
    "augapfel_l": {"front": "augapfel", "left": "augapfel"},
    "augapfel_r": {"front": "augapfel", "right": "augapfel"},
    "pupille_*": {"front": "pupille", "left": "pupille", "right": "pupille"},
    "zacke_oben": {"left": "zacke_auf", "right": "zacke_ab", "top": "schraeg_auf", "back": "schraeg_auf"},
    "zacke_hinten": {"left": "zacke_ab", "right": "zacke_auf", "bottom": "schraeg_ab", "back": "schraeg_ab"},
}

COLORS = {
    "haube_*": "#5fa83c",
    "schnauze*": "#5fa83c",
    "nasenruecken": "#5fa83c",
    "nasenhoecker_*": "#74bb49",
    "nasenloch_*": "#2c5a20",
    "augenhoehle_*": "#5fa83c",
    "lid_*": "#74bb49",
    "kiefer_seite_*": "#5fa83c",
    "unterkiefer": "#5fa83c",
    "kinn": "#e0d08f",
    "gaumen": "#c9566c",
    "maulrand_*": "#c9566c",
    "zacke_*": "#f08a2c",
}
