"""Poliertes Silber mit harten Glanzkanten, Kristall mit Schliff von Tiefblau nach Eisweiß."""
S = {"w": "#ffffff", "h": "#e4e8ef", "m": "#b9c0cc", "d": "#8b93a2", "k": "#565d6b"}
K = {"a": "#1f5fc4", "b": "#2f82e0", "c": "#4aa8f0", "d": "#86cdf9", "e": "#c4eaff", "f": "#ffffff"}


def pic(rows, pal=S):
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


TEXTURES = {
    "glied": pic(["dhwhd", "hm.md", "hm.mk", "hm.mk", "hm.md", "dmddk"]),
    "kante": pic(["m", "w", "h", "m", "d"]),
    "fein": pic(["w", "m", "d", "m"] * 6),
    "nacken": pic(["dhhdkmdhhdkmdhhdkmdhhdkm", "mm.mdhmm.mdhmm.mdhmm.mdh", "kddkkmkddkkmkddkkmkddkkm"]),
    "nacken_fein": pic(["wmdm" * 7]),
    "fassung": pic(["wh", "md"]),
    "hell": pic(["cdef", "cdfe", "bdec", "cecc", "becd", "bccd", "bbcd"], K),
    "dunkel": pic(["bccb", "bcba", "abba", "bbab", "babb", "aabb", "abbc"], K),
    "unten_hell": pic(["cde", "def"], K),
    "unten_dunkel": pic(["bbc", "bcd"], K),
}
SIDES = ("front", "back", "left", "right")
USE = {
    "glied": {"front": "glied", "back": "glied", "left": "kante", "right": "kante"},
    "glied_kante": {f: "kante" for f in SIDES},
    "fein": {f: "fein" for f in SIDES},
    "nacken": {"back": "nacken", "front": "nacken"},
    "nacken_fein": {"back": "nacken_fein"},
    "fassung*": {f: "fassung" for f in SIDES},
    "kristall": {"front": "hell", "back": "hell", "left": "dunkel", "right": "dunkel"},
    "kristall_unten": {"front": "unten_hell", "back": "unten_hell", "left": "unten_dunkel", "right": "unten_dunkel"},
}
