#!/usr/bin/env python3
"""Schrift „Archivo“ für den Look Anschnitt im Spiel (braucht fontTools und brotli).

Aufruf aus mod/:  python3 tools/skin-textures/archivo.py

Rechnet aus der variablen Launcher-Schrift (launcher/public/fonts/archivo.woff2) drei feste Schnitte mit lateinischem
Zeichensatz und schreibt je Schnitt und Pixelgröße eine Schriftdefinition assets/salami/font/archivo/<schnitt>_<px>.json.
Minecraft zeichnet TTF-Glyphen ohne Zwischenstufen beim Skalieren; darum gibt es jede Größe in echten Bildschirmpixeln
(siehe Archivo.java – SIZES muss zu diesen Listen passen). Die Definitionen haben absichtlich keinen Verweis auf
minecraft:default: Texte mit anderen Zeichen zeichnet Archivo.java in Minecrafts Schrift.
"""
import json, pathlib, shutil
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

MOD = pathlib.Path(__file__).resolve().parents[2]
SRC = MOD.parent / "launcher/public/fonts"
OUT = MOD / "src/main/resources/assets/salami/font"
# Schnitt: (Achsen, Laufweite in em, Größen in Bildschirmpixeln)
SMALL = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 27, 30, 33, 36, 40]
BIG = [9, 11, 13, 15, 17, 19, 21, 24, 26, 28, 30, 34, 39, 45, 51, 60, 68]
FACES = {
    "wide": ({"wght": 900, "wdth": 125}, -0.03, BIG),
    "bold": ({"wght": 680, "wdth": 100}, 0, SMALL),
    "text": ({"wght": 520, "wdth": 100}, 0, SMALL),
}
CHARS = [*range(0x20, 0x7F), *range(0xA0, 0x100), 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E,
         0x2022, 0x2026, 0x2039, 0x203A, 0x20AC, 0x2212]

(OUT / "archivo").mkdir(parents=True, exist_ok=True)
for name, (axes, spacing, sizes) in FACES.items():
    font = instancer.instantiateVariableFont(TTFont(SRC / "archivo.woff2"), axes)
    options = subset.Options(layout_features=[], hinting=False, notdef_outline=True, name_IDs=[0, 1, 2, 13, 14])
    sub = subset.Subsetter(options)
    sub.populate(unicodes=CHARS)
    sub.subset(font)
    missing = [chr(c) for c in CHARS if c not in font.getBestCmap()]
    if missing:
        print(name, "fehlt:", "".join(missing))
    shift = round(font["head"].unitsPerEm * spacing)
    for glyph, (advance, bearing) in font["hmtx"].metrics.items():
        if advance > 0:
            font["hmtx"].metrics[glyph] = (max(0, advance + shift), bearing)
    # Wortabstand: in kleinen Größen rundet Minecraft ihn sonst fast weg
    if name != "wide":
        space = font.getBestCmap()[0x20]
        font["hmtx"].metrics[space] = (round(font["hmtx"].metrics[space][0] * 1.25), 0)
    font.flavor = None
    font.save(OUT / f"archivo-{name}.ttf")
    for px in sizes:
        definition = {"providers": [{"type": "ttf", "file": f"salami:archivo-{name}.ttf", "size": px, "oversample": 1.0}]}
        (OUT / "archivo" / f"{name}_{px}.json").write_text(json.dumps(definition) + "\n")
    print(name, (OUT / f"archivo-{name}.ttf").stat().st_size, "Bytes, Versalhöhe", font["OS/2"].sCapHeight / font["head"].unitsPerEm)
shutil.copy(SRC / "archivo-OFL.txt", OUT / "archivo-OFL.txt")
