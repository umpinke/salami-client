"""Dino-Kumpel: Schuppenhaut mit Flecken wie die Dino-Kapuze, Streifen am Schwanz wie der Dino-Schwanz, Bäckchen, Lächeln."""

HAUT = {
    "h": "#8fcf5a",  # Kante im Licht
    "l": "#74bb49",  # Licht
    "g": "#5fa83c",  # Grundton
    "n": "#569b37",  # Schuppe (leise)
    "m": "#4b8c32",  # Fleckrand, Schatten
    "d": "#3f7f2c",  # Fleck
    "k": "#2f6424",  # Streifen, Mundwinkel
    "p": "#e8909a",  # Bäckchen
    "q": "#d9737f",  # Bäckchen unten
}
BAUCH = {"r": "#d8c384", "m": "#efe3a4", "h": "#fbf3c6"}
ZACKE = {"d": "#cf641c", "m": "#f08a2c", "l": "#ffae4a", "h": "#ffc868"}
AUGE = {"k": "#1d1a24", "v": "#43366a", "w": "#66539a"}


def bild(rows, palette=HAUT, **options):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in palette.items() if k in used}, "rows": list(rows), **options}


def gespiegelt(rows):
    return [row[::-1] for row in rows]


# Linke Kopfseite, Spalte 0 vorn. Auge verdeckt Spalten 0–2 in den Zeilen 1–4 ("." = dort steckt es davor).
# Das Lächeln läuft vom Maulspalt um die Kopfecke und fasst dort das Bäckchen ein.
KOPF = [
    "llllllllll",
    "..gggdddgg",
    "..ggddddmg",
    "..gggddmgg",
    "gggggggggg",
    "ggggggggdd",
    "pppggngddm",
    "qqqkgggdmg",
    "kkkggngggg",
    "mmmmmmmmmm",
]
FLANKE = [
    "llllll",
    "gggddg",
    "ngdddm",
    "gggdmg",
    "gnggng",
    "mmmmmm",
]
ZACKE_LINKS = [  # gedreht: letzte Spalte = Kante zwischen den Spitzen „oben“ und „hinten“
    "dmh",
    "dml",
    "dmh",
]

TEXTURES = {
    "kopf_l": bild(KOPF, fit=True),
    "kopf_r": bild(gespiegelt(KOPF), fit=True),
    # Stirn; "." steckt hinter der Schnauze, außen läuft das Lächeln um die Ecke
    "kopf_vorn": bild([
        "llllllllllll",
        "gggggggggggg",
        "ggggnggngggg",
        "gggggggggggg",
        "gg........gg",
        "gg........gg",
        "pg........gp",
        "qgg......ggq",
        "kkg......gkk",
        "mmmmmmmmmmmm",
    ], fit=True),
    # Hinterkopf: neben den Zacken (Mitte) ein Schatten
    "hinten": bild([
        "lllllmmlllll",
        "gddggmmggggg",
        "dddmgmmggdgg",
        "gdmggmmgdddg",
        "gggggmmgddmg",
        "gngggmmggggg",
        "gdgggmmggggg",
        "dddggmmggddg",
        "gdmggmmggdmg",
        "mmmmmmmmmmmm",
    ], fit=True),
    "decke": bild([
        "llllmmllll",
        "lgggmmgggl",
        "lgddmmgggl",
        "lgdmmmgdgl",
        "lgggmmddgl",
        "lgggmmgggl",
        "lgdgmmgggl",
        "llllllllll",
    ], fit=True),
    # Schnauze: Licht oben, heller Rand am Maul
    "schnauze": bild([
        "lllllllll",
        "ggggggggg",
        "ngggggggn",
        "hhhhhhhhh",
    ], fit=True),
    "schuppen": bild(["gggg", "gngd", "gggg", "dggn"], texel=0.35),
    # Rumpf und Schenkel außen
    "flanke_l": bild(FLANKE, fit=True),
    "flanke_r": bild(gespiegelt(FLANKE), fit=True),
    # Bauchplatten: Fuge, Licht, Fläche (oben beginnt es mit dem Schatten unter dem Kinn)
    "bauch": bild(["r", "h", "m"], BAUCH, texel=0.306),
    # Schwanz: je Abschnitt ein Streifen, oben breit, unten schmal, zum Bauch hin heller
    "schwanz_seite": bild([
        "mmkkmm",
        "ggkkgg",
        "ggddgg",
        "ggddgg",
        "llllll",
        "hhhhhh",
    ], fit=True),
    # auch für den Rücken: Schatten neben den Zacken, darunter ein Streifen
    "schwanz_oben": bild(["ggmmgg", "ggmmgg", "kkkkkk", "kkkkkk", "ggmmgg", "ggmmgg"], fit=True),
    "zacke_l": bild(ZACKE_LINKS, ZACKE, fit=True),
    "zacke_r": bild(gespiegelt(ZACKE_LINKS), ZACKE, fit=True),
    "zacke_kante": bild(["l", "m", "m"], ZACKE, fit=True),
    "auge": bild(["kkkk", "kkkk", "kkkk", "kkkk", "vwwv"], AUGE, fit=True),
}

USE = {
    "kopf": {"left": "kopf_l", "right": "kopf_r", "front": "kopf_vorn", "back": "hinten"},
    "kopf_oben": {"top": "decke"},
    "schnauze": {"front": "schnauze", "left": "schnauze", "right": "schnauze", "top": "schuppen"},
    "bauch": {"front": "bauch"},
    "koerper": {"left": "flanke_l", "right": "flanke_r", "back": "schwanz_oben"},
    "ruecken": {"back": "schwanz_oben"},
    "schenkel": {"left": "flanke_l", "right": "flanke_r", "front": "flanke_l"},
    "fuss": {"top": "schuppen"},
    "arm": {"top": "schuppen", "left": "schuppen", "right": "schuppen"},
    "schwanz[123]": {"left": "schwanz_seite", "right": "schwanz_seite", "top": "schwanz_oben"},
    "zacke": {"left": "zacke_l", "right": "zacke_r", "top": "zacke_kante", "back": "zacke_kante"},
    "auge": {"front": "auge", "left": "auge", "right": "auge"},
}

COLORS = {
    "kopf": "#5fa83c",
    "kopf_oben": "#74bb49",
    "schnauze": "#5fa83c",
    "koerper": "#5fa83c",
    "ruecken": "#5fa83c",
    "schenkel": "#5fa83c",
    "fuss": "#5fa83c",
    "arm": "#5fa83c",
    "schwanz?": "#5fa83c",
    "kiefer": "#f3e8b0",
    "bauch": "#e6d896",
    "zacke": "#f08a2c",
    "nasenloch": "#2c5a20",
}
