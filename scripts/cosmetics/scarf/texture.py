"""Rippenstrick in Creme (Rippen laufen den Schal entlang), quer dazu feine Streifen in Karamell und Dunkelbraun."""
C = {"h": "#f7efdf", "m": "#ede2cc", "d": "#ddcfb4", "s": "#c4b394",
     "H": "#c99868", "D": "#b28252", "b": "#5e4a40", "B": "#513f37"}


def tex(rows):
    return {"palette": {k: v for k, v in C.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


def dreh(rows):
    return ["".join(z) for z in zip(*rows)]


def strick(rippen, laenge, streifen):
    """Zeile = Stelle entlang des Schals, Spalte = Rippe; streifen: {Stelle: "k" Karamell | "b" braun}."""
    dunkel = {"k": {"h": "H", "m": "H", "d": "D", "s": "D"}, "b": {"h": "b", "m": "b", "d": "B", "s": "B"}}
    return ["".join(dunkel[streifen[i]][r] if i in streifen else r for r in rippen) for i in range(laenge)]


BUND = {0: "k", 2: "b", 4: "k"}  # feines Streifentrio


def bund(start):
    return {start + i: f for i, f in BUND.items()}


TEXTURES = {
    "oben": tex(dreh(strick("hmdmds", 1, {}))),
    "unten": tex(dreh(strick("hmdmdmds", 31, bund(4)))),
    "schulter_oben": tex(["mdm"]),
    "schlaufe": tex(["hhhhhhhhh", "mdmdmdmdm", "mdmdmdmdm", "sssssssss"]),
    "ende": tex(["s" * 9] + strick("mdmdmdmdm", 25, bund(17))),
    "ende_seite": tex(["s"] + strick("d", 25, bund(17))),
    "fransen": tex(["d" * 9] + ["m.d.m.d.m"]),
    "leer": {"palette": {"m": C["m"]}, "rows": ["."], "fit": True},
}


def rundum(name):
    return {"front": name, "back": name, "left": name, "right": name}


USE = {
    "lage_oben*": rundum("oben"),
    "lage_unten*": rundum("oben"),
    "lage_unten": {"front": "unten", "back": "unten", "left": "oben", "right": "oben"},
    "schulter": {"left": "oben", "right": "oben", "front": "oben", "back": "oben", "top": "schulter_oben"},
    "schlaufe": {"front": "schlaufe", "back": "schlaufe"},
    "ende": {"front": "ende", "back": "ende", "left": "ende_seite", "right": "ende_seite"},
    "fransen": {"front": "fransen", "back": "fransen", "bottom": "leer", "top": "leer"},
}
COLORS = {"kragen": "#d3c4a7", "lage_*": "#e6dac3", "schulter": "#e6dac3", "schlaufe": "#e6dac3", "ende": "#e0d2b8", "fransen": "#e0d3b9"}
