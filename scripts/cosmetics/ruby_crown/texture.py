"""Kristalle mit Facetten (helle und dunkle Seite, schräge Kante), Reif mit leuchtendem Band."""
PAL = {"a": "#4a0a24", "b": "#7d1136", "c": "#b01a48", "d": "#dc2c5c", "e": "#ff4f7e", "f": "#ff86a8", "g": "#ffc2d4", "w": "#fff2f6",
       "k": "#160a12", "m": "#2b1220", "n": "#4a1d34"}


def tex(rows):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, "fit": True}


HELL = ["ffgw", "efgg", "eefg", "deff", "deef", "ddee", "cdde", "ccdd"]
DUNKEL = ["dddc", "ddcc", "dccb", "ccbb", "ccbb", "cbba", "bbaa", "bbaa"]
TEXTURES = {
    "hell": tex(HELL), "hell_m": tex([z[::-1] for z in HELL]), "dunkel": tex(DUNKEL), "dunkel_m": tex([z[::-1] for z in DUNKEL]),
    "oben_hell": tex(["ww", "gw", "fg"]), "oben_dunkel": tex(["fe", "ed", "dd"]),
    "reif": tex(["nmnnmnmnnmn", "meefgwgfeem", "kmkkmkmkkmk"]),
}
# über Eck: „front“ und „right“ stoßen vorn zusammen
USE = {
    "kristall": {"front": "hell", "right": "dunkel_m", "left": "dunkel", "back": "hell_m"},
    "kristall_oben": {"front": "oben_hell", "right": "oben_dunkel", "left": "oben_dunkel", "back": "oben_hell"},
    "kristall_spitze": {"front": "oben_hell", "right": "oben_dunkel", "left": "oben_dunkel", "back": "oben_hell"},
    "reif": {f: "reif" for f in ("front", "back", "left", "right")},
}
