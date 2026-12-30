"""Weiches Rosa mit Bauchlicht, große Knopfaugen, Rüssel mit Nasenlöchern, Kleeblatt ausgeschnitten."""
PAL = {"a": "#c96678", "b": "#e58a96", "c": "#f2a0a8", "d": "#f8b6ba", "e": "#fdd0d0", "k": "#2a1a20", "w": "#ffffff", "r": "#f07a86",
       "g": "#2f7236", "h": "#4f9d4a", "i": "#8ed070", "s": "#b8323a", "t": "#f7ddd0", "u": "#8a1f28", "m": "#f6e3cf", "n": "#e2c5aa"}


def tex(rows):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, "fit": True}


TEXTURES = {
    "fell": tex(["dddddd", "cdcccd", "cccccc", "cccccc", "bcccbc", "bbbbbb"]),
    "ruecken": tex(["deeeed", "ddeedd", "dddddd", "cddddc"]),
    "gesicht": tex(["cddddddc", "cddddddc", "cddddddc", "wkccccwk", "kkcccckk", "rrccccrr", "cccccccc", "bccccccb"]),
    "ruessel": tex(["eeeee", "eaeae", "eaeae", "ddddd"]),
    "ohr": tex(["bbb", "bdb", "ddd", "ddd"]), "huf": tex(["c", "c", "b", "a"]),
    "wurst": tex(["stss", "ssst", "usus"]), "creme": tex(["mmm", "mnm"]),
    "leer": {"palette": {"a": "#4f9d4a"}, "rows": ["."], "fit": True},
    "klee": tex([".hh.hh.", "hihhhih", "hhh.hhh", "..ggg..", "hhh.hhh", "hihhhih", ".hh.hh."]),
}
S = ("front", "back", "left", "right")
USE = {
    "rumpf": {**{f: "fell" for f in S}, "top": "ruecken"}, "rumpf_rund": {f: "fell" for f in ("left", "right")}, "bein": {f: "huf" for f in S},
    "kopf": {"front": "gesicht", "top": "ruecken", "back": "fell"}, "backe": {"left": "fell", "right": "fell"}, "ruessel": {"front": "ruessel"},
    "ohr": {"front": "ohr"}, "wurst": {f: "wurst" for f in S}, "creme": {f: "creme" for f in S}, "klee": {"front": "klee", "back": "klee", **{f: "leer" for f in ("left", "right", "top", "bottom")}},
}
