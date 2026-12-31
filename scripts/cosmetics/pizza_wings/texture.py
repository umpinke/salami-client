"""Käse in Bahnen mit Blasen, Soßenrand und Fäden; Kruste mit Röststellen; Salami mit dunklem Rand und Fett."""
import math

from malen import Bild, verlauf, zufall

T = 0.85
SCHULTER, ELLE, HAND = (-0.7, -0.9), (5.5, 3.6), (8.8, 10.6)
F1 = (HAND, (14.4, 15.8), (22.2, 16.7))
F2 = (HAND, (16.2, 5.4), (22.8, -3.4))
F3 = (HAND, (10.4, -12.6))
SALAMI = ((2.7, -3.2, 1.5), (6.9, -1.9, 1.9), (14.0, 2.4, 1.9), (13.9, 11.1, 1.85))
BLATT = ((5.0, 0.9, 1.4), (12.9, -2.9, 1.6))
LEER = {"palette": {"a": "#000000"}, "rows": ["."], "fit": True}

# ------------------------------------------------------------------ Belag

ROT = {"d": "#5c1220", "h": "#94222c", "r": "#7a1826", "a": "#a3262f", "b": "#c03a38", "c": "#dc5a4a", "f": "#f2d8c0"}
salami = {"palette": ROT, "rows": [".hhr.", "hcbfr", "hbabr", "rfbar", ".rrd."], "fit": True}
ring_h = {"palette": {"r": "#6a1622"}, "rows": [".rrr."], "fit": True}
ring_v = {"palette": {"r": "#6a1622"}, "rows": [".", "r", "r", "r", "."], "fit": True}
GRUEN = {"d": "#2f6b34", "g": "#4f9a44", "h": "#86c25a"}
blatt = {"palette": GRUEN, "rows": ["..ggd", ".gghd", "gghgd", "ghgd.", "hdd.."], "fit": True}

# ------------------------------------------------------------------ Käse


def bogen(a, m, b, n=14):
    """Gebogener Rand von a nach b, zur Hand hin eingezogen (m = Zugpunkt)."""
    return [tuple((1 - t) ** 2 * p + 2 * t * (1 - t) * q + t * t * r for p, q, r in zip(a, m, b)) for t in (i / n for i in range(n + 1))]


# die Haut endet vor den Fingerspitzen: dazwischen drei tiefe Bögen, die Spitzen stehen als Krallen heraus
E1, E2, E3 = (20.9, 16.5), (21.2, -1.6), (10.2, -9.7)
RAND_INNEN = bogen((0.2, -8.2), (5.2, -1.2), E3)
RAND_MITTE = bogen(E3, (15.2, 0.4), E2)
RAND_AUSSEN = bogen(E2, (12.0, 7.4), E1)
HAUT_INNEN = [(0, -0.6), ELLE, HAND, E3, *RAND_INNEN[::-1]]
HAUT_AUSSEN = [HAND, F1[1], E1, *RAND_AUSSEN[::-1], *RAND_MITTE[::-1]]
#        x, unteres Ende, Tropfen: je Bogen ein langer Käsefaden mit Tropfen und ein kurzer (außen nur einer, sonst füllt er den Bogen)
FAEDEN_INNEN = ((2.7, -11.0, 1), (5.9, -6.9, 0))
FAEDEN_AUSSEN = ((13.2, -8.2, 1), (17.4, -4.2, 0), (18.4, 10.0, 1))
#        geröstete Blasen: x, z
BLASEN = ((11.4, 6.0), (16.3, 13.6))

HAUTTON = verlauf(["#ffdb78", "#ffc850", "#ffb53e", "#ff9e2c", "#f58422", "#e4641c"], 8)
SOSSE = "#a92a1d"


def drin(ecken, a, b):
    innen = False
    for (x0, y0), (x1, y1) in zip(ecken, ecken[1:] + ecken[:1]):
        if (y0 > b) != (y1 > b) and a < (x1 - x0) * (b - y0) / (y1 - y0) + x0:
            innen = not innen
    return innen


def weg(p, linie):
    best = 99.0
    for (x0, y0), (x1, y1) in zip(linie, linie[1:]):
        u, v = x1 - x0, y1 - y0
        t = max(0, min(1, ((p[0] - x0) * u + (p[1] - y0) * v) / (u * u + v * v)))
        best = min(best, math.hypot(p[0] - x0 - t * u, p[1] - y0 - t * v))
    return best


def haut(spalten, zeilen, x0, z0, ecken, raender, faeden, knochen):
    """knochen: (Linie, halbe Breite der Stange) – die Soße schaut überall gleich weit darunter hervor."""
    def ort(i, j):
        return x0 + (i + 0.5) * T, z0 - (j + 0.5) * T

    form = {(i, j) for i in range(spalten) for j in range(zeilen) if drin(ecken, *ort(i, j))}
    zumrand = {p: min(weg(ort(*p), r) for r in raender) for p in form}
    zumarm = {p: min(weg(ort(*p), k) - breit for k, breit in knochen) for p in form}
    kante = {(i, j) for i, j in form if zumrand[i, j] < 1.1 and any(n not in form for n in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)))}
    faden = {}
    for fx, unten, tropfen in faeden:  # oben drei Bildpunkte breit, dann zwei, dann einer: der Käse zieht sich
        k, ende = int((fx - x0) / T), int((z0 - unten) / T)
        rand = max(j for i, j in form if i == k and ort(i, j)[1] > unten)
        faden[k, rand - 1] = "#ffcb58"
        faden[k, rand] = "#ffb53e"
        for j in range(rand + 1, ende + 1):
            t = (j - rand) / max(1, ende - rand)
            d = j - rand
            for i in range(k - (d < 2), k + 1 + (d < 3)):
                faden[i, j] = FADEN[min(5, int(t * 6))] if i == k else ("#e8842a" if i > k else "#ffb53e")
        if tropfen:
            faden.update({(k, ende - 1): "#fff3c4", (k + 1, ende - 1): "#ffb53e", (k, ende): "#ffb53e", (k + 1, ende): "#e8842a", (k, ende + 1): "#e07a24", (k + 1, ende + 1): "#c85a1c"})
        else:
            faden[k, ende] = "#ffc850"

    def ton(i, j, _):
        p, (x, z) = (i, j), ort(i, j)
        if p in faden and (p not in form or p in kante or faden[p] == "#ffcb58"):
            return faden[p]
        if p not in form:
            return None
        if p in kante:  # angebackene Kante zeichnet die drei Bögen nach
            return "#b83a18"
        if zumarm[p] < 0.5:
            return SOSSE
        for bild, teile in ((salami, SALAMI), (blatt, BLATT)):  # der Belag liegt hinten auf und scheint nach vorn durch
            for sx, sz, r in teile:
                a, b = int((x - sx + r) / r * 2.5), int((sz + r - z) / r * 2.5)
                if 0 <= a < 5 and 0 <= b < 5 and abs(x - sx) < r and abs(z - sz) < r and bild["rows"][b][a] != ".":
                    return bild["palette"][bild["rows"][b][a]]
        for sx, sz, r in SALAMI:  # heller Fettrand um jede Scheibe
            if math.hypot(x - sx, z - sz) < r + 0.5:
                return "#ffcb58" if z > sz else "#ff9f30"
        for bx, bz in BLASEN:  # Käseblase: Glanzpunkt oben, unten geröstet
            di, dj = i - int((bx - x0) / T), j - int((z0 - bz) / T)
            if di in (0, 1) and dj in (0, 1):
                return (("#ffedb0", "#f0a040"), ("#e08a34", "#b0602a"))[dj][di]
        if zumarm[p] > 1.6 and any(n in kante for n in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1))):
            return "#ee6a1c"
        t = (zumarm[p] - 0.6) / (zumarm[p] - 0.6 + zumrand[p] + 0.01)
        # der Käse läuft in senkrechten Bahnen: jede Spalte ist ein Stück weiter als die nächste
        return HAUTTON[max(0, min(7, round(0.2 + 7 * t + 0.6 * (zufall(i, 0, 21) - 0.5))))]

    return Bild(spalten, zeilen).je(ton)


FADEN = ["#ffb53e", "#fbaa38", "#f59a32", "#f08f2e", "#e8842a", "#e07a24"]
innen = haut(13, 27, 0, 10.7, HAUT_INNEN, (RAND_INNEN,), FAEDEN_INNEN, (((SCHULTER, ELLE, HAND), 1.2), (F3, 0.6)))
aussen = haut(15, 32, 8.8, 17.2, HAUT_AUSSEN, (RAND_MITTE, RAND_AUSSEN), FAEDEN_AUSSEN, ((F1, 0.75), (F2, 0.7), (F3, 0.6)))

# ------------------------------------------------------------------ Kruste

TEIG = {"h": "#f0c98a", "l": "#e3ab66", "m": "#cf8f4a", "b": "#b8743a", "d": "#9a5a2c", "r": "#7a4322", "k": "#552b18", "v": "#32160f"}


def teig(texel, *zeilen):
    return Bild(len(zeilen[0]), len(zeilen)).je(lambda x, y, _: TEIG[zeilen[y][x]]).tex(texel=texel), Bild(len(zeilen[0]), len(zeilen)).je(lambda x, y, _: TEIG[zeilen[y][-1 - x]]).tex(texel=texel)


# Die ersten vier Zeilen sind eine Teigblase (heller Buckel, dunkler Fuß): jeder Blasenwürfel zeigt genau sie.
KRUSTE = teig(0.87, "lhm", "hlb", "mrk", "lmb", "hmb", "lrr", "mkr", "lmd", "hlb", "lmb", "rmd", "krb", "lmb")
FINGER = teig(0.75, "lm", "hb", "rb", "lb", "lb", "lr", "lk", "lb", "hb", "rb", "rb", "lb", "lb")
seite = teig(1.95, "l", "b", "m", "d")[0]
# von der verkohlten Kralle zur hellen Kruste; der dritte Finger ist eine einzige Stange und zeigt alle Zeilen
SPITZE = "vv vv kk kr rr rr dr dd bb kb kb bm lb lb lr lr lb lb ml rl rl lb lb lb kb kb lb lb"
spitze = teig(0.75, *SPITZE.split())[0]
spitze_s = teig(0.75, *(z[1] for z in SPITZE.split()))[0]

TEXTURES = {
    "leer": LEER, "innen": innen.tex(fit=True), "innen_m": innen.spiegel().tex(fit=True),
    "aussen": aussen.tex(fit=True), "aussen_m": aussen.spiegel().tex(fit=True),
    "kruste": KRUSTE[0], "kruste_m": KRUSTE[1], "finger": FINGER[0], "seite": seite, "spitze": spitze, "spitze_s": spitze_s,
    "kralle": {"palette": {"a": "#d9713a", "b": "#8a3a1e", "c": "#451c12"}, "rows": ["abc"], "fit": True}, "salami": salami, "ring_h": ring_h, "ring_v": ring_v, "blatt": blatt,
}
RING = {"left": "ring_v", "right": "ring_v", "top": "ring_h", "bottom": "ring_h"}


def stange(bild, seite, tag):
    """Helle Kante immer an der Oberseite: rechts ist vorn und hinten vertauscht."""
    vorn, hinten = (bild, bild) if bild != "kruste" else (bild, bild + "_m") if tag == "l" else (bild + "_m", bild)
    return {"front": vorn, "back": hinten, "left": seite, "right": seite, **({"bottom": "leer"} if bild == "spitze" else {})}


USE = {
    # gemalt ist mit der Schulter links: so liegt es rechts von hinten, links gespiegelt
    **{f"haut{teil}_{tag}": {"all": "leer", "back": teil + ("_m" if tag == "l" else "")} for tag in "lr" for teil in ("innen", "aussen")},
    **{f"{teil}_{tag}": stange(*bilder, tag) for tag in "lr" for teil, bilder in (("arm", ("kruste", "seite")), ("finger", ("finger", "seite")), ("spitze", ("spitze", "spitze_s")))},
    "kralle_*": {"front": "kralle", "back": "kralle", "bottom": "leer"},
    "salami": {"front": "leer", "back": "salami", **RING},
    "blatt_*": {"all": "leer", "back": "blatt"},
}
