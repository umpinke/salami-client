"""Gemeinsames der Salami-Teile: Farben, runde Scheibe aus drei Würfeln (zwei aus Pelle, einer aus Fleisch) und ihre Bilder.

Eine Scheibe hat n Bildpunkte Durchmesser. Die beiden Pellen-Würfel stehen genau einen Bildpunkt über und sind etwas
dünner als der Fleischwürfel, so flimmert nichts und die Scheibe stimmt auch ohne Textur.
"""
FARBEN = {
    "m": "#ad3b35", "l": "#bd4d43", "d": "#96302c",  # Fleisch, heller, dunkler
    "f": "#f4dfcc", "g": "#e6bfaa",  # Fett, Fett im Schatten
    "r": "#54231f", "R": "#6d302a", "k": "#3d1916",  # Pelle, Licht, Schatten
    "p": "#7c2f2a", "P": "#8a3a33", "q": "#672521",  # Kappenstoff in Pellenrot, Licht, Naht
    "s": "#efe0bd", "S": "#cdb88c", "t": "#a89265",  # Wurstschnur
}
FLEISCH, PELLE, FETT, SCHNUR = FARBEN["m"], FARBEN["r"], FARBEN["f"], FARBEN["s"]

FORM = {10: ((5, 2), (4, 4), (2, 5)), 8: ((4, 2), (3, 3), (2, 4)), 6: ((3, 2), (2, 3), None)}

# Fleischwürfel der Scheiben; gleiche Nachbarzeilen und -spalten sind gewollt (weniger Flächen)
BILDER = {
    "gross1": ["rrmmfmrr", "rfmmmmmr", "mmmffmmf", "mmmffmmf", "fmmmmmfm", "fmmmmmfm", "rmfmmmmr", "rrmmmfrr"],
    "gross2": ["rrmfmmrr", "rmmmmfmr", "fmmmmmmm", "fmmmmmmm", "mmffmmmf", "mmffmmmf", "rmmmmfmr", "rrfmmmrr"],
    "mittel1": ["rmmfmr", "mfmmmm", "mmmmff", "fmmfmm", "mmmmmm", "rmfmmr"],
    "mittel2": ["rmfmmr", "mmmmmf", "fmmfmm", "ffmmmm", "mmmmfm", "rmfmmr"],
    "klein": ["rrrr", "mfmm", "mmmf", "fmmm", "mmfm", "rrrr"],
}


def bild(rows, farben=FARBEN, **mehr):
    benutzt = set("".join(rows)) - {"."}
    return {"palette": {k: farben[k] for k in sorted(benutzt)}, "rows": rows, **(mehr or {"fit": True})}


def gedreht(rows):
    return ["".join(z) for z in zip(*rows[::-1])]


def scheibe(h, c, name, n, durchmesser, mitte, dicke, achse="y", parent=None):
    """Runde Scheibe quer zu ``achse``; Würfel heißen <name> (Fleisch) und <name>_pelle."""
    e, (x, y, z), t = durchmesser / n, mitte, dicke / 2
    for i, form in enumerate(FORM[n]):
        if form is None:
            continue
        a, b = form[0] * e, form[1] * e
        fleisch = i == 1
        d = t if fleisch else t - 0.05 - 0.02 * (i == 2)
        halb = {"y": (a, d, b), "z": (a, b, d), "x": (d, a, b)}[achse]
        h.box(c, FLEISCH if fleisch else PELLE, tuple(p - q for p, q in zip((x, y, z), halb)),
              tuple(p + q for p, q in zip((x, y, z), halb)), parent, name=name if fleisch else name + "_pelle")


def nutze(textur, achse="y", unten=True):
    """USE-Wert für den Fleischwürfel: Bild auf den Schnittflächen, Pelle auf der Kante (Textur ``pelle`` nötig)."""
    seiten = {"y": ("front", "back"), "z": ("top", "bottom"), "x": ("left", "right")}[achse]
    return {"all": "pelle", seiten[0]: textur, seiten[1]: textur if unten else "pelle"}


PELLE_GLATT = bild(["r"])
