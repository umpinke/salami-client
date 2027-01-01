"""Kiemen-Flügel: auf dem Rücken sitzt das lächelnde Gesicht eines Axolotls, links und rechts wachsen ihm je drei große Kiemen.

Jede Kieme ist ein gebogener Stiel und zwei flache Fahnen, deren Fäden die Textur ausschneidet. Die Fahnen sind in
Fadenrichtung gedreht, so bleiben die Fäden gerade Striche. Kurve und Fäden rechnet ``fahne``: model.py stellt danach die
Würfel, texture.py malt danach die Bilder.
"""
import math

HAUT, STIEL, FEDER, AUGE, MINZE = "#84bfff", "#1c65f1", "#1753e2", "#1d0f1c", "#6fe3c4"
DICK, LAENGS = 0.85, 1.4  # Bildpunkt einer Fahne: quer zum Faden, den Faden entlang
ROOT = (3.6, 3.7, -4.0)
SPREIZ = 52  # Grad zwischen Stiel und Faden
#         Form, Ansatz (außen, hoch), Winkel der Sehne (0 = hoch, 90 = außen), Tiefe
KIEMEN = {"a": ("lang", (0.2, 1.3), 32, 0.55), "b": ("lang", (0.9, -0.2), 74, 0.0), "c": ("kurz", (0.2, -1.7), 114, -0.55)}
#        Länge, Bogen, längster Faden, Stücke des Stiels: von, bis (Anteil), halbe Breite
FORM = {
    "lang": (17.6, 2.4, 6.6, ((0.0, 0.42, 1.1), (0.39, 0.79, 0.85), (0.76, 1.0, 0.55))),
    "kurz": (12.8, 2.0, 5.4, ((0.0, 0.65, 0.95), (0.61, 1.0, 0.55))),
}

# Blasen je Kieme vor der Spitze: quer, Tiefe, Abstand, halbe Kante
BLASEN = {"a": ((1.7, 0.4, 1.2, 0.42),), "b": ((-1.8, 0.3, 0.9, 0.5), (1.2, -0.4, 2.3, 0.3)), "c": ((-1.0, 0.5, 1.7, 0.36),)}


def bogen(t, lang, hub):
    """Ort auf der Kurve: (quer, längs) zur Sehne, quer + zeigt nach unten. Erst hängt sie durch, zur Spitze schwingt sie hoch."""
    return hub * (math.sin(math.pi * t) * 0.9 - 0.35 * t * t), lang * t


def fahne(form, q):
    """→ (linke Kante, Unterkante, Spalten, Zeilen, {(Spalte, Zeile): (Ort am Stiel 0…1, Stelle im Faden, Länge des Fadens, kurz)})"""
    lang, hub, faden, _ = FORM[form]
    w = math.radians(SPREIZ) * q
    spalten = {}
    for i in range(801):  # Kurve ins Achsenkreuz der Fahne drehen: x quer zu den Fäden, z die Fäden entlang
        t = i / 800
        a, l = bogen(t, lang, hub)
        x, z = a * math.cos(w) - l * math.sin(w), a * math.sin(w) + l * math.cos(w)
        spalten.setdefault(math.floor(x / DICK), (t, z))
    felder = {}
    for k, (t, z) in spalten.items():
        nummer = k if q < 0 else -k - 1
        if t < 0.07:
            continue
        huelle = faden * min(1, 0.5 + 1.6 * t) * (1 - max(0, t - 0.5) ** 1.6 * 1.9)
        kurz = nummer % 2 == 0  # zwischen zwei langen Fäden steht ein kurzer, dunkler: innen dicht, außen gefranst
        von, n = math.floor((z + 0.3) / LAENGS), max(1, round(huelle * (0.5 if kurz else 1) / LAENGS))
        for j in range(n):
            felder[k, von + j] = (t, j, n, kurz)
    xs, zs = [k for k, _ in felder], [j for _, j in felder]
    x0, z0 = min(xs), min(zs)
    b, n = max(xs) - x0 + 1, max(zs) - z0 + 1
    return x0 * DICK, z0 * LAENGS, b, n, {(k - x0, n - 1 - (j - z0)): wert for (k, j), wert in felder.items()}


def build(h):
    c = h.hat("gill_wings", {"en_us": "Gill Wings", "de_de": "Kiemen-Flügel"}, anchor="wings", glow=True, reward="axolotl_gill_wings")

    # Gesicht: breit und flach, zwei gestaffelte Quader machen die Ecken rund
    h.box(c, HAUT, (-4.6, 2.4, -7.1), (4.6, 6.2, -2.2), name="kopf_breit")
    h.box(c, HAUT, (-3.68, 2.45, -7.9), (3.68, 6.0, -1.4), name="kopf_hoch")
    for s in (1, -1):
        h.box(c, AUGE, (s * 2.9 - 0.6, 6.1, -4.6), (s * 2.9 + 0.6, 6.55, -2.9), name="auge")

    for s, tag in ((1, "l"), (-1, "r")):
        w = h.pivot(c, (ROOT[0] * s, ROOT[1], ROOT[2]), (0, 0, 22 * s), name=f"fluegel_{tag}")
        w["swing"] = [0, 6 * s, 9 * s]
        for art, (form, (u, v), winkel, tiefe) in KIEMEN.items():
            lang, hub, _, stuecke = FORM[form]
            a = math.radians(winkel)
            for q, seite in ((-1, "o"), (1, "u")):
                x0, z0, spalten, zeilen, _ = fahne(form, q)
                p = h.pivot(c, (u * s, tiefe + 0.1 * q, v), (0, (winkel + SPREIZ * q) * s, 0), w, name=f"fahne_{art}{seite}")
                links, rechts = sorted((x0 * s, (x0 + spalten * DICK) * s))
                h.box(c, FEDER, (links, -0.05, z0), (rechts, 0.05, z0 + zeilen * LAENGS), p, name=f"{form}_{seite}{tag}")
            for i, (von, bis, b) in enumerate(stuecke, 1):
                (q0, l0), (q1, l1) = bogen(von, lang, hub), bogen(bis, lang, hub)
                x, z = u + l0 * math.sin(a) + q0 * math.cos(a), v + l0 * math.cos(a) - q0 * math.sin(a)
                p = h.pivot(c, (x * s, tiefe, z), (0, (winkel + math.degrees(math.atan2(q1 - q0, l1 - l0))) * s, 0), w, name=f"stiel_{art}{i}")
                weit, ende = math.hypot(q1 - q0, l1 - l0), i == len(stuecke)
                h.box(c, MINZE if ende else STIEL, (-b, -b * 0.9, -0.3), (b, b * 0.9, weit), p, name="stiel_ende" if ende else f"stiel{i}")
                if ende:  # Blasen lösen sich von der Spitze; gleiche Farbgruppe wie der Stiel, zählt so nicht als Teil
                    for x, y, z, r in BLASEN[art]:
                        h.box(c, MINZE, (x * s - r, y - r, weit + z - r), (x * s + r, y + r, weit + z + r), p, name="stiel_ende")
