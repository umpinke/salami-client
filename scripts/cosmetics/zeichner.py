"""
Zeichnet Würfelmodelle und die Spielfigur mit numpy – ohne Blender, ein Bild in Bruchteilen einer Sekunde.

Für jede sichtbare Fläche wird je Bildpunkt der Schnitt mit dem Sehstrahl gerechnet; Texturen bleiben dadurch scharf.
Koordinaten wie im Spiel (x+ links vom Spieler, y+ unten, z− vorn, Nullpunkt mitten im Hals), Licht wie an Wesen im Spiel.
Benutzt von schnell.py (Cosmetics) und scripts/emotes/ansicht.py (Emotes).
"""

import math
import os

import numpy as np
from PIL import Image, ImageFont

import baker

HIER = os.path.dirname(os.path.abspath(__file__))
#: Minecrafts zwei Lichter für Wesen, in Welt-Koordinaten (y nach oben)
LICHTER = [np.array(v) / np.linalg.norm(v) for v in ((0.2, 1.0, -0.7), (-0.2, 1.0, 0.7))]
#: Spielmodell (y nach unten) → Welt (y nach oben), eine halbe Drehung um z
WELT = np.array((-1.0, -1.0, 1.0))
SCHULTER = (6.5, -1.0, 0.0)


def matrix(at=(0, 0, 0), rot=(0, 0, 0)):
    return np.array(baker._matrix(at, rot), dtype=float)


def skalieren(faktor):
    m = np.eye(4)
    m[:3, :3] *= faktor
    return m


def farbe(hexwert):
    return [int(hexwert[i : i + 2], 16) for i in (1, 3, 5)] + [255]


def textur_bild(tex):
    """Textur aus dem Katalog → Feld (Zeilen, Spalten, RGBA)."""
    leer = [0, 0, 0, 0]
    tafel = {k: farbe(v) for k, v in tex["palette"].items()}
    return np.array([[tafel.get(z, leer) for z in zeile] for zeile in tex["rows"]], dtype=np.uint8)


class Flaeche:
    """Rechteck im Raum: Ecke, zwei Richtungen (Länge 1), Maße, Bild und Schrittweite je Bildpunkt."""

    __slots__ = ("ecke", "u", "v", "n", "b", "h", "bild", "su", "sv", "glow", "wer", "seite", "kiste", "textur", "schnitt")

    def __init__(self, m, w, seite, bild, schritt, glow, wer):
        ecke, u, v, b, h, n = baker._face(seite, w[0], w[1], w[2], w[0] + w[3], w[1] + w[4], w[2] + w[5])
        dreh = m[:3, :3]
        mass = np.linalg.norm(dreh[:, 0])
        self.ecke = (dreh @ np.array(ecke, float) + m[:3, 3]) * WELT
        self.u, self.v, self.n = ((dreh @ np.array(k, float)) / mass * WELT for k in (u, v, n))
        self.b, self.h = b * mass, h * mass
        self.bild, self.glow, self.wer = bild, glow, wer
        self.seite, self.kiste, self.textur, self.schnitt = seite, None, None, None
        if schritt is None:  # einmal über die ganze Fläche
            self.su, self.sv = self.b / bild.shape[1], self.h / bild.shape[0]
        else:
            self.su = self.sv = schritt * mass

    def ecken(self):
        return np.array([self.ecke, self.ecke + self.u * self.b, self.ecke + self.u * self.b + self.v * self.h, self.ecke + self.v * self.h])


class Schraeg:
    """Stück einer Seitenfläche mit schrägen Rändern oben und unten (am Knick eines Gelenks). ``ecken``: links und rechts am
    Anfang, rechts und links am Ende; ``v``: Bildzeile an beiden Rändern. Die langen Seiten sind (fast) gleichgerichtet."""

    __slots__ = Flaeche.__slots__

    def __init__(self, m, ecken, v, seite, bild, wer):
        p = (ecken @ m[:3, :3].T + m[:3, 3]) * WELT
        self.v = (p[3] - p[0]) + (p[2] - p[1])
        self.v /= np.linalg.norm(self.v)
        quer = p[1] - p[0]
        self.u = quer - (quer @ self.v) * self.v
        self.b = float(np.linalg.norm(self.u))
        self.u /= self.b
        # nach oben gezeichnete Stücke laufen gegen die Bildzeilen, dann zeigt v × u nach innen
        self.n = np.cross(self.v, self.u) * (1 if v[1] > v[0] else -1)
        hoehen = [float((q - p[0]) @ self.v) for q in p]
        tief = min(hoehen)
        self.ecke = p[0] + self.v * tief
        self.h = max(hoehen) - tief
        # verdrehte Stücke sind nicht ganz eben: so weit dürfen sie über ihren Rand, damit keine Fuge klafft
        luft = 0.01 + 2.5 * abs(float((p[2] - p[0]) @ self.n))
        self.schnitt = (hoehen[0] - tief, hoehen[1] - tief, hoehen[3] - tief, hoehen[2] - tief, *v, min(0.3, luft))
        self.bild, self.glow, self.wer, self.seite, self.kiste, self.textur = bild, False, wer, seite, None, None
        self.su, self.sv = self.b / bild.shape[1], 1.0

    ecken = Flaeche.ecken


def flaechen(teile, texturen, m, glow=False, wer="teil", zusatz=None):
    """Alle Flächen einer Teileliste. ``zusatz(teil, tiefe)`` gibt eine weitere Drehung für das Teil zurück (Schwingen, follow)."""
    bilder = {k: textur_bild(t) for k, t in (texturen or {}).items()}
    raus = []

    def geh(teil, davor, tiefe):
        hier = davor @ matrix(teil.get("at", (0, 0, 0)), teil.get("rot", (0, 0, 0)))
        if zusatz:
            mehr = zusatz(teil, tiefe)
            if mehr is not None:
                hier = hier @ mehr
        t = teil.get("texture", {})
        je = {"all": t} if isinstance(t, str) else t
        voll = None
        for w in teil.get("boxes", ()):
            for seite in baker.FACES:
                name = je.get(seite, je.get("all"))
                if name is None:
                    if voll is None:
                        voll = np.array([[farbe(teil["color"])]], dtype=np.uint8)
                    raus.append(Flaeche(hier, w, seite, voll, None, glow, wer))
                    raus[-1].kiste = w
                else:
                    tex = texturen[name]
                    raus.append(Flaeche(hier, w, seite, bilder[name], None if tex.get("fit") else tex.get("texel", 1), glow, wer))
                    raus[-1].kiste, raus[-1].textur = w, name
        for kind in teil.get("parts", ()):
            geh(kind, hier, tiefe + 1)

    for teil in teile:
        geh(teil, m, 1)
    return raus


# ------------------------------------------------------------------ Figur

GELENK = {"head": (0, 0, 0), "body": (0, 0, 0), "right_arm": (-5, 2, 0), "left_arm": (5, 2, 0), "right_leg": (-1.9, 12, 0), "left_leg": (1.9, 12, 0)}
#        Würfel ab dem Gelenk, Haut (x, y), zweite Lage (x, y), Abstand
KOERPER = {
    "head": ((-4, -8, -4, 8, 8, 8), (0, 0), (32, 0), 0.5),
    "body": ((-4, 0, -2, 8, 12, 4), (16, 16), (16, 32), 0.25),
    "right_arm": ((-3, -2, -2, 4, 12, 4), (40, 16), (40, 32), 0.25),
    "left_arm": ((-1, -2, -2, 4, 12, 4), (32, 48), (48, 48), 0.25),
    "right_leg": ((-2, 0, -2, 4, 12, 4), (0, 16), (0, 32), 0.25),
    "left_leg": ((-2, 0, -2, 4, 12, 4), (16, 48), (0, 48), 0.25),
}


def felder(x, y, b, h, t):
    return {"top": (x + t, y, b, t), "bottom": (x + t + b, y, b, t), "right": (x, y + t, t, h), "front": (x + t, y + t, b, h), "left": (x + t + b, y + t, t, h), "back": (x + 2 * t + b, y + t, b, h)}


def skin_malen():
    """Neutraler Test-Skin: dunkler Hoodie, volles Haar in der zweiten Lage – daran sieht man, was in Haaren stecken bleibt."""
    s = np.zeros((64, 64, 4), np.uint8)
    zufall = np.random.default_rng(4)

    def male(feld, ton, von=0, bis=None, links=0, rechts=None):
        x, y, b, h = feld
        bis, rechts = h if bis is None else bis, b if rechts is None else rechts
        ton = np.array(farbe(ton)[:3], float)
        for j in range(von, bis):
            for i in range(links, rechts):
                s[y + j, x + i] = [*np.clip(ton * (1 + zufall.uniform(-0.045, 0.045)), 0, 255).astype(int), 255]

    haut, haar, hoodie, dunkel, hose, schuh, rot = "#d6a07c", "#3b2618", "#2c2733", "#221e28", "#2f3442", "#e6e1da", "#a8323a"
    kopf = felder(0, 0, 8, 8, 8)
    for seite in ("front", "left", "right"):
        male(kopf[seite], haut)
    male(kopf["bottom"], haut)
    male(kopf["back"], haar)
    male(kopf["top"], haar)
    male(kopf["front"], haar, 0, 2)
    for seite in ("left", "right"):
        male(kopf[seite], haar, 0, 4)
    x, y = kopf["front"][:2]
    for i, ton in ((1, "#ffffff"), (2, "#4a7a5a"), (5, "#4a7a5a"), (6, "#ffffff")):
        s[y + 4, x + i] = farbe(ton)
    for i in (3, 4):
        s[y + 6, x + i] = farbe("#a8685a")
    drueber = felder(32, 0, 8, 8, 8)
    male(drueber["top"], haar)
    male(drueber["back"], haar, 0, 7)
    for seite in ("left", "right"):
        male(drueber[seite], haar, 0, 4)
    male(drueber["front"], haar, 0, 2)
    for i in (0, 1, 4, 7):
        s[drueber["front"][1] + 2, drueber["front"][0] + i] = farbe(haar)
    rumpf = felder(16, 16, 8, 12, 4)
    for seite in rumpf:
        male(rumpf[seite], hoodie)
    male(rumpf["front"], dunkel, 7, 11, 1, 7)
    male(rumpf["front"], rot, 3, 5, 3, 5)
    for x, y in ((40, 16), (32, 48)):
        arm = felder(x, y, 4, 12, 4)
        for seite in arm:
            male(arm[seite], hoodie)
        for seite in ("front", "back", "left", "right"):
            male(arm[seite], dunkel, 8, 9)
            male(arm[seite], haut, 9)
        male(arm["bottom"], haut)
    for x, y in ((0, 16), (16, 48)):
        bein = felder(x, y, 4, 12, 4)
        for seite in bein:
            male(bein[seite], hose)
        for seite in ("front", "back", "left", "right"):
            male(bein[seite], schuh, 10)
            male(bein[seite], rot, 11)
        male(bein["bottom"], dunkel)
    return s


def schrift(groesse=13):
    """Schrift mit Umlauten für Beschriftungen."""
    for name in ("DejaVuSans.ttf", "arial.ttf"):
        try:
            return ImageFont.truetype(name, groesse)
        except OSError:
            continue
    return ImageFont.load_default()


def skin_laden(pfad=None):
    if pfad and os.path.exists(pfad):
        return np.array(Image.open(pfad).convert("RGBA"))
    return skin_malen()


def figur(skin, lage=None, m=None, gelenke=None):
    """Flächen der Spielfigur. ``lage``: Körperteil → 4×4-Drehung am Gelenk (ohne: steht ruhig, Arme leicht ab).
    ``gelenke``: Körperteil → (Lage der Haupthälfte im Modell, Lage der Nebenhälfte darin, netz(Würfel) → Seitenflächen), siehe
    scripts/emotes/gelenk.py; gilt statt ``lage``."""
    m = np.eye(4) if m is None else m
    ruhe = {"right_arm": (0, 0, 4), "left_arm": (0, 0, -4)}
    raus = []
    for name, (w, haut, zweite, ab) in KOERPER.items():
        dreh = lage.get(name) if lage else None
        gebogen = (gelenke or {}).get(name)
        hier = m @ gebogen[0] if gebogen else m @ matrix(GELENK[name]) @ (dreh if dreh is not None else matrix(rot=ruhe.get(name, (0, 0, 0))))
        for (x, y), rand in ((haut, 0.0), (zweite, ab)):
            for seite, (fx, fy, fb, fh) in felder(x, y, w[3], w[4], w[5]).items():
                stueck = skin[fy : fy + fh, fx : fx + fb]
                if rand and not stueck[..., 3].any():
                    continue
                if gebogen and gebogen[2] and seite not in ("top", "bottom"):
                    continue
                gross = (w[0] - rand, w[1] - rand, w[2] - rand, w[3] + 2 * rand, w[4] + 2 * rand, w[5] + 2 * rand)
                # Deckel und Boden hängen starr an ihrer Hälfte: beim Rumpf ist oben die Brust, bei Armen und Beinen unten das Ende
                neben = gebogen and gebogen[2] and (seite == "bottom") == (name == "body")
                raus.append(Flaeche(hier @ gebogen[1] if neben else hier, gross, seite, stueck, None, False, "figur"))
            if gebogen and gebogen[2]:
                kiste = (w[0] - rand, w[1] - rand, w[2] - rand, w[0] + w[3] + rand, w[1] + w[4] + rand, w[2] + w[5] + rand)
                felder_hier = felder(x, y, w[3], w[4], w[5])
                for seite, _, ecken, v in gebogen[2](kiste):
                    fx, fy, fb, fh = felder_hier[seite]
                    stueck = skin[fy : fy + fh, fx : fx + fb]
                    if rand and not stueck[..., 3].any():
                        continue
                    raus.append(Schraeg(hier, ecken, [k * fh / (kiste[4] - kiste[1]) for k in v], seite, stueck, "figur"))
    return raus


# ------------------------------------------------------------------ Bild


class Blick:
    """Kamera: ``dreh`` 0 = von vorn, + = von der rechten Seite des Spielers, 180 = von hinten; ``neigung`` + = von oben."""

    def __init__(self, ziel, dreh, neigung, abstand, sicht=26.0):
        a, b = math.radians(dreh), math.radians(neigung)
        weg = np.array((math.sin(a) * math.cos(b), math.sin(b), -math.cos(a) * math.cos(b)))
        self.ort = np.array(ziel, float) * WELT + weg * abstand
        self.vor = -weg
        rechts = np.cross(self.vor, (0, 1, 0))
        self.rechts = rechts / np.linalg.norm(rechts)
        self.hoch = np.cross(self.rechts, self.vor)
        self.tan = math.tan(math.radians(sicht) / 2)


def zeichne(alle, blick, breite=400, hoehe=400, grund=("#8f97a3", "#6d7480"), nacht=False, fein=2, funken=(), nummern=None):
    """→ RGB-Bild. ``nacht``: dunkel, nur Leuchtendes bleibt hell. ``funken``: (Ort im Spielmodell, Farbe, Größe in Pixeln des Modells).
    ``nummern``: ganzzahliges Feld (Höhe × fein, Breite × fein) – bekommt je Bildpunkt die Nummer der sichtbaren Fläche."""
    b, h = breite * fein, hoehe * fein
    seite = b / h
    px = ((np.arange(b) + 0.5) / b * 2 - 1) * blick.tan * seite
    py = (1 - (np.arange(h) + 0.5) / h * 2) * blick.tan
    oben, unten = (np.array(farbe(f)[:3], float) for f in (("#141726", "#0b0d16") if nacht else grund))
    bild = (oben + (unten - oben) * np.linspace(0, 1, h)[:, None])[:, None, :].repeat(b, 1).astype(np.float32)
    tiefe = np.full((h, b), np.inf, np.float32)
    for nummer, f in enumerate(alle):
        rel = f.ecke - blick.ort
        abstand = rel @ f.n
        if abstand >= 0 and not (f.bild[..., 3] == 0).any() and f.wer == "figur":
            continue
        ecken = f.ecken() - blick.ort
        z = ecken @ blick.vor
        if z.min() < 0.5:
            continue
        sx, sy = (ecken @ blick.rechts) / z / (blick.tan * seite), (ecken @ blick.hoch) / z / blick.tan
        x0, x1 = int((sx.min() + 1) / 2 * b), int((sx.max() + 1) / 2 * b) + 2
        y0, y1 = int((1 - sy.max()) / 2 * h), int((1 - sy.min()) / 2 * h) + 2
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, b), min(y1, h)
        if x0 >= x1 or y0 >= y1:
            continue
        xx, yy = px[x0:x1], py[y0:y1, None]
        strahl = lambda k: (blick.vor @ k) + xx * (blick.rechts @ k) + yy * (blick.hoch @ k)
        nenner = strahl(f.n)
        with np.errstate(divide="ignore", invalid="ignore"):
            t = abstand / nenner
            a, c = t * strahl(f.u) - rel @ f.u, t * strahl(f.v) - rel @ f.v
            drin = (t > 0) & (t < tiefe[y0:y1, x0:x1])
            if f.schnitt is None:
                drin &= (a >= 0) & (a < f.b) & (c >= 0) & (c < f.h)
            else:
                # Ränder oben und unten schräg; ein Hauch Übermaß schließt die Naht zum Nachbarstück
                o0, o1, u0, u1, v0, v1, luft = f.schnitt
                an = np.clip(a / f.b, 0, 1)
                ab, bis = o0 + (o1 - o0) * an, u0 + (u1 - u0) * an
                drin &= (a >= -luft) & (a < f.b + luft) & (c >= ab - luft) & (c < bis + luft)
                c = np.clip(v0 + (v1 - v0) * (c - ab) / np.maximum(bis - ab, 1e-6), min(v0, v1), max(v0, v1) - 1e-4)
                a = np.clip(a, 0, f.b - 1e-6)
        if not drin.any():
            continue
        zeile = np.floor(c[drin] / f.sv + 1e-6).astype(int) % f.bild.shape[0]
        spalte = np.floor(a[drin] / f.su + 1e-6).astype(int) % f.bild.shape[1]
        punkte = f.bild[zeile, spalte]
        voll = punkte[:, 3] > 127
        iy, ix = np.nonzero(drin)
        iy, ix = iy[voll] + y0, ix[voll] + x0
        # von innen gesehen zeigt die Normale weg vom Auge; das Spiel nimmt trotzdem die der Fläche
        hell = min(1.0, 0.4 + 0.6 * sum(max(0.0, float(l @ f.n)) for l in LICHTER))
        if nacht and not f.glow:
            hell *= 0.2
        elif nacht:
            hell = 0.55 + 0.45 * hell
        bild[iy, ix] = punkte[voll, :3] * hell
        tiefe[iy, ix] = t[drin][voll]
        if nummern is not None:
            nummern[iy, ix] = nummer
    for ort, ton, gross in funken:
        rel = np.array(ort, float) * WELT - blick.ort
        z = float(rel @ blick.vor)
        if z < 0.5:
            continue
        mx, my = ((rel @ blick.rechts) / z / (blick.tan * seite) + 1) / 2 * b, (1 - (rel @ blick.hoch) / z / blick.tan) / 2 * h
        r = max(1.0, gross / z / blick.tan * h / 4)
        x0, x1, y0, y1 = (int(max(0, v)) for v in (mx - r, mx + r + 1, my - r, my + r + 1))
        stueck = tiefe[y0:y1, x0:x1]
        frei = stueck > z
        bild[y0:y1, x0:x1][frei] = farbe(ton)[:3]
    klein = bild.reshape(hoehe, fein, breite, fein, 3).mean((1, 3))
    return Image.fromarray(np.clip(klein, 0, 255).astype(np.uint8))
