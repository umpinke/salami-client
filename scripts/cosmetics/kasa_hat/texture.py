"""Farben des Reisstrohhuts: Strohhalme von der Spitze nach außen, schräg geflochtene helle Stufen, dazwischen Stufen mit
dunkler Kordelkante (die Ringe), dunkle Unterseite, rotes Band mit Webkante und Goldstreifen.

Ein Achtecksegment ist überall fünf Halme breit. Deckflächen: Zeilen = Halme, Spalten = von Kante zu Kante.
"""
STROH = {
    "h": "#ecd08c",  # Glanz
    "l": "#dfba6e",
    "m": "#d1a959",
    "d": "#b98b42",
    "s": "#94692f",  # Kordelkante, Rand
    "u": "#7d5727",
    "t": "#5d3f1e",  # tiefster Schatten
}
ROT = {"h": "#cf3d3a", "m": "#b92d2f", "d": "#9f252b", "k": "#77191f", "g": "#dba945", "o": "#a87a2f"}


def deckel(breite, *spalten):
    """Deckfläche aus Spalten von außen nach innen, gespiegelt; die Mitte liegt immer verdeckt und bleibt leer."""
    leer = "." * (breite - 2 * len(spalten))
    return ["".join(z) + leer + "".join(reversed(z)) for z in zip(*spalten)]


def bild(farben, rows, **mehr):
    return {"palette": {k: v for k, v in farben.items() if any(k in r for r in rows)}, "rows": rows, **(mehr or {"fit": True})}


HALME = "lmdml"
KORDEL = "susus"
FRANSEN = "sddumsds"  # Außenkante des Randes: einzelne helle Halmspitzen und dunkle Lücken (gemalt, echte Löcher sehen hohl aus)
SCHRAEG = ["hlmdm", "mhlmd", "dmhlm"]  # läuft über alle acht Segmente ohne Bruch weiter

TEXTURES = {
    "leer": bild(STROH, ["t"]) | {"rows": ["."]},  # Flächen, die immer im Hut stecken
    "halme_oben": bild(STROH, deckel(14, *["mdmlh"] * 3)),
    "halme_kante": bild(STROH, SCHRAEG),
    "ring_oben": bild(STROH, deckel(20, KORDEL, *[HALME] * 5)),
    "ring_kante": bild(STROH, [KORDEL, HALME]),
    "rand_oben": bild(STROH, deckel(16, FRANSEN)),
    "rand_kante": bild(STROH, [FRANSEN]),
    "rand_unten": bild(STROH, deckel(16, "ssussssu", *["uttuuutu"] * 3)),
    "spitze_oben": bild(STROH, ["su", "us"]),
    "ring_stoff": bild(ROT, ["d", "k"]),
    "kordel": bild(ROT, ["md", "dm"], texel=1.3),
    "knoten": bild(ROT, ["hmd", "mdk"]),
    "band": bild(ROT, ["kkkkk", "kdddk", "kmmmk", "kmhmk", "kmhmk", "kmhmk", "kmmmk", "kmmmk"]),
    "band_innen": bild(ROT, ["kdddk"]),
    "band_ende": bild(ROT, ["kmmmk", "kmhmk", "kmhmk", "kmmmk", "kmmmk", "ggggg", "kmmmk", "km.mk", "k...k"]),
    "ende_innen": bild(ROT, ["kdddk"] * 5 + ["ooooo", "kdddk", "kd.dk", "k...k"]),
}

_BALKEN = {"bottom": "leer"}
USE = {
    "stufe_a": {**_BALKEN, "top": "halme_oben", "left": "halme_kante", "right": "halme_kante"},
    "stufe_b": {**_BALKEN, "top": "ring_oben", "left": "ring_kante", "right": "ring_kante"},
    "rand": {"top": "rand_oben", "left": "rand_kante", "right": "rand_kante", "bottom": "rand_unten"},
    "spitze": {**_BALKEN, "top": "spitze_oben", "left": "spitze_oben", "right": "spitze_oben"},
    "innenring": {"front": "ring_stoff", "back": "ring_stoff", "left": "ring_stoff", "right": "ring_stoff"},
    "kordel*": {"front": "kordel", "left": "kordel", "right": "kordel"},
    "knoten": {"front": "knoten"},
    "bandknoten": {"back": "knoten"},
    "band": {"front": "band_innen", "back": "band"},
    "band_ende": {"front": "ende_innen", "back": "band_ende", "bottom": "leer"},
}
COLORS = {
    "stufe_a": STROH["m"], "stufe_b": STROH["d"], "rand": STROH["s"], "spitze": STROH["s"],
    "innenring": "#8b1f25", "kordel*": "#ac292d", "knoten": "#ac292d",
    "bandknoten": "#ac292d", "band": ROT["d"], "band_ende": ROT["d"],
}
