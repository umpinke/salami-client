"""Mattschwarzer Stoff mit hellerer Kante, Reißverschluss als feine graue Linie, Akzent Orange nur am Zipper."""
C = {"k": "#17181d", "d": "#1f2127", "m": "#282b32", "l": "#363a44", "h": "#4a4f5b", "z": "#8b919d", "o": "#ff6a2b", "p": "#ffa066"}


def tex(rows, **mehr):
    return {"palette": {k: v for k, v in C.items() if any(k in r for r in rows)}, "rows": rows, **(mehr or {"fit": True})}


def flaeche(b, hoch):
    """Rand oben/links hell, unten/rechts dunkel, sonst glatt."""
    return ["l" * b] + ["l" + "m" * (b - 2) + "d"] * (hoch - 2) + ["k" * b]


tasche = flaeche(14, 22)
tasche[4] = "l" + "k" * 12 + "d"
tasche[5] = "l" + "z" * 12 + "d"
tasche[6] = "l" + "k" * 12 + "d"
fach = flaeche(12, 13)
fach[2] = "l" + "k" * 10 + "d"

TEXTURES = {
    "tasche": tex(tasche),
    "breit": tex(flaeche(14, 18)),
    "fach": tex(fach),
    "gurt": tex(["hmlllmh"]),
    "schlaufe": tex(["hhhhhh", "llllll", "mmmmmm", "mmmmmm", "llllll", "kkkkkk"]),
    "schnalle": tex(["kkkkkkk", "klhhhlk", "kmkkkmk", "kmlllmk", "kkkkkkk"]),
    "zipper": tex(["p", "o", "o"]),
}
USE = {
    "tasche": {"front": "tasche"},
    "tasche_breit": {"front": "breit"},
    "fach": {"front": "fach"},
    "gurt": {"front": "gurt", "back": "gurt"},
    "gurt_schlaufe": {"front": "schlaufe", "back": "schlaufe", "right": "schlaufe"},
    "schnalle": {"front": "schnalle"},
    "schnalle_hinten": {"back": "schnalle"},
    "zipper": {"front": "zipper"},
}
COLORS = {"tasche*": "#282b32", "fach": "#30343d", "gurt*": "#3a3e48", "schnalle*": "#17181d"}
