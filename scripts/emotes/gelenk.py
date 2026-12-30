#!/usr/bin/env python3
"""Ellbogen, Knie und Taille für die Vorschau – dieselbe Rechnung wie gelenk.mjs (dort steht, was was ist).

    python3 scripts/emotes/gelenk.py     prüft gegen gelenk-pruefwerte.json
"""

import json
import math
import os

import numpy as np

GRENZE = 130
TAILLE = np.array((0.0, 8.0, 0.0))
SCHEIBEN = 4
#: Würfel am Gelenk (x0, y0, z0, x1, y1, z1), Ansatz am Körper, Knickhöhe, natürliche Biegerichtung (z), nach innen (x)
TEILE = {
    "right_arm": ((-3, -2, -2, 1, 10, 2), (-5, 2, 0), 4, -1, 1),
    "left_arm": ((-1, -2, -2, 3, 10, 2), (5, 2, 0), 4, -1, -1),
    "right_leg": ((-2, 0, -2, 2, 12, 2), (-1.9, 12, 0), 6, 1, 1),
    "left_leg": ((-2, 0, -2, 2, 12, 2), (1.9, 12, 0), 6, 1, -1),
}
LEIB = (-4, 0, -2, 4, 12, 2)
SEITEN = (("front", (0, 2), (3, 2)), ("right", (0, 5), (0, 2)), ("back", (3, 5), (0, 5)), ("left", (3, 2), (3, 5)))
HOCH = np.array((0.0, 1.0, 0.0))


def winkel(rot):
    (sa, ca), (sb, cb), (sc, cc) = ((math.sin(math.radians(w)), math.cos(math.radians(w))) for w in rot)
    return np.array(((cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa), (sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa), (-sb, cb * sa, cb * ca)))


def achse(a, grad):
    (x, y, z), s, c = a, math.sin(math.radians(grad)), math.cos(math.radians(grad))
    k = 1 - c
    return np.array(((c + x * x * k, x * y * k - z * s, x * z * k + y * s), (y * x * k + z * s, c + y * y * k, y * z * k - x * s), (z * x * k - y * s, z * y * k + x * s, c + z * z * k)))


def lage(r, p=(0, 0, 0)):
    m = np.eye(4)
    m[:3, :3], m[:3, 3] = r, p
    return m


def um_punkt(r, e):
    return lage(r, e - r @ e)


def biegung(teil, bend=0):
    grad, richtung = bend if isinstance(bend, (list, tuple)) else (bend, 0)
    *_, b, innen = TEILE[teil]
    bx, bz = math.sin(math.radians(richtung)) * innen, math.cos(math.radians(richtung)) * b
    return [grad * bz, -grad * bx]


def biege_drehung(vektor):
    grad = math.hypot(*vektor)
    return np.eye(3) if grad < 1e-4 else achse((vektor[0] / grad, 0, vektor[1] / grad), min(GRENZE, grad))


def knickpunkt(teil):
    w, _, knick, *_ = TEILE[teil]
    return np.array(((w[0] + w[3]) / 2, knick, (w[2] + w[5]) / 2), float)


def glied(teil, rot, bieg=(0, 0)):
    """→ (Lage der Haupthälfte, Lage der Nebenhälfte darin), 4×4"""
    e, q = knickpunkt(teil), biege_drehung(bieg)
    return lage(winkel(rot), TEILE[teil][1]) @ um_punkt(q, e), um_punkt(q.T, e)


def taille(rot=(0, 0, 0)):
    r = winkel(rot)
    return um_punkt(r, TAILLE), um_punkt(r.T, TAILLE)


def halbierende(q):
    n = HOCH + q @ HOCH
    return n / np.linalg.norm(n)


def kante(e, n, x, z):
    return -(n[0] * (x - e[0]) + n[2] * (z - e[2])) / n[1]


def punkt(m, v):
    return m[:3, :3] @ np.array(v, float) + m[:3, 3]


def glied_netz(w, e, q):
    """Seitenflächen: (Seite, Hälfte, vier Ecken, v von/bis) – siehe gliedNetz"""
    n, neben, raus = halbierende(q.T), um_punkt(q.T, e), []
    for seite, l, r in SEITEN:
        a, b = (w[l[0]], w[l[1]]), (w[r[0]], w[r[1]])
        ka, kb = ((k[0], e[1] + kante(e, n, *k), k[1]) for k in (a, b))
        raus.append((seite, "main", np.array((ka, kb, (b[0], w[4], b[1]), (a[0], w[4], a[1])), float), (e[1] - w[1], w[4] - w[1])))
        raus.append((seite, "other", np.array((ka, kb, punkt(neben, (b[0], w[1], b[1])), punkt(neben, (a[0], w[1], a[1])))), (e[1] - w[1], 0)))
    return raus


def zerlege(r):
    hoch = math.degrees(2 * math.atan2(r[0, 2] - r[2, 0], 1 + np.trace(r)))
    return r @ achse(HOCH, -hoch), hoch


def rumpf_netz(w, rot):
    e, r = TAILLE, winkel(rot)
    kipp, hoch = zerlege(r)
    n, neben, raus = halbierende(kipp.T), um_punkt(r.T, e), []

    def ring(k, x, z):
        return punkt(um_punkt(achse(HOCH, -hoch * k / SCHEIBEN), e), (x, w[1] + (e[1] + kante(e, n, x, z) - w[1]) * k / SCHEIBEN, z))

    lang = e[1] - w[1]
    for seite, l, r_ in SEITEN:
        a, b = (w[l[0]], w[l[1]]), (w[r_[0]], w[r_[1]])
        for k in range(SCHEIBEN):
            raus.append((seite, "main", np.array((ring(k, *a), ring(k, *b), ring(k + 1, *b), ring(k + 1, *a))), (lang * k / SCHEIBEN, lang * (k + 1) / SCHEIBEN)))
        raus.append((seite, "other", np.array((ring(SCHEIBEN, *a), ring(SCHEIBEN, *b), punkt(neben, (b[0], w[4], b[1])), punkt(neben, (a[0], w[4], a[1])))), (lang, w[4] - w[1])))
    return raus


def pruefen():
    werte = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gelenk-pruefwerte.json"), encoding="utf-8"))

    def flach(m):
        return np.concatenate((m[:3, :3].reshape(9), m[:3, 3]))

    def netz(da, soll):
        assert len(da) == len(soll)
        for (seite, haelfte, ecken, v), s in zip(da, soll):
            assert (seite, haelfte) == (s["side"], s["half"])
            assert np.allclose(ecken, s["corners"], atol=1e-4) and np.allclose(v, s["v"], atol=1e-4)

    for f in werte["limbs"]:
        b = biegung(f["part"], f["bend"])
        haupt, neben = glied(f["part"], f["rot"], b)
        assert np.allclose(b, f["vector"], atol=1e-4) and np.allclose(flach(haupt), f["pose"], atol=1e-4) and np.allclose(flach(neben), f["other"], atol=1e-4), f
        netz(glied_netz(TEILE[f["part"]][0], knickpunkt(f["part"]), biege_drehung(b)), f["mesh"])
    for f in werte["waist"]:
        haupt, neben = taille(f["rot"])
        assert np.allclose(flach(haupt), f["pose"], atol=1e-4) and np.allclose(flach(neben), f["other"], atol=1e-4), f
        netz(rumpf_netz(LEIB, f["rot"]), f["mesh"])
    print(f"gelenk.py: {len(werte['limbs'])} Glieder und {len(werte['waist'])} Taillen stimmen")


if __name__ == "__main__":
    pruefen()
