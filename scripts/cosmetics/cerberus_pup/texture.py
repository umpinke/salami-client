"""Zerberus-Welpe: pflaumendunkles Fell in Strähnen, helle Schnauzen, Glut in Augen, Ohrspitzen, Fell und Schwanz."""
from malen import Bild

PAL = {"k": "#140a16", "q": "#1e0f1e", "d": "#301b2e", "f": "#47293f", "l": "#613a50", "h": "#8a5866", "u": "#8a4a44", "m": "#b06a50", "M": "#c47c58", "n": "#e8a072", "e": "#ffc69c",
       "r": "#c93420", "o": "#ff5a2a", "y": "#ffb04a", "w": "#fff0c8", "z": "#f4e6d8", "p": "#ff7fa0", "t": "#c94a72",
       "a": "#5e1228", "b": "#8a1f3a", "c": "#b5304e", "s": "#d85a58", "v": "#ffd0d0", "W": "#fff4f2"}


def tex(zeilen, texel=None):
    b = Bild(len(zeilen[0]), len(zeilen)).je(lambda x, y, _: PAL.get(zeilen[y][x]))
    return b.tex(texel=texel, fit=texel is None)


# drei Launen: knurrt, schläft, hechelt (unten in der Mitte sitzt die Schnauze davor); jedes Gesicht ist dunkel gerahmt
KNURRT = ["fllllllllf",
          "ffflffflff",
          "fkkkffkkkf",
          "fwyokkoywf",
          "fdooffoodf",
          "feffffffef",
          "dneeffeend",
          "dmnnnnnnmd"]
SCHLAEFT = ["hhhhhhhhhh",
            "flllllllff",
            "feeeffeeef",
            "feeeeeeeef",
            "fekkeekkef",
            "fkeeeeeekf",
            "fppeeeeppf",
            "dnnnnnnnnd"]
HECHELT = ["flllllllf",
           "feeefeeef",
           "fewkekwef",
           "fekkekkef",
           "feeeeeeef",
           "feeeeeeef",
           "dnaaaaand",
           "dnaaaaand"]
# ruhiges Fell: Licht oben, zwei Büschel, unten Schatten
FELL = ["llhhllll",
        "ffffffff",
        "fflfffff",
        "ffllfflf",
        "fffffllf",
        "ffffffff",
        "dddddddd"]
FELL_K = ["lhl",
          "fff",
          "fff",
          "ddd"]
# Strubbelrand: Büschel an Scheitel und Wangen; innen leer, dort steckt der Kopf
STRUBBEL = [".....hh......",
            "....hllh.....",
            "....llll.....",
            ".............",
            ".............",
            ".............",
            ".............",
            "hl.........lh",
            "ll.........ll",
            ".............",
            "............."]
FLAMME = ["..r....",
          "..oo...",
          "..yo.r.",
          ".oyyoo.",
          ".oyyyo.",
          ".oywyo.",
          ".oywwor",
          "oywwwyo",
          ".oywyo.",
          "..oor.."]

TEXTURES = {
    "knurrt": tex(KNURRT), "schlaeft": tex(SCHLAEFT), "hechelt": tex(HECHELT),
    "nase": tex(["eekkee", "eeeeee", "neaaen"]),
    "fell": tex(FELL), "fell_k": tex(FELL_K),
    "blase": tex([".vv.", "vW.v", "v..v", ".vv."], 0.25),
    "strubbel": tex(STRUBBEL, 0.25),
    "bauch": tex(["uMMnnMMu", "uMMnnMMu", "MMnnnnMM", "MMnnnnMM", "MMMMMMMM", "uMMMMMMu", "uuMMMMuu"]),
    "pfote": tex(["eeeee", "nnnnn", "zmzmz"]),
    "sohle": tex(["lllllll", "fpfpfpf", "fffffff", "ffpppff", "ffpppff", "ddddddd"]),
    "band": tex(["bcbcbcb", "aaaaaaa"]),
    "salami": tex([".ss.", "svss", "ssvs", ".cc."]),
    "flamme": tex(FLAMME, 0.3),
    "ohr": tex(["lcl"]),
    "glut": tex(["y", "o", "r"]),
}
S = ("front", "back", "left", "right")


def rund(name, **mehr):
    return {**{f: name for f in S}, **mehr}


PFOTE = {"front": "pfote"}
KOPF = {"back": "fell", "left": "fell_k", "right": "fell_k", "top": "fell_k"}
KOERPER = {"front": "fell_k", "back": "fell_k", "left": "fell_k", "right": "fell_k", "top": "fell_k"}
USE = {
    "rumpf": KOERPER, "po": KOERPER, "ruecken": {**KOERPER, "back": "fell"},
    "schenkel": KOERPER, "bein": KOERPER,
    "fuss": {"front": "sohle"}, "pfote": PFOTE,
    "bauch": {"front": "bauch"}, "band": rund("band", top="band"), "marke": {"front": "salami"},
    "schaedel_mitte": {**KOPF, "front": "knurrt", "left": "fell"},
    "schaedel_schlaf": {**KOPF, "front": "schlaeft"},
    "schaedel_hechel": {**KOPF, "front": "hechelt", "left": "fell"},
    "schnauze_*": {"front": "nase"}, "blase_*": {"front": "blase", "back": "blase", "left": "blase", "right": "blase", "top": "blase", "bottom": "blase"},
    "strubbel_*": rund("strubbel", top="strubbel", bottom="strubbel"),
    "ohr_*": {"front": "ohr"}, "glut_*": rund("glut"), "riss": {"back": "glut"},
    "flamme_*": rund("flamme", top="flamme", bottom="flamme"),
}
