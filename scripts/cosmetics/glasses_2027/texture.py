"""Verlauf je Zeile, Bügel mit hellen Punkten, Funken als kleiner Stern."""
PAL = {"a": "#9c1f2a", "b": "#bd2833", "c": "#d8343a", "d": "#ec5046", "e": "#ff8a5c", "w": "#fff3d0", "r": "#a02830", "f": "#f7ddd0", "k": "#7d1a22"}


def tex(rows):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, "fit": True}


TEXTURES = {
    "oben": tex(["fed", "ddc"]), "mitte": tex(["cc", "cb", "bb"]), "unten": tex(["bba", "aaa"]),
    "buegel": tex(["rrfrrrrrfrrr", "rrrrrfrrrrrk"]), "funke": tex(["..w..", "..e..", "wewew", "..e..", "..w.."]),
}
FB = ("front", "back")
USE = {**{f"ziffer_{n}": {"front": n} for n in ("oben", "mitte", "unten")}, "buegel": {"left": "buegel", "right": "buegel"}, "funke": {f: "funke" for f in FB}}
