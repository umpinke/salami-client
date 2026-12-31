"""Neonrosa Ringelwurm: je Glied zwei umlaufende Ringe, heller Gürtelring, Lochränder als ausgefranste Scheiben; Noten sind massive Würfel."""
import math

from malen import Bild, heller, zufall

PINK, RING, GURT, MUND, NEON, DUNKEL = "#ff5fa2", "#c92f7c", "#ff92c4", "#5a1235", "#28e5d5", "#1a0f22"
HELL, GLANZ = "#ff8fc0", "#ffd0e2"


def glied(zeilen, glanz=None):
    """Ein Glied: Zeilen laufen als Ringe rundum; auf Wunsch sitzt ein einzelner Glanzpunkt in der Mitte."""
    b = Bild(3 if glanz else 1, len(zeilen)).je(lambda x, y, _: zeilen[y])
    return b.punkt(1, 1, glanz) if glanz else b


RINGE = (RING, HELL, PINK, RING, HELL, PINK)
GURTE = ("#ff6aae", "#ffb2d6", GURT, GURT, "#ff7eb8", "#ff6aae")

gesicht = Bild(14, 10).je(lambda x, y, _: (HELL, "#ff76b0", PINK, PINK, PINK, PINK, PINK, PINK, "#f0509a", RING)[y])
for x0 in (1, 8):
    for x, y in ((1, 3), (2, 3), (3, 3), (0, 4), (1, 4), (3, 4), (4, 4), (0, 5), (4, 5)):
        gesicht.punkt(x0 + x, y, MUND)
    gesicht.rechteck(x0 + (0 if x0 == 1 else 2), 7, 3, 1, "#ff2f7d")
gesicht.rechteck(5, 1, 4, 1, GLANZ)

kopf = Bild(4, 4).je(lambda x, y, _: heller((HELL, PINK, PINK, "#d83c85")[y], (-0.06, 0.0, 0.0, -0.06)[x]))
rachen = Bild(6, 4).je(lambda x, y, _: ("#ffd0e2" if x != 2 else "#f79cc0", MUND, "#3f0b28", "#2a0719")[y])


HERZ = (".........", "..##.##..", ".#######.", "..#####..", "...###...", "....#....", ".........")
herz = Bild(9, 7).je(lambda x, y, _: ("#ff9cc8" if (x, y) == (2, 2) else "#8e1250") if HERZ[y][x] == "#" else (HELL, PINK, PINK, PINK, PINK, "#f0509a", "#d83c85")[y])


def franse(x, y):
    """Lochrand: schwarze Mitte, dunkelrot zerfetzt, außen neonrosa Fetzen mit einzelnen hellen Spitzen."""
    dx, dy = x - 6, y - 6
    r, w = math.hypot(dx, dy), int((math.atan2(dy, dx) + math.pi) / math.tau * 16)
    grenze = 4.7 + 1.7 * zufall(w, 3, 5)
    if r > grenze:
        return None
    if r > grenze - 1.1:
        return "#ff5aa6" if r > 5.2 else PINK if w % 2 else "#d93688"
    return MUND if r > 3.6 else "#0c0612"


MUSCHEL = ("dhhhnd", "httttn", "ht#wtn", "nt##tn", "nttttn", "dnnndd")
muschel = Bild(6, 6).je(lambda x, y, _: {"d": "#0f8f8c", "h": "#b8fff4", "n": NEON, "t": DUNKEL, "#": NEON, "w": "#b8fff4"}[MUSCHEL[y][x]])

korb = Bild(4, 5).je(lambda x, y, _: ("#8f4fae", "#3a1c4c")[(x + y) % 2] if y < 4 else NEON).punkt(1, 1, "#e6c8ff")

TEXTURES = {
    "ringe": glied(RINGE).tex(fit=True),
    "gurt": glied(GURTE).tex(fit=True), "gurt_g": glied(GURTE, "#ffdcea").tex(fit=True),
    "spitze": glied((HELL, PINK, RING, "#a8246a")).kopfueber().tex(fit=True),
    "gesicht": gesicht.tex(fit=True), "kopf": kopf.tex(fit=True),
    "loch": Bild(13, 13).je(lambda x, y, _: franse(x, y)).tex(fit=True),
    "polster": Bild(1, 3).je(lambda x, y, _: ("#5b3a72", "#2c1a38", DUNKEL)[y]).tex(fit=True),
    "muschel": muschel.tex(fit=True), "neon": Bild(2, 2).je(lambda x, y, _: (("#b8fff4", "#5ff5e6"), (NEON, "#12a5a4"))[y][x]).tex(fit=True),
    "korb": korb.tex(fit=True),
    "note": Bild(1, 4).je(lambda x, y, _: ("#8dfdee", "#4cf3e3", NEON, "#1dcfc2")[y]).tex(fit=True),
    "rachen": rachen.tex(fit=True), "herz": herz.tex(fit=True),
    "leer": {"palette": {"w": NEON}, "rows": ["."], "fit": True},
}
RUND = ("front", "back", "left", "right")
FLACH = {"all": "leer"}
USE = {
    "haut": {"front": "ringe", "back": "ringe", "left": "ringe", "right": "ringe"},
    "gurt": {"front": "gurt_g", "back": "gurt", "left": "gurt", "right": "gurt"},
    "spitze": {f: "spitze" for f in RUND},
    "oberkopf": {"front": "gesicht", "back": "herz", "left": "kopf", "right": "kopf", "top": "kopf"},
    "schaedel": {"back": "kopf", "left": "kopf", "right": "kopf", "top": "kopf"},
    "kiefer": {"front": "kopf", "left": "kopf", "right": "kopf"},
    "loch_l": {**FLACH, "left": "loch"}, "loch_r": {**FLACH, "right": "loch"}, "rachen": {"front": "rachen", "left": "polster", "right": "polster"},
    "polster": {f: "polster" for f in RUND}, "griff": {f: "polster" for f in RUND}, "arm": {f: "spitze" for f in RUND},
    "muschel": {"left": "muschel", "right": "muschel", "front": "neon", "back": "neon", "top": "neon"},
    "neon": {f: "neon" for f in (*RUND, "top")}, "korb": {f: "korb" for f in (*RUND, "top")},
    "note": {f: "note" for f in RUND},
}
