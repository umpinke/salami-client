"""Wurst mit Fettstücken, Creme mit feinen Tupfen, Scheibe als runde Salami, Funken als ausgeschnittener Stern."""
PAL = {"a": "#7d1a22", "b": "#a02830", "c": "#b8323a", "d": "#cf4a4c", "f": "#f7ddd0", "g": "#e9b9ab", "k": "#f6e3cf", "l": "#fff3e2", "m": "#e2c5aa",
       "n": "#2f7236", "o": "#4f9d4a", "p": "#7cc060", "s": "#ff8a3c", "t": "#ffc46a", "w": "#fff6dd"}


def tex(rows, **mehr):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, **(mehr or {"fit": True})}


TEXTURES = {
    "wurst": tex(["dcdcdcdc", "cfcccgcc", "cccbccfc", "gcbccccb", "babababa"], texel=0.36),
    "creme": tex(["llllll", "klkkkk", "kkkkdk", "kkskkk", "mmmmmm"], texel=0.36),
    "kranz": tex(["opo", "non"], texel=0.45),
    "scheibe": tex(["..aaaaa..", ".adcccda.", "adcfccgda", "accccfcca", "acgccccca", "accfccfca", "adcccgcda", ".adcccda.", "..aaaaa.."]),
    "leer": {"palette": {"a": "#7d1a22"}, "rows": ["."], "fit": True},
    "funken": tex(["t...s...t", ".s..t..s.", "..t...t..", "....w....", "st.www.ts", "....w....", "..t...t..", ".s..t..s.", "t...s...t"]),
}
S = ("front", "back", "left", "right")
USE = {
    **{f"{n}_{o}": {f: n for f in fl} for n in ("wurst", "creme") for o, fl in (("seite", S[2:]), ("vorn", S[:2]))}, "kranz": "kranz",
    "scheibe": {**{f: "leer" for f in ("back", "left", "right", "top", "bottom")}, "front": "scheibe"}, "funken": {"front": "funken", "back": "funken"},
}
