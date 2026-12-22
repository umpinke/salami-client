"""Texturen des Runenkreises: dunkle Steintafeln mit Leuchtrunen (Türkis und Violett), Kristall mit Facetten,
Ring aus Lichtstücken, dazwischen Lücken, Knoten aus Gold.

Die Runen sind erfunden (Auge, Mond, Irrgang, Sanduhr, Schlüssel). Der Eintrag leuchtet, Licht und Schatten stecken in
den Farben."""

STEIN = {"l": "#443669", "m": "#1d1630", "k": "#130e22"}
TUERKIS = {**STEIN, "w": "#f4fffd", "t": "#62f2ec", "g": "#17384b"}
VIOLETT = {**STEIN, "w": "#fbf4ff", "t": "#cfaeff", "g": "#35236a"}

# w = Kern, t = Strich, Punkt = Stein; 7 × 10 Zellen, die äußere Zellreihe bleibt Stein
AUGE = [".......",
        "...t...",
        ".......",
        "..ttt..",
        ".t...t.",
        ".t.w.t.",
        ".t...t.",
        "..ttt..",
        "...w...",
        "......."]
MOND = [".......",
        "..ttt..",
        ".ttw...",
        ".tw..t.",
        ".tw....",
        ".tw..t.",
        ".ttw...",
        "..ttt..",
        ".......",
        "......."]
IRRGANG = [".......",
           ".ttttt.",
           ".t...t.",
           ".t.w.t.",
           ".t.t.t.",
           ".t.ttt.",
           ".t.....",
           ".ttttt.",
           ".....w.",
           "......."]
SANDUHR = [".......",
           ".ttttt.",
           ".t...t.",
           "..t.t..",
           "...w...",
           "...w...",
           "..t.t..",
           ".twwwt.",
           ".ttttt.",
           "......."]
SCHLUESSEL = [".......",
              "..ttt..",
              ".t...t.",
              ".t.w.t.",
              "..ttt..",
              "...t...",
              "...tt..",
              "...t...",
              "...ww..",
              "......."]


def tafel(rune):
    """Stein mit heller Oberkante und dunkler Unterkante; um jeden Strich ein matter Schein."""
    hoch, breit = len(rune), len(rune[0])
    bild = []
    for y in range(hoch):
        zeile = ""
        for x in range(breit):
            zeichen = rune[y][x]
            if zeichen == ".":
                nah = any(0 <= y + j < hoch and 0 <= x + i < breit and rune[y + j][x + i] != "."
                          for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                rand = "l" if y == 0 else "k" if y == hoch - 1 else "m"
                zeichen = "g" if nah and 0 < y < hoch - 1 and 0 < x < breit - 1 else rand
            zeile += zeichen
        bild.append(zeile)
    return bild


def ring():
    """Ein Balken ist 8 Zellen lang und eine dick. Zeile 0 und Spalte 0 sind gleich, die Folge ist in sich
    gespiegelt: So sitzen die Lücken auf allen vier Seiten und in beiden Laufrichtungen an derselben Stelle."""
    folge = ".v.tt.v."
    return [folge] + [z + folge[1:] for z in folge[1:]]


KRISTALL = {"a": "#ffffff", "b": "#e6d2ff", "c": "#c39bff", "d": "#9a63ff", "e": "#6f3fdb", "f": "#4d28a8",
            "s": "#a9fbf4", "t": "#4fe3e0", "u": "#2b9fc4"}
# ein heller Schliff läuft schräg über jede Seite, unten geht das Violett in Türkis über
HELL = ["cccc", "cccb", "ccbd", "cbdd", "addd", "dddd"]
DUNKEL = ["dddd", "dddc", "ddce", "dcee", "ceee", "eeee"]

TEXTURES = {
    "auge": {"palette": TUERKIS, "rows": tafel(AUGE), "fit": True},
    "mond": {"palette": VIOLETT, "rows": tafel(MOND), "fit": True},
    "irrgang": {"palette": VIOLETT, "rows": tafel(IRRGANG), "fit": True},
    "sanduhr": {"palette": TUERKIS, "rows": tafel(SANDUHR), "fit": True},
    "schluessel": {"palette": TUERKIS, "rows": tafel(SCHLUESSEL), "fit": True},
    "kerbe": {"palette": {"m": "#2b2147", "t": "#8a5cff"}, "rows": ["mtm"], "fit": True},
    "ring": {"palette": {"v": "#8a5cff", "t": "#4fe3e0"}, "rows": ring(), "texel": 0.5175},
    "gold": {"palette": {"h": "#fff3c4", "l": "#f0cd6c", "d": "#b98a35"}, "rows": ["hl", "ld"], "fit": True},
    "kristall_hell": {"palette": KRISTALL, "rows": HELL, "fit": True},
    "kristall_dunkel": {"palette": KRISTALL, "rows": DUNKEL, "fit": True},
    "ansatz_hell": {"palette": KRISTALL, "rows": ["ab", "bc"], "fit": True},
    "ansatz_dunkel": {"palette": KRISTALL, "rows": ["cd", "de"], "fit": True},
    "fuss_hell": {"palette": KRISTALL, "rows": ["ct", "ts"], "fit": True},
    "fuss_dunkel": {"palette": KRISTALL, "rows": ["eu", "ut"], "fit": True},
    "rand": {"palette": {"l": "#c4a3ff", "v": "#8a5cff", "d": "#6238cc"}, "rows": ["l", "v", "v", "v", "d"], "fit": True},
    "splitter_violett": {"palette": {"v": "#9f78ff"}, "rows": ["v"], "fit": True},
}


def beidseitig(name):
    return {"front": name, "back": name}


FACETTEN = {"front": "kristall_hell", "back": "kristall_hell", "left": "kristall_dunkel", "right": "kristall_dunkel"}
ANSATZ = {"front": "ansatz_hell", "back": "ansatz_hell", "left": "ansatz_dunkel", "right": "ansatz_dunkel"}

USE = {
    "tafel_vorn_l": beidseitig("auge"),
    "tafel_vorn_r": beidseitig("mond"),
    "tafel_seite_l": beidseitig("irrgang"),
    "tafel_seite_r": beidseitig("sanduhr"),
    "tafel_hinten": beidseitig("schluessel"),
    "tafel_kappe": beidseitig("kerbe"),
    "tafel_fuss": beidseitig("kerbe"),
    "ring": "ring",
    "ring_knoten": "gold",
    "kristall_mitte": FACETTEN,
    "kristall_oben": ANSATZ,
    "kristall_unten": {"front": "fuss_hell", "back": "fuss_hell", "left": "fuss_dunkel", "right": "fuss_dunkel"},
    "tafel_rand": {"front": "rand", "back": "rand", "left": "rand", "right": "rand"},
    "splitter": {"back": "splitter_violett", "bottom": "splitter_violett"},
}

COLORS = {
    "tafel_*": "#2b2147",
    "tafel_rand": "#8a5cff",
    "ring": "#8a5cff",
    "ring_knoten": "#e3bd60",
    "kristall_*": "#a878ff",
    "kristall_spitze_*": "#f3e8ff",
    "splitter": "#7df0ee",
}
