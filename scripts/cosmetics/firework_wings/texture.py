"""Strahlen als Spur aus größer werdenden Funken (Zeile 0 = Spitze), dazwischen durchsichtig; Sterne als Kreuz aus Punkten."""
PAL = {"a": "#a02830", "b": "#d03a3c", "c": "#ff5f3c", "d": "#ff8f42", "e": "#ffc05e", "f": "#ffe6a8", "w": "#fff8e4", "g": "#4f9d4a", "h": "#7ed060", "i": "#c6f29a", "p": "#ff8d8a"}


def tex(rows):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, "fit": True}


TEXTURES = {
    "a": tex(["www", "wfw", "...", "fff", "fef", "...", ".ee", ".ed", "...", "dd.", "...", ".d.", ".c.", "...", ".c.", ".b.", "...", ".b.", ".a.", ".a."]),
    "b": tex(["ppp", "pwp", "...", "ccc", "cpc", "...", "cc.", "cc.", "...", ".bb", "...", ".b.", ".b.", "...", ".b.", ".a.", "...", ".a.", ".a.", ".a."]),
    "gruen": tex(["....w....", "....i....", ".........", "....h....", "wi.hih.iw", "....h....", ".........", "....i....", "....w...."]),
    "creme": tex(["....w....", "....f....", ".........", "....e....", "wf.ewe.fw", "....e....", ".........", "....f....", "....w...."]),
}
FB = ("front", "back")
USE = {**{f"strahl_{n}": {f: n for f in FB} for n in "ab"}, **{f"stern_{n}": {f: n for f in FB} for n in ("gruen", "creme")}}
# Ränder der Strahlen weglassen: sonst sähe man durchgehende Balken
TEXTURES["leer"] = {"palette": {"w": "#fff8e4"}, "rows": ["."], "fit": True}
for n in "ab":
    USE[f"strahl_{n}"].update({"left": "leer", "right": "leer", "bottom": "leer"})
for n in ("gruen", "creme"):
    USE[f"stern_{n}"].update({f: "leer" for f in ("left", "right", "top", "bottom")})
