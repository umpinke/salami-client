"""Klinge: Schneide innen (zum Stiel hin) leuchtet türkis, Rücken fast schwarz; Runen im Stiel."""
PAL = {"a": "#0e0b10", "b": "#1a1620", "c": "#2a2733", "d": "#1d5560", "e": "#2f9aa4", "f": "#5ff0f0", "w": "#e2ffff", "m": "#33202a", "n": "#4a2e3a", "o": "#6a4552"}


def tex(rows, **mehr):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, **(mehr or {"fit": True})}


KLINGE = ["wfedcbab", "wfeccbba", "wfedbcba", "wffecbab", "wfedcabb", "wfecdbba"]
TEXTURES = {
    "klinge": tex(KLINGE), "klinge_m": tex([z[::-1] for z in KLINGE]), "schneide": tex(["w", "f"]), "ruecken": tex(["b", "a", "b"]),
    "stiel": tex(["nm", "mn", "mm", "om", "nm", "mm", "fm", "mf", "mm"], texel=0.42),
    "eisen": tex(["ccb", "bab", "bba"]),
    "feuer": tex(["ww", "fw", "ff", "ef"]),
}
S = ("front", "back", "left", "right")
USE = {
    "klinge*": {"front": "klinge", "back": "klinge_m", "right": "schneide", "left": "ruecken", "top": "schneide"},
    "stiel": {f: "stiel" for f in S}, "ring": {f: "eisen" for f in S}, "knauf": {f: "eisen" for f in S},
    "gelenk": {f: "eisen" for f in S}, "glut": {f: "feuer" for f in S},
}
