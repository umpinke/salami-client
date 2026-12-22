"""Texturen des Zauberbuchs: violettschwarzes Leder mit leuchtenden Runen, mattes Silber, Pergament, Tränke mit Blasen."""

LEDER = {"k": "#1b132f", "d": "#281c48", "m": "#382862", "l": "#4d3988", "v": "#8a5cff", "s": "#8f91b0", "S": "#c3c6dc",
         "t": "#4fe3e0", "w": "#c9fff6", "T": "#2a8fa6"}
SILBER = {"k": "#4c4c6a", "d": "#7d7f99", "m": "#a3a6bf", "l": "#c6c9dd", "h": "#f1f3ff"}
GURT = {"k": "#1d1630", "d": "#2c2040", "m": "#3d2d55", "l": "#5b457a", "n": "#6b5490", "s": "#d3d6ea", "v": "#7a5cc8"}
RIEMEN = {"k": "#3b2532", "d": "#583a3e", "m": "#7a5444", "l": "#a27a56", "n": "#d9b98a"}
PAPIER = {"k": "#8f7650", "d": "#b59a6a", "m": "#d3bb88", "l": "#e8d6a8", "h": "#f7ebc8", "v": "#6a45c4"}
TUERKIS = {"k": "#135a78", "d": "#1f8ba0", "m": "#34bcc4", "l": "#4fe3e0", "h": "#a5fbf1", "w": "#f4fffd"}

# Erfundene Zauberzeichen, 3 × 5
RUNEN = [
    ["# #", "# #", "###", " # ", " # "],
    [" # ", "# #", "# #", " # ", "###"],
    ["###", " # ", "# #", " # ", " # "],
    [" # ", "###", " # ", "# #", "# #"],
    ["###", "# #", " # ", " # ", "###"],
    ["# #", "# #", " # ", "# #", "###"],
]


def flaeche(breite, hoehe, zeichen="m"):
    return [[zeichen] * breite for _ in range(hoehe)]


def setze(bild, x, y, muster, farbe=None):
    """Muster mit der linken oberen Ecke auf x, y; Leerzeichen = lassen, farbe ersetzt '#' (eine je Zeile)."""
    for j, zeile in enumerate(muster):
        for i, zeichen in enumerate(zeile):
            if zeichen != " ":
                bild[y + j][x + i] = farbe[j] if zeichen == "#" else zeichen


def fertig(bild):
    return ["".join(z) for z in bild]


def deckel():
    """21 × 26. Das Auge verdeckt Spalte 1–13/Zeile 9–17, das Schloss 16–19/11–15, die Ecken ab Spalte 16 je 5 Zeilen."""
    b = flaeche(21, 26)
    b[0], b[25] = list("k" + "l" * 20), list("k" * 21)
    for y in range(1, 25):
        b[y][0], b[y][20] = "k", "d"
    b[1][2:19] = b[24][2:19] = "s" * 17  # Rahmen: Silberlinie
    for y in range(1, 25):
        b[y][18] = "s"
    for i, x in enumerate((2, 6, 10)):
        setze(b, x, 3, RUNEN[i], "wtttT")
        setze(b, x, 18, RUNEN[i + 3], "wtttT")
    for y in (5, 20):
        setze(b, 14, y - 1, [" l ", "lvl", " l "])
    return fertig(b)


def ruecken():
    """7 × 25. Bünde liegen auf Zeile 4–5, 12, 20–21; dazwischen zwei große Zeichen."""
    b = [list("kdmmmdk") for _ in range(25)]
    b[0], b[24] = list("kSSSSSk"), list("ksssssk")
    setze(b, 2, 6, RUNEN[1], "wtttT")
    setze(b, 2, 14, RUNEN[5], "wtttT")
    b[2][3], b[22][3] = "v", "v"
    return fertig(b)


def guertel():
    """32 × 7: Naht oben und unten, Silbernieten mit violettem Schein in den Lücken neben Schnalle und Schlaufen."""
    b = [list(z * 32) for z in "lnmmmnk"]  # durchgehende Naht: Stiche wirken aus der Ferne wie Rauschen
    for x in (8, 21):
        setze(b, x, 2, [" v ", "vsv", " v "])
    for x in (2, 29):
        b[3][x] = "s"
    return fertig(b)


def pergament():
    """26 × 6: Siegel über Spalte 11–14, Riemen über 4–6 und 19–21; Tinte in den Lücken."""
    b = [list(z * 26) for z in "hlmmdk"]
    for x in (7, 16):
        setze(b, x, 1, ["# #", " # ", "# #"] if x == 7 else ["###", " # ", "# #"], "vvv")
    for y in range(6):  # ausgefranste, nachgedunkelte Enden
        b[y][0] = b[y][25] = "d" if y < 4 else "k"
    b[2][1] = b[1][24] = b[3][24] = "d"
    return fertig(b)


TEXTURES = {
    "deckel": {"palette": LEDER, "rows": deckel(), "fit": True},
    "ruecken": {"palette": LEDER, "rows": ruecken(), "fit": True},
    "band": {"palette": {"l": "#a888f8", "m": "#7850dc", "d": "#4c3098"}, "rows": ["l", "m", "d"], "fit": True},
    "seiten": {"palette": PAPIER, "rows": ["dlmhmldlk", "dhmlmhdmk", "dlmhmldlk"], "fit": True},
    "iris": {"palette": TUERKIS, "rows": ["kdmmmdk", "dwwlllm", "mwhhhlm", "mlhhhlm", "mllhllm", "dmlllmd", "kdmmmdk"], "fit": True},
    "silber": {"palette": SILBER, "rows": ["hhl", "lmd", "ddk"], "fit": True},
    "silber_ring": {"palette": SILBER, "rows": ["h", "m", "k"], "fit": True},
    "schloss": {"palette": {**SILBER, "n": "#150f24"}, "rows": ["hhhhl", "hlllm", "lnnnd", "lnnnd", "lmnmd", "lmnmd", "ddddk"], "fit": True},
    "mond": {"palette": SILBER, "rows": ["hhlmd"], "texel": 0.26},
    "guertel": {"palette": GURT, "rows": guertel(), "fit": True},
    "riemen": {"palette": RIEMEN, "rows": ["lll", "lnd", "lmd", "lmd", "lmd", "lmd", "lnd", "kkk"], "fit": True},
    "pergament": {"palette": PAPIER, "rows": pergament(), "fit": True},
    "siegel": {"palette": {"k": "#3b2288", "d": "#5a38b4", "m": "#8a5cff", "l": "#b796ff", "w": "#ece2ff"}, "rows": [
        "dlllm", "lwwmd", "lwmmd", "lwwmd", "mdddk"], "fit": True},
    "trank_violett": {"palette": {"g": "#c6aaf2", "w": "#ffffff", "h": "#e3b8ff", "l": "#b06cf5", "m": "#9448e8", "d": "#6e2cc0", "k": "#4c1d92"}, "rows": [
        "ggggggg", "gwggggg", "hhhhhhh", "lwlllhm", "mwmmmmd", "mmmhmmd", "dhmmmdk", "kdddddk"], "fit": True},
    "trank_rand": {"palette": {"g": "#a395cc", "h": "#b58ae0", "m": "#7a38c8", "d": "#5a24a4", "k": "#3f187c"}, "rows": list("gghmmddk"), "fit": True},
    "trank_tuerkis": {"palette": {**TUERKIS, "g": "#a9dfe6"}, "rows": [
        "gggg", "gwgg", "hhhh", "lwlm", "mwmm", "mmhd", "mhmd", "dmdk"], "fit": True},
}


def seiten(name, *flaechen):
    return {f: name for f in flaechen or ("front", "back", "left", "right")}


# Verdeckte und zum Bein zeigende Flächen bleiben einfarbig, das spart Flächen im Spiel.
USE = {
    "guertel": seiten("guertel", "front", "back"),
    "guertel_schlaufe_*": seiten("riemen", "front", "back"),
    "rolle_riemen_*": seiten("riemen", "front", "back"),
    "oese_r_*": seiten("riemen", "front", "back"),
    "oese_l_*": seiten("silber", "front", "back"),
    "rolle_knauf": seiten("silber", "front", "back"),
    "rolle_papier_flach": {"back": "pergament"},
    "rolle_siegel": {"back": "siegel"},
    "mond_[bs]*": {"front": "mond"},
    "mond_stein": {"front": "iris"},
    "buch_deckel": {"left": "deckel"},
    "buch_ruecken": {"front": "ruecken"},
    "buch_bund": seiten("band"),
    "buch_riemen": seiten("band"),
    "buch_seiten": seiten("seiten", "back", "top", "bottom"),
    "buch_ecke_*": seiten("silber", "left", "back"),
    "auge_fassung_*": seiten("silber", "left", "back"),
    "kette_oese": seiten("silber", "left", "back"),
    "buch_schloss": {"left": "schloss"},
    "auge": {"left": "iris"},
    "flasche_*_rand": seiten("silber_ring"),
    "flasche_*_hals": seiten("silber_ring"),
    "flasche_gross_bauch_y": {**seiten("trank_violett", "front", "back"), **seiten("trank_rand", "left", "right")},
    "flasche_gross_bauch_x": {"right": "trank_violett", **seiten("trank_rand", "left", "front", "back")},
    "flasche_gross_kern": {"right": "trank_violett", **seiten("trank_rand", "left", "front", "back")},
    "flasche_klein_[xy]": seiten("trank_tuerkis", "front", "back", "right"),
}
# mond_stein passt auch auf mond_[bs]*; die spätere Zeile gewinnt.
COLORS = {
    "guertel": "#3d2d55",
    "guertel_schlaufe_*": "#7a5444", "rolle_riemen_*": "#7a5444", "rolle_stab": "#583a3e", "oese_r_*": "#7a5444",
    "oese_l_*": "#a3a6bf", "rolle_knauf": "#a3a6bf", "kette_*": "#a3a6bf", "mond_*": "#b4b7ce", "mond_stein": "#4fe3e0",
    "rolle_papier_flach": "#d3bb88", "rolle_papier_hoch": "#c4aa78", "rolle_siegel": "#7a4ee0",
    "buch_deckel": "#382862", "buch_ruecken": "#382862", "buch_deckel_innen": "#1b132f", "auge_pupille": "#1b132f",
    "buch_bund": "#7850dc", "buch_riemen": "#7850dc", "lesezeichen": "#4fe3e0",
    "buch_seiten": "#d3bb88", "buch_ecke_*": "#a3a6bf", "auge_fassung_*": "#a3a6bf", "buch_schloss": "#a3a6bf", "auge": "#4fe3e0",
    "korken_*": "#b08050", "flaschen_schnur": "#c4a878", "flasche_*": "#a3a6bf",
    "flasche_gross_kern": "#a45fec", "flasche_gross_bauch_*": "#a45fec", "flasche_klein_[xy]": "#4cc6cc",
}
