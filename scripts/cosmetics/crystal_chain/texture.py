"""Poliertes Silber, Kristall mit klaren Schliffflächen: Licht an der Kante, nach unten tiefblau."""
S = {"w": "#ffffff", "h": "#e4e8ef", "m": "#b9c0cc", "d": "#8b93a2", "k": "#565d6b"}
K = {"a": "#1f5fc4", "b": "#2f82e0", "c": "#4aa8f0", "d": "#86cdf9", "e": "#c4eaff", "f": "#ffffff"}


def pic(rows, pal=S):
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


TEXTURES = {
    "glied": pic(["hwwh", "h..h", "h..h", "hmmh"]),
    "kante": pic(["h", "m", "d"]),
    "fein": pic(["h", "d"] * 8),
    "nacken": pic(["hhhd" * 6, "h.md" * 6, "mmmd" * 6]),
    "nacken_fein": pic(["wmdm" * 7]),
    "fassung": pic(["wh", "md"]),
    "hell": pic(["feed", "eedd", "eddc", "ddcc", "dccc", "ccbb"], K),
    "dunkel": pic(["dccb", "ccbb", "cbbb", "bbba", "bbaa", "baaa"], K),
    "unten_hell": pic(["dcb"], K),
    "unten_dunkel": pic(["cba"], K),
}
SIDES = ("front", "back", "left", "right")
USE = {
    "glied": {"front": "glied", "back": "glied", "left": "kante", "right": "kante"},
    "fein": {f: "fein" for f in SIDES},
    "nacken": {"back": "nacken", "front": "nacken"},
    "nacken_fein": {"back": "nacken_fein"},
    "fassung*": {f: "fassung" for f in SIDES},
    "kristall": {"front": "hell", "back": "hell", "left": "dunkel", "right": "dunkel"},
    "kristall_unten": {"front": "unten_hell", "back": "unten_hell", "left": "unten_dunkel", "right": "unten_dunkel"},
}
