"""Hülsen mit Banderole, Leder mit Naht, Schild mit kleiner Salamischeibe."""
PAL = {"a": "#7d1a22", "b": "#a02830", "c": "#b8323a", "d": "#cf4a4c", "f": "#f7ddd0", "k": "#f6e3cf", "g": "#2f7236", "h": "#4f9d4a", "i": "#7cc060",
       "o": "#d9822a", "p": "#f0a23c", "q": "#ffc870", "l": "#3f1b16", "m": "#5b2a22", "n": "#7a3d2e", "s": "#c89a62", "t": "#9c7142", "w": "#fff3d0", "e": "#ff9a3c", "r": "#ffd27a"}


def tex(rows, **mehr):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, **(mehr or {"fit": True})}


TEXTURES = {
    "salami": tex(["dccd", "cfcc", "cccb", "ccfc", "fccb", "cbcc", "kkkk", "kaak", "kkkk", "cccf", "bfcc", "baab"]),
    "basilikum": tex(["ihhi", "hhih", "kkkk", "hhhh", "hihg", "kkkk", "hhih", "ghhh", "kkkk", "hihh", "hhhg", "gggg"]),
    "kaese": tex(["qppq", "ppop", "poop", "pppp", "pppq", "oppp", "cccc", "cwwc", "cccc", "ppop", "pppp", "oooo"]),
    "leder": tex(["mnmmnm", "mmmmmm", "nmmmmn", "mmmnmm", "mmmmmm", "lmmmml", "llllll"]),
    "naht": tex(["nnnnnnnn", "msmsmsms", "llllllll"]),
    "gurt": tex(["nmn", "mmm", "sms", "mmm"], texel=0.4),
    "schild": tex([".kkkkk.", "kkccckk", "kcfccck", "kcccfck", "kcfccck", "kkccckk", ".kkkkk."]),
    "stab": tex(["s", "t", "s", "s", "t"]), "lunte": tex(["t", "t", "e", "r"]),
}
S = ("front", "back", "left", "right")
USE = {**{f"huelse_{n}_{o}": {f: n for f in fl} for n in ("salami", "basilikum", "kaese") for o, fl in (("seite", S[2:]), ("vorn", S[:2]))}, "koecher": {f: "leder" for f in S}, "saum": {f: "naht" for f in S},
       "gurt": {"front": "gurt", "back": "gurt"}, "schild": {"back": "schild"}, "stab": {f: "stab" for f in S}, "lunte": {f: "lunte" for f in S}}
