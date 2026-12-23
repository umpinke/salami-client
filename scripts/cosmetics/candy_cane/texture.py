"""Zuckerglanz: rot-weiße Wendel (zwei Streifen je Umlauf), tannengrüner Gürtel mit Naht, Gold.

Der Querschnitt der Stange ist ein Pluszeichen aus 5 x 3 und 3 x 5 Bildpunkten. Zählt man die Bildpunkte rundherum (20) und
rückt den Streifen je Bildpunkt um einen weiter, läuft er mit sauberer 45-Grad-Treppe über alle Kanten. Zwei Streifen je
Umlauf, zehn Bildpunkte je Wiederholung; links = rechts und oben = unten, solange der Würfel um eine Streifenmitte liegt.
Was im anderen Würfel steckt, bleibt leer.
"""
ZUCKER = {"r": "#c8212f", "w": "#fbf4e8"}
GOLD = {"h": "#f6dc8c", "m": "#d9ae4a", "d": "#ab7f2b"}
GRUEN = {"l": "#2f6b4f", "m": "#1f4d38", "d": "#173b2b"}


def bild(farben, rows, **mehr):
    return {"palette": {k: v for k, v in farben.items() if any(k in r for r in rows)}, "rows": rows, **(mehr or {"fit": True})}


def farbe(t, rundum, phase):
    return "r" if (t - rundum + 5 * phase + 2) % 10 < 5 else "w"


def satz(name, n, phase):
    """Bilder für einen Abschnitt aus n Bildpunkten (ungerade); Spalten nach hinten, Zeile 0 oben bzw. hinten."""
    laengs, mehr = [i - n // 2 for i in range(n)], {}
    if n > 32:  # langer Abschnitt: eine Wiederholung kacheln
        laengs, mehr = laengs[:10], {"texel": 0.38}
    return {
        name + "_as": bild(ZUCKER, ["".join(farbe(t, j, phase) for t in laengs) for j in (1, 0, -1)], **mehr),
        name + "_bs": bild(ZUCKER, ["".join("." if u is None else farbe(t, u, phase) for t in laengs) for u in (3, None, None, None, -3)], **mehr),
        name + "_ao": bild(ZUCKER, ["".join("." if u is None else farbe(-t, u, phase) for u in (8, None, None, None, 2)) for t in laengs], **mehr),
        name + "_bo": bild(ZUCKER, ["".join(farbe(-t, u, phase) for u in (6, 5, 4)) for t in laengs], **mehr),
    }


TEXTURES = {
    **satz("schaft", 35, 0),
    **satz("rot", 7, 0),
    **satz("weiss", 7, 1),
    "gold": bild(GOLD, ["hhm", "hmm", "mmd"]),
    "guertel": bild(GRUEN, ["l"] + ["m"] * 6 + ["d"]),
    "riemen": bild(GRUEN, ["lmd"]),
}


def teile(name, bilder):
    return {
        name + "_a": {"left": bilder + "_as", "right": bilder + "_as", "top": bilder + "_ao", "bottom": bilder + "_ao"},
        name + "_b": {"left": bilder + "_bs", "right": bilder + "_bs", "top": bilder + "_bo", "bottom": bilder + "_bo"},
    }


RUNDUM = {"front": "guertel", "back": "guertel", "left": "guertel", "right": "guertel"}
USE = {
    **teile("schaft", "schaft"), **teile("haken_rot", "rot"), **teile("haken_weiss", "weiss"),
    "guertel": RUNDUM, "riemen": {"left": "riemen", "right": "riemen"},
    "schnalle_*": "gold", "ring_*": "gold", "riemen_niete": "gold",
}
COLORS = {"schaft_*": "#d9606a"}
