"""Texturen des Dino-Schwanzes: Schuppenhaut mit Querstreifen, gerillter Bauch, Zacken mit Verlauf, genähtes Leder."""

HAUT = {"k": "#2f6424", "d": "#3f7f2c", "e": "#4f9434", "m": "#5fa83c", "l": "#76bc49", "h": "#8fcf5a", "b": "#bcd977"}
BAUCH = {"r": "#c4a963", "m": "#efe3a4", "h": "#fbf3c6"}
ZACKE = {"d": "#cf641c", "m": "#f08a2c", "l": "#ffae4a", "h": "#ffd98a"}
LEDER = {"k": "#4a2a18", "d": "#643a21", "m": "#7f4e2d", "l": "#9c6640", "s": "#c99c62", "n": "#54311c"}
GOLD = {"d": "#a8742a", "m": "#e0b040", "l": "#f3cf68", "h": "#fff0b0"}


def gespiegelt(zeilen):
    return [z[::-1] for z in zeilen]


# Linke Seite: Spalte 0 am Körper, rechts gespiegelt. Die ersten Spalten stecken im vorigen Abschnitt und sind
# deshalb einfarbig (spart Flächen). Oben laufen die Streifen über den Rücken weiter, nach unten werden sie schmal,
# zum Bauch hin wird die Haut heller.
SEITE_GROSS = [
    "eeeekkeekke",
    "mmmmkkmmkkm",
    "mmmmdkmmdkm",
    "mmmlddmlmdm",
    "mmmmmdmmmdl",
    "mmmmldlmlmm",
    "llllllhllhl",
    "hhhhbhhbhhb",
]
SEITE_KLEIN = [
    "eeekkeeke",
    "mmmkkmmkm",
    "mmmdkmmdm",
    "mmlmdmlmm",
    "llllhllhl",
    "hhbhhbhhb",
]


def ruecken(seite, breite):
    """Oberseite passend zur Seite: Zeile 0 am Schwanzende, Streifen quer durch, neben den Zacken ein Schatten."""
    zeilen, ende = [], len(seite[0])
    for i, zeichen in enumerate(reversed(seite[0])):
        if zeichen == "k":
            zeilen.append("k" * breite)
            continue
        versteckt = i >= ende - 2
        halb = "".join("m" if (x + i) % 3 == 0 and not versteckt else "e" for x in range((breite - 3) // 2))
        zeilen.append(halb + "ddd" + halb[::-1])
    return zeilen


ZACKE_LINKS = [  # Spitze oben rechts
    "mlh",
    "mml",
    "dmm",
]

TEXTURES = {
    "seite_gross_l": {"palette": HAUT, "rows": SEITE_GROSS, "fit": True},
    "seite_gross_r": {"palette": HAUT, "rows": gespiegelt(SEITE_GROSS), "fit": True},
    "seite_klein_l": {"palette": HAUT, "rows": SEITE_KLEIN, "fit": True},
    "seite_klein_r": {"palette": HAUT, "rows": gespiegelt(SEITE_KLEIN), "fit": True},
    "oben_gross": {"palette": HAUT, "rows": ruecken(SEITE_GROSS, 9), "fit": True},
    "oben_klein": {"palette": HAUT, "rows": ruecken(SEITE_KLEIN, 7), "fit": True},
    "stufe": {"palette": HAUT, "rows": ["d", "e", "m"], "fit": True},  # Rand hinten an jedem Abschnitt, und die Spitze
    "bauch": {"palette": BAUCH, "rows": ["m", "h", "r"] * 3, "fit": True},
    "bauch_rand": {"palette": BAUCH, "rows": ["mmr" * 3], "fit": True},
    "zacke_l": {"palette": ZACKE, "rows": ZACKE_LINKS, "fit": True},
    "zacke_r": {"palette": ZACKE, "rows": gespiegelt(ZACKE_LINKS), "fit": True},
    "zacke_kante": {"palette": ZACKE, "rows": ["l", "m", "d"], "fit": True},
    # 0.3372: geht an den Seiten genau auf (14 Spalten); vorn 26 Spalten, mit 5er-Naht links und rechts der Schnalle gleich
    "leder": {"palette": LEDER, "rows": ["lllll", "mmmmm", "nssss", "mmmmm", "kkkkk"], "texel": 0.3372},
    # nur der Rand ist zu sehen, die Mitte verdeckt der Schwanz
    "platte": {"palette": LEDER, "rows": ["l" * 15] + ["md" + "n" * 11 + "dm", "ms" + "n" * 11 + "sm", "ms" + "n" * 11 + "sm"] * 4 + ["d" * 15], "fit": True},
    "metall": {"palette": GOLD, "rows": ["h", "l", "m", "d"], "fit": True},
}

GROSS = {"left": "seite_gross_l", "right": "seite_gross_r", "top": "oben_gross", "back": "stufe"}
KLEIN = {"left": "seite_klein_l", "right": "seite_klein_r", "top": "oben_klein", "back": "stufe"}

USE = {
    "schwanz_[12]": GROSS,
    "schwanz_[345]": KLEIN,
    "schwanz_spitze": {"left": "stufe", "right": "stufe", "back": "stufe"},
    "bauch_*": {"bottom": "bauch", "left": "bauch_rand", "right": "bauch_rand"},
    "zacken": {"left": "zacke_l", "right": "zacke_r", "top": "zacke_kante", "back": "zacke_kante"},
    "guertel": {"front": "leder", "left": "leder", "right": "leder", "back": "leder"},
    "guertel_platte": {"back": "platte"},
    "schnalle*": {"front": "metall"},
    "niete": {"back": "metall"},
}

COLORS = {
    "schwanz_*": "#5fa83c",
    "bauch_*": "#e6d896",
    "zacken": "#ee8a30",
    "guertel*": "#7f4e2d",
    "schnalle*": "#e0b040",
    "niete": "#e0b040",
}
