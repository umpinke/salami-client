"""Lider aus gebürstetem dunklem Silber mit Lichtkante, Splitter von Violett nach Türkis."""


def pic(rows, pal):
    return {"palette": {k: v for k, v in pal.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


SILBER = {"w": "#d9dcec", "h": "#b3b7ce", "m": "#8f93ad", "d": "#5f627c", "k": "#40425a"}
TEXTURES = {
    "lid": pic(["w", "h", "m", "d"], SILBER),
    "lid_unten": pic(["h", "d", "k", "k"], SILBER),
    "iris": pic(["a", "b", "c", "d"], {"a": "#2aa5d8", "b": "#2fc0da", "c": "#3fdcd6", "d": "#6ff0dc"}),
    "splitter": pic(["a", "b", "c", "d"], {"a": "#7ff5ea", "b": "#6fa8ff", "c": "#8a5cff", "d": "#5a35b8"}),
}
USE = {
    "lid": {"front": "lid", "back": "lid"},
    "lid_unten": {"front": "lid_unten", "back": "lid_unten"},
    "iris": {"front": "iris"},
    "splitter": {f: "splitter" for f in ("front", "back", "left", "right")},
}
