PAL = {"a": "#d9709f", "b": "#ee88b2", "c": "#f79ac0", "d": "#ffb4d0", "e": "#ffd3e2", "f": "#fff0f5", "k": "#2a1420", "w": "#ffffff", "r": "#ff6f9c",
       "m": "#a51d5c", "n": "#e8307e", "o": "#ff5f9c", "p": "#ff9cc4", "q": "#ffd0e4",
       "s": "#8c1f2a", "t": "#b8323a", "u": "#d04a4a", "v": "#f6d8c8"}


def tex(rows, **mehr):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, **(mehr or {"fit": True})}


GESICHT = ["dddddddddddddd",
           "cccccccccccccc",
           "ccwkccccccwkcc",
           "cckkcccccckkcc",
           "cckkcccccckkcc",
           "cccccccccccccc",
           "crrccccccccrrc",
           "bccccccccccccb"]
SALAMI = ["..ssss..", ".suvuts.", "suutuvus", "stuuutus", "suvutuus", "stuuvuts", ".sututs.", "..ssss.."]
FEDER = ["q.q.q", "pqpqp", ".poq.", "ponop", ".onp.", "ononp", ".nmo.", "nomon"]
TEXTURES = {
    "gesicht": tex(GESICHT),
    "maul": tex(["ccccccccccc", "ccckccckccc", "cccckkkcccc", "bcccccccccb"]),
    "haut": tex(["dcdccd", "ccccbc", "cbcccc", "ccccac", "bcccbc", "bbabbb"]),
    "ruecken": tex(["cacc", "ccca", "accc"], texel=0.5),
    "bauch": tex(["eee", "fef", "eee", "def"]),
    "feder": tex(FEDER),
    "stiel": tex(["o", "n", "m"]),
    "flosse": tex(["q.q.", "pqpq", "opqo", "opop", "nopo", "nono"]),
    "salami": tex(SALAMI), "rand": tex(["..ss.."]),
}
S = ("front", "back", "left", "right")
USE = {
    "kopf": {"front": "gesicht", "back": "haut", "left": "haut", "right": "haut", "top": "ruecken"},
    "schnauze": {"front": "maul"},
    "rumpf": {f: "haut" for f in S}, "po": {f: "haut" for f in S}, "schwanz": {f: "haut" for f in S}, "bauch": {"front": "bauch"},
    "kieme_feder": {"front": "feder", "back": "feder"}, "kieme_stiel": {f: "stiel" for f in S},
    "flosse": {"left": "flosse", "right": "flosse"},
    "salami": {"front": "salami", "back": "salami", "left": "rand", "right": "rand", "top": "rand", "bottom": "rand"},
}
