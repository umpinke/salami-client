"""Hülle in dunklem Pflaumenton mit Leuchtband, Glaskuppel nur als Kanten und Glanz, Strahl aus Streifen."""
PAL = {"a": "#1a0c22", "b": "#2b1636", "c": "#3f224c", "d": "#5a3368", "e": "#7d4d8c", "n": "#ff6fb4", "t": "#8ff5e0", "u": "#d8fff4", "w": "#ffffff",
       "g": "#5cc436", "h": "#7be04a", "i": "#b4f57a", "k": "#10140c",
       "s": "#a4ffd0", "v": "#e2ffe9", "m": "#5a3626", "o": "#7a4e36", "f": "#f4ece2", "r": "#e8a0a0"}


def tex(rows, **mehr):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, **(mehr or {"fit": True})}


TEXTURES = {
    "rand": tex(["dedd", "cccc", "bbbb"], texel=0.3),
    "deck": tex(["ee", "dc"], texel=0.3),
    "oben": tex(["dcd", "cdc"], texel=0.6),
    "bauch": tex(["ba", "ab"], texel=0.45),
    "glas": tex(["tttttttt", "t.uu...t", "t.u....t", "t......t", "t.....ut", "t....uut", "t......t", "tttttttt"]),
    "glas_oben": tex(["tttttttt", "t......t", "t.uu...t", "t.u....t", "t......t", "t......t", "t......t", "tttttttt"]),
    "gesicht": tex(["hiiiiih", "hhhhhhh", "kkhhhkk", "kwkhkwk", "hkkhkkh", "hhhhhhh", "gghkhgg"]),
    "haut": tex(["iih", "hhh", "hhg", "ggg"]),
    "strahl": tex(["s..........s", "............", "...v........", "s..........s", "........v...", "s..........s"]),
    "kuh": tex(["ooffoo", "offffo", "ooffoo", "mooomo"]),
    "kuh_gesicht": tex(["offo", "kffk", "offo", "rrrr"]),
    "huf": tex(["f", "f", "k"]),
}
S = ("front", "back", "left", "right")
USE = {
    "rand": {**{f: "rand" for f in S}, "top": "oben"}, "deck": {**{f: "deck" for f in S}, "top": "oben"}, "bauch": {f: "bauch" for f in S},
    "glas": {**{f: "glas" for f in S}, "top": "glas_oben", "bottom": "glas_oben"},
    "alien_kopf": {"front": "gesicht", "back": "haut", "left": "haut", "right": "haut"},
    "strahl": {f: "strahl" for f in S},
    "kuh_rumpf": {**{f: "kuh" for f in S}, "top": "kuh"}, "kuh_kopf": {"front": "kuh_gesicht", "left": "kuh", "right": "kuh"},
    "kuh_bein": {f: "huf" for f in S},
}
