"""Schattengeist: dunkler Sternenstoff, der nach unten in Violett und an den Enden in Türkis ausläuft und dort ausfranst."""

RAMP = ["#1a1330", "#251a45", "#33245f", "#4a338f", "#6844c6", "#8a5cff", "#6c9ff0", "#4fe3e0", "#b4fff4"]
TONES = {
    **{str(i): color for i, color in enumerate(RAMP)},
    "p": "#5d42ad",  # Stickerei, gedämpft
    "v": "#a07cff",  # Stickerei, Violett
    "u": "#2d8f9e",  # Türkis, gedämpft
    "t": "#4fe3e0",  # Türkis
    "w": "#d9fffa",  # Funkeln
}


def picture(rows, palette=TONES, **options):
    rows = ["".join(row) for row in rows]
    used = set("".join(rows)) - {"."}
    return {"palette": {k: v for k, v in palette.items() if k in used}, "rows": rows, **options}


def mirror(rows):
    return [row[::-1] for row in rows]


def cloth(width, height, folds):
    """Ruhiger Stoff: Grundton, gesetzte Falten (Spalte oben, Spalte unten, erste, letzte Zeile): Licht links, Tiefe rechts."""
    grid = [["2"] * width for _ in range(height)]
    for start, end, first, last in folds:
        for r in range(first, last + 1):
            c = round(start + (end - start) * (r - first) / max(1, last - first))
            for offset, char in ((-1, "3"), (0, "0" if first < r < last else "1"), (1, "1")):
                if 0 <= c + offset < width:
                    grid[r][c + offset] = char
    return grid


def stitch(grid, row, col, lines):
    for r, line in enumerate(lines):
        for c, char in enumerate(line):
            if char != ".":
                grid[row + r][col + c] = char
    return grid


# Kopfseite: Spalte 0 vorn. Falten fallen nach hinten, oben Licht, unten beginnt das Violett.
SIDE = cloth(12, 10, [(3, 3, 1, 7), (10, 10, 2, 8)])
SIDE[0] = ["3"] * 12
SIDE[9] = list("434434434434")
SIDE[8] = [c if c in "01" else "3" for c in SIDE[8]]
stitch(SIDE, 2, 5, [".t.", "twt", ".t."])
stitch(SIDE, 6, 7, ["v"])
stitch(SIDE, 6, 1, ["u"])
stitch(SIDE, 1, 10, ["v"])

# Rückseite: Mondsichel mit Stern
BACK = cloth(13, 10, [(1, 1, 1, 7), (12, 12, 1, 7)])
BACK[0] = ["3"] * 13
BACK[9] = list("4344344344344")
BACK[8] = [c if c in "01" else "3" for c in BACK[8]]
stitch(BACK, 1, 4, [
    "..vvv.",
    ".vvp..",
    "vvp...",
    "vvp..t",
    "vvp...",
    ".vvp..",
    "..vvv.",
])
stitch(BACK, 2, 9, ["w"])
stitch(BACK, 7, 3, ["u"])

VOID = {"0": "#07050d", "1": "#120d24", "2": "#1c1a44", "3": "#1f3a68", "4": "#2a6f92"}


def void(width=12, height=9):
    """Schwärze mit türkisem Schein um beide Augen."""
    grid = []
    for r in range(height):
        row = []
        for c in range(width):
            x, z = abs(-1.44 + (c + 0.5) * 2.88 / width), 5.8 - (r + 0.5) * 2.3 / height
            d = max(abs(x - 0.7) - 0.3, 0) ** 2 + max(abs(z - 4.62) - 0.5, 0) ** 2
            d = d ** 0.5
            row.append("4" if d < 0.17 else "3" if d < 0.27 else "2" if d < 0.42 else "1" if d < 0.6 else "0")
        grid.append(row)
    return grid


SILVER = {"a": "#5d5f7e", "b": "#8f91b0", "c": "#c3c6dc", "d": "#f1f3ff"}
GLOW = {"k": "#3a3c58", "a": "#2fb9c0", "b": "#5fe9df", "c": "#b4fff4", "w": "#ffffff"}
EYES = {"a": "#2aa9bd", "b": "#4fdcdc", "c": "#8cf5ea", "d": "#c6fff6", "e": "#effffc"}
GEM = {"a": "#5a35b8", "b": "#8a5cff", "c": "#b494ff", "d": "#efe6ff", "t": "#4fe3e0"}


def sides(name, *faces):
    return {face: name for face in faces or ("front", "back", "left", "right")}


TEXTURES = {
    "seite_l": picture(SIDE, fit=True),
    "seite_r": picture(mirror(SIDE), fit=True),
    "hinten": picture(BACK, fit=True),
    "stoff": picture(["33233", "32123", "22122"], fit=True),
    "rumpf": picture(["111111", "212212", "323323", "434334", "545445"], fit=True),
    "zipfel": picture(["3233", "4344", "5455", "5565"], fit=True),
    "ende": picture(["5555", "5656", "6766", "7.77", "8..7"], fit=True),
    "schweif": picture(["45", "56", "67", "76", "87"], fit=True),
    "leer": {"palette": {"0": "#8a5cff"}, "rows": ["."], "fit": True},
    "verlauf": picture(["77", "65", "54", "43", "32"], fit=True),
    "leere": picture(void(), VOID, fit=True),
    "auge": picture(["a", "b", "c", "d", "e"], EYES, fit=True),
    "saum": picture(["vvvv", "5t55", "v5vv", "v5v5"], texel=0.25),
    "licht": picture(["kaaaak", "kabbak", "kbccbk", "kbwwck", "kcwwbk", "kbccbk"], GLOW, fit=True),
    "metall": picture(["cddb", "babb"], SILVER, fit=True),
    "splitter": picture(["dc", "cb", "ta"], GEM, fit=True),
}

# Verdeckte Flächen bleiben einfarbig, das spart Flächen im Spiel.
USE = {
    "kopf": {"left": "seite_l", "right": "seite_r"},
    "kopf_hinten": {"back": "hinten"},
    "kopf_oben": sides("stoff"),
    "spitze[12]": sides("stoff"),
    "spitze3": sides("verlauf"),
    "rumpf": sides("rumpf", "front", "back"),
    "rumpf_breit": sides("rumpf", "left", "right"),
    "schweif1": sides("rumpf", "back", "left", "right"),
    "schweif2": sides("zipfel"),
    "zipfel_v?": sides("zipfel", "front", "left", "right"),
    "zipfel_hr": sides("zipfel", "back", "left", "right"),
    "schweif3": sides("schweif"),
    "zipfel_*_ende": {**sides("ende"), "bottom": "leer"},
    "arm_*": sides("verlauf"),
    "leere": {"front": "leere"},
    "auge_*": sides("auge", "front", "left", "right"),
    "rand_*": sides("saum", "front"),
    "laterne_licht": sides("licht", "front", "left", "right"),
    "laterne_boden": sides("metall"),
    "laterne_dach": sides("metall"),
    "laterne_kappe": sides("metall"),
    "splitter*": sides("splitter"),
}

COLORS = {
    "kopf*": "#3b2a6e",
    "spitze*": "#3b2a6e",
    "spitze3": "#4fe3e0",
    "rumpf*": "#33245f",
    "rumpf_unten": "#6844c6",
    "schweif1": "#33245f",
    "schweif2": "#6844c6",
    "zipfel_*": "#6844c6",
    "schweif3": "#4fe3e0",
    "zipfel_*_ende": "#6c9ff0",
    "arm_*": "#4a338f",
    "leere": "#120d24",
    "auge_*": "#8cf5ea",
    "rand_*": "#9270f5",
    "laterne_*": "#c3c6dc",
    "laterne_licht": "#7cf0dc",
    "splitter*": "#9a72ff",
}
