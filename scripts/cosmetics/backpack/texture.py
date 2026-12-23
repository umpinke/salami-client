"""Blaugrauer Stoff mit Nahtkanten, dunkler Boden, Rolle mit Lagen, heller Reflexstreifen, Akzent Honiggelb."""
C = {"h": "#7690a2", "l": "#5c7688", "m": "#4d6577", "d": "#405666", "s": "#2c3b47",
     "B": "#2b3843", "b": "#232e38", "k": "#1a2229", "g": "#41525f",
     "r": "#f2f7f8", "e": "#c9d4d9", "o": "#f5a83c", "p": "#ffc873", "q": "#c97f22"}


def tex(rows, **mehr):
    return {"palette": {k: v for k, v in C.items() if any(k in r for r in rows)}, "rows": rows, **(mehr or {"fit": True})}


def rahmen(b, hoch, oben="h", links="l", mitte="m", rechts="d", unten="s"):
    return [oben * b] + [links + mitte * (b - 2) + rechts] * (hoch - 2) + [unten * b]


fach = rahmen(14, 13)
fach[2] = "l" + "s" * 12 + "d"
fach[3] = "l" + "h" * 12 + "d"

TEXTURES = {
    "korpus": tex(rahmen(14, 13)),
    "seite": tex(["hhh", "lmd", "lmd", "sss"]),
    "boden": tex(rahmen(14, 5, "g", "B", "B", "b", "k")),
    "rolle": tex(["h", "l", "s", "l", "m", "s"]),
    "rolle_seite": tex(["hhhhh", "lssss", "lslls", "lsssl", "dllld"]),
    "rolle_oben": tex(["d", "m", "l", "h", "l"]),
    "fach": tex(fach),
    "reflex": tex(["r", "e"]),
    "gurt": tex(["gBbBg"]),
    "band": tex(["gBg"]),
    "haken": tex(["ppp", "oqo", "ooq"]),
    "leiter": tex(["kkkkk", "kgggk", "kkkkk"]),
}
USE = {
    "korpus*": {"back": "korpus", "left": "seite", "right": "seite"},
    "hals": {"back": "rolle"},
    "boden*": {"back": "boden"},
    "rolle": {"back": "rolle", "front": "rolle", "left": "rolle_seite", "right": "rolle_seite", "top": "rolle_oben"},
    "fach": {"back": "fach", "left": "seite", "right": "seite"},
    "reflex": {"back": "reflex", "left": "reflex", "right": "reflex"},
    "riemen": {"back": "band", "top": "band"},
    "gurt": {"front": "gurt"},
    "gurt_unten": {"front": "band"},
    "haken": {"back": "haken"},
    "brustschnalle": {"front": "haken"},
    "leiter": {"front": "leiter"},
}
COLORS = {"korpus*": C["m"], "hals": C["d"], "rolle": C["m"], "fach": C["m"], "boden*": C["B"], "gurt*": C["B"], "riemen": C["B"], "brustgurt": C["B"]}
