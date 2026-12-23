"""Salbeigrüner Canvas mit Ziernähten Ton in Ton, cremefarbenes Futter unter der Krempe."""
FARBEN = {"h": "#a9ba99", "l": "#9db08d", "m": "#94a784", "d": "#84976f", "k": "#6b7d5e",
          "c": "#e6dfca", "e": "#d3cab1", "f": "#bdb397"}


def bild(rows):
    return {"palette": {k: v for k, v in FARBEN.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


KREMPE = "kmmmmdmmmmdmmmdl"  # Ziernähte von innen nach außen
FUTTER = "fcccceccccecccef"


def dreieck(zeilen, breit=15):
    """Eckstück: innen spitz, außen volle Breite."""
    rows = []
    for r, z in enumerate(zeilen):
        halb = (r + 1) / len(zeilen) * breit / 2
        rows.append("".join(z if abs(s + 0.5 - breit / 2) < halb else "." for s in range(breit)))
    return rows


TEXTURES = {
    "krone": bild(["d", "l", "m", "m", "m", "m", "m", "m", "d", "k", "k"]),
    "krone_seite": bild(["d" * 25, "l" * 25] + ["m" * 25] * 2 + ["m" * 9 + "k" + "m" * 5 + "k" + "m" * 9] + ["m" * 25] * 3 + ["d" * 25] + ["k" * 25] * 2),
    "kante": bild(["l", "m", "d"]),
    "deckel": bild(["".join("d" if max(abs(x), abs(y)) == 11 else "l" if max(abs(x), abs(y)) > 11 else "m" for x in range(-12, 13)) for y in range(-12, 13)]),
    "krempe": bild(list(KREMPE)),
    "futter": bild(list(reversed(FUTTER))),
    "ecke": bild(dreieck(KREMPE)),
    "ecke_futter": bild(list(reversed(dreieck(FUTTER)))),
    "saum": bild(["h"]),
    "etikett": bild(["c", "c", "c", "f"]),
    "leer": {"palette": {"m": "#94a784"}, "rows": ["."], "fit": True},
}
RUNDUM = ("front", "back", "left", "right")
USE = {
    "krone_y": {s: "krone" for s in RUNDUM},
    "krone_x": {"front": "krone", "back": "krone", "left": "krone_seite", "right": "krone_seite"},
    "kante_*": {s: "kante" for s in RUNDUM},
    "kante_y": {**{s: "kante" for s in RUNDUM}, "top": "deckel"},
    "etikett": {"front": "etikett"},
    "krempe": {"top": "krempe", "bottom": "futter", "front": "saum"},
    "ecke": {"top": "ecke", "bottom": "ecke_futter", "front": "saum", "left": "leer", "right": "leer", "back": "leer"},
}
