"""Warmer, gehämmerter Stahl mit Kupfer, eingeprägte Salamischeibe, Schweinekopf auf den Wangen, roter Stiel mit Kerben, gedrehtes Metzgergarn."""
from malen import Bild, mische, zufall

D = "#1c0f18"                                                                  # tiefe Fugen
S = ["#1f1018", "#2f1a22", "#40252a", "#553238", "#8a5450", "#e0a898"]        # Stahl, dunkel → Kante im Licht
K = ["#6b2a22", "#a24630", "#cf6a3e", "#f08a4a", "#ffb877"]                    # Kupfer
R = ["#5a0f1e", "#7f1826", "#a3262e", "#c23a38", "#df5b4a"]                    # Lack und Wurst
WURST = ["#ff9478", "#ff6e58", "#e04c42"]                                       # Brät der Salamischeibe
G = ["#a06a50", "#d6a27c", "#f2cfac", "#ffe8ca"]                               # Garn
B = ["#2c5a34", "#417f3e", "#5fa04a", "#8cc463"]


def bild(zeilen, farben):
    b = Bild(len(zeilen[0]), len(zeilen))
    return b.je(lambda x, y, _: farben.get(zeilen[y][x]))


def stahl(b, h, saat):
    """Gehämmerte Platten: Dellen mit heller Ober- und dunkler Unterkante, unten dunkler."""
    def ton(x, y, _):
        s = 2 - (y > h * 0.66) + (y < h * 0.2)
        z = zufall((x + (y // 2) % 2) // 2, y // 2, saat)
        if z > 0.62:
            s += 1 if y % 2 == 0 else -1
        return S[max(0, min(4, s))]
    return Bild(b, h).je(ton)


# Wange des Kopfs: Schweinekopf auf ruhigem dunklem Grund; außen liegt der Rüssel zusätzlich als Würfel darüber
SCHWEIN = [
    "kkk....kkk",
    "krrk..krrk",
    "krrhkkhrrk",
    "kkhhhhhhkk",
    "khoghhgohk",
    "khoohhoohk",
    "khhhhhhhhk",
    "krllllllrk",
    "krmommomrk",
    "kkmmmmmmkk",
    ".kkkkkkkk.",
    "..........",
]
PINK = {"k": "#c8464a", "h": "#ffaca0", "r": "#ff7e78", "m": "#ff7a72", "l": "#ff938a", "o": D, "g": "#fff0dc"}
wange = Bild(10, 12, D).drauf(bild(SCHWEIN, PINK))
ruessel = bild(["llllll", "mommom", "mmmmmm"], PINK)

# Schlagplatten: vorn Rahmen mit Fase, Nieten und eingeprägter Salamischeibe
vorn = Bild(14, 14).je(lambda x, y, _: S[3] if x + y < 13 else S[2]).rand(S[4]).rechteck(0, 0, 14, 1, S[5]).rechteck(0, 0, 1, 14, S[5])
for x in (1, 12):
    vorn.punkt(x, 1, K[4]).punkt(x, 12, K[3])


def weit(x, y):
    return ((x - 6.5) ** 2 + (y - 6.5) ** 2) ** 0.5


# Prägung: durchgehender Ring, oben links Schatten, unten rechts Licht; darin Pelle, Brät und ungleich große Fettstücke
PELLE, FETT = "#a01c30", "#ffe0cc"
vorn.je(lambda x, y, f: f if weit(x, y) > 6.3 else (D if x + y < 13 else S[5]) if weit(x, y) > 5.2 else PELLE if weit(x, y) > 4.2 else WURST[(x + y > 10) + (x + y > 15)])
for x, y, b, h in ((4, 4, 3, 2), (5, 6, 1, 1), (8, 5, 2, 1), (7, 8, 2, 2), (4, 8, 1, 1), (9, 7, 1, 1)):
    vorn.rechteck(x, y, b, h, FETT)
kern = stahl(8, 8, 9).rechteck(0, 0, 8, 1, S[4])
hinten = Bild(12, 12, D).rand(S[4]).rechteck(0, 0, 12, 1, S[5])


# Plattenkanten in drei klaren Bahnen: helle Außenlinie, ruhige Mitte mit einem Glanzstück, dunkle Innenlinie
seite = Bild(14, 3).je(lambda x, y, _: S[5] if y == 0 else D if y == 2 else S[4] if 3 <= x <= 5 else S[3])
seite_hoch = Bild(3, 14).je(lambda x, y, _: S[5] if x == 0 or y == 0 else D if x == 2 or y == 13 else S[4] if 3 <= y <= 5 else S[3])

muffe = Bild(4, 3).je(lambda x, y, _: ["#ff9c64", K[2], K[1]][y] if x else ["#ffa870", "#f07c44", K[2]][y])

# Stiel: runder Verlauf quer, helle Kerben eingedreht
griff = Bild(4, 12).je(lambda x, y, _: [R[1], R[4], R[3], R[1]][x])
for y in (1, 5, 9):
    griff.rechteck(0, y, 4, 1, G[2]).punkt(0, y, G[1]).punkt(1, y, G[3]).punkt(3, y, G[1]).rechteck(0, y + 1, 4, 1, R[0])
perle = Bild(3, 2).je(lambda x, y, _: [[G[2], G[3], G[2]], [G[1], G[2], G[0]]][y][x])
knauf = Bild(5, 3).je(lambda x, y, _: R[[3, 2, 1][y] + (1 if x in (1, 2) and y < 2 else -1 if x == 4 else 0)])

# Garn: helle Stränge laufen schräg über vier Reihen, dazwischen eine dunkle Rille, unten im Schatten
seil = Bild(4, 4).je(lambda x, y, _: mische([G[3], G[2], "#e6b890", G[0]][(x + y) % 4], "#7a3a34", 0.28 if y == 3 else 0))
blatt = Bild(5, 10).vieleck([(2.5, -0.6), (4.3, 2), (5.1, 5), (4.3, 8), (2.5, 10.6), (0.7, 8), (-0.1, 5), (0.7, 2)], B[2])
blatt.je(lambda x, y, f: f and (B[3] if x < 2 else B[2])).rand(B[1])
for y in (2, 5, 7):
    blatt.punkt(1, y, B[1]).punkt(3, y, B[0])
blatt.rechteck(2, 0, 1, 9, "#d2e69a")

TEXTURES = {
    "wange": wange.tex(fit=True), "ruessel": ruessel.tex(fit=True), "vorn": vorn.tex(fit=True), "hinten": hinten.tex(fit=True),
    "seite": seite.tex(fit=True), "seite_hoch": seite_hoch.tex(fit=True), "seite_hoch_m": seite_hoch.spiegel().tex(fit=True), "kern": kern.tex(texel=0.6),
    "glut": Bild(1, 1, "#ff8c46").tex(fit=True), "kupfer": muffe.tex(fit=True),
    "griff": griff.tex(fit=True), "perle": perle.tex(fit=True), "knauf": knauf.tex(fit=True), "seil": seil.tex(texel=0.4), "blatt": blatt.tex(fit=True),
    "leer": {"palette": {"a": "#000000"}, "rows": ["."], "fit": True},
}
S4 = ("front", "back", "left", "right")


def rundum(name, *seiten):
    return {f: name for f in seiten or S4}


USE = {
    "gurt": rundum("seil"), "seil": rundum("seil", "front", "back", "right"), "wickel": rundum("perle"), "knoten": rundum("perle", *S4, "top"), "ende": rundum("seil"),
    "kern": {"left": "wange", "right": "wange", "top": "kern", "bottom": "kern"},
    "ruessel": {"left": "ruessel"},
    "reif": {"left": "kern", "right": "kern", "top": "kern"},
    "platte_vorn": {"front": "vorn", "left": "seite_hoch", "right": "seite_hoch_m", "top": "seite", "bottom": "seite"},
    "platte_hinten": {"back": "hinten", "left": "seite_hoch_m", "right": "seite_hoch", "top": "seite", "bottom": "seite"},
    "stachel_d": {"bottom": "glut", "left": "glut"}, "stachel_c": {"bottom": "glut", "left": "glut"},         # Schattenseite bleibt warm statt oliv
    "zapfen": {**rundum("kupfer"), "bottom": "kupfer"},
    "muffe": rundum("kupfer"), "hals": rundum("knauf"), "perle": rundum("perle"), "griff": rundum("griff"),
    "knauf": rundum("knauf"), "knauf_dach": {"top": "kupfer"},
    "blatt": {"all": "leer", "front": "blatt", "back": "blatt"},
}
