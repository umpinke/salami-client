"""Federn: heller Kiel, Fahne gestreift, Verlauf vom Ansatz (dunkelrot) zur Spitze (hellgelb)."""
PAL = {"a": "#5a0d18", "b": "#86161f", "c": "#b32424", "d": "#d93a28", "e": "#f2562a", "f": "#ff7c30", "g": "#ffa040", "h": "#ffc45c", "i": "#ffe396", "w": "#fff8dc"}


def tex(rows):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, "fit": True}


STUFEN = "abcdefghi"
# So viele Zellen fehlen links und rechts in den untersten Zeilen
SCHNITT = {14: (1, 0), 15: (1, 1), 16: (2, 1), 17: (2, 2), 18: (3, 2), 19: (3, 3)}


def feder():
    """20 Zeilen: Kiel hell, Fahne mit dunklen Kerben, unten läuft die Feder als Flamme spitz aus."""
    bild = []
    for y in range(20):
        n = min(7, 1 + y * 7 // 17)
        hell, mitte, dunkel, kiel = STUFEN[n + 1], STUFEN[n], STUFEN[n - 1], "fgghhhhiiiiiiwwwwwww"[y]
        zeile = (dunkel if y % 3 == 2 else mitte) + mitte + dunkel + kiel + mitte + hell + (mitte if y % 3 == 2 else hell)
        if y in SCHNITT:
            l, r = SCHNITT[y]
            zeile = "." * l + zeile[l:7 - r] + "." * r
        bild.append(zeile)
    return bild


F = feder()
DECK = ["bbcdcbb", "bcdedcb", "bbcdcbb", "bcdedcb", "ccdedcc", "cdefedc", ".defed.", "..egf.."]
TEXTURES = {
    "feder": tex(F), "feder_m": tex([z[::-1] for z in F]),
    "ende": tex(["...w..."]),
    "deck": tex(DECK), "arm": tex(["efe", "cdc", "bcb", "cdc", "bcb", "abc", "bcb", "aba"]),
    "kante": tex(["b", "c", "d", "e", "f", "g", ".", ".", "."]),
}
SV = ("front", "back")
USE = {
    "feder_l": {"front": "feder", "back": "feder_m", "left": "kante", "right": "kante", "bottom": "ende"}, "feder_r": {"front": "feder_m", "back": "feder", "left": "kante", "right": "kante", "bottom": "ende"},
    "deck_*": {**{f: "deck" for f in SV}, "bottom": "ende", "left": "kante", "right": "kante"}, "arm": {f: "arm" for f in SV},
}
