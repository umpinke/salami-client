"""Eimer-Axolotl: ein Baby-Axolotl lugt über den Rand eines kleinen Holzeimers, Pfötchen vorn drüber, Schwanz hinten heraus."""
import math

HAUT, BAUCH, KIEME = "#84bfff", "#ffe9e0", "#1c65f1"
HOLZ, REIF, GRIFF = "#6b3436", "#4a1f4f", "#bb7a50"
WASSER, BLASE, SALAMI, AUGE = "#4fcfae", "#6fe3c4", "#b8323a", "#1d0f1c"

OBEN, UNTEN, HOCH = 3.0, 2.3, 3.35     # Radius am Rand, am Boden, Höhe
T = math.tan(math.radians(22.5))
MITTE = (1.35, 0.15)                   # neben dem Kopf des Spielers


def build(h):
    c = h.hat("bucket_axolotl", {"en_us": "Bucket Axolotl", "de_de": "Eimer-Axolotl"}, anchor="shoulder", scale=0.88, bob=0.5, sway=7, buddy=True, reward="axolotl_bucket_axolotl")
    ax, ay, az = h.SHOULDER_ANCHOR
    ax, ay = ax + MITTE[0], ay + MITTE[1]

    def at(p):
        return p[0] + ax, p[1] + ay, p[2] + az

    def box(name, farbe, a, b, p=None):
        h.box(c, farbe, at(a) if p is None else a, at(b) if p is None else b, p, name=name)

    # ---- Eimer: acht Wände, oben weiter als unten
    neigung = math.degrees(math.atan2(OBEN - UNTEN, HOCH))
    lang = math.hypot(OBEN - UNTEN, HOCH)
    for i in range(8):
        w = math.radians(45 * i)
        p = h.pivot(c, at((math.sin(w) * UNTEN, -math.cos(w) * UNTEN, 0)), (neigung, 0, 45 * i), name="wand")
        box("daube", HOLZ, (-OBEN * T, 0, 0), (OBEN * T, 0.34, lang), p)
    schraeg = h.pivot(c, at((0, 0, 0)), (0, 0, 45), name="reifen")
    for z, r in ((0.5, UNTEN + 0.28), (2.25, UNTEN + 0.63)):
        q = r * T
        for p, d in ((None, 0), (schraeg, 0.012)):
            box("reif", REIF, (-q, -r, z + d), (q, r, z + 0.5 + d), p)
            box("reif", REIF, (-r, -q, z + d), (r, q, z + 0.5 + d), p)
    box("boden", HOLZ, (-2.2, -0.95, -0.02), (2.2, 0.95, 0.2))
    box("boden", HOLZ, (-0.95, -2.2, -0.05), (0.95, 2.2, 0.2))
    box("boden", HOLZ, (-1.6, -1.6, -0.08), (1.6, 1.6, 0.2))
    w = 2.66
    box("wasser", WASSER, (-w, -w, 2.78), (w, w, 2.9))

    # ---- Henkel, nach hinten heruntergeklappt
    b = h.pivot(c, at((0, 0.1, 2.95)), (-104, 0, 0), name="henkel")
    for s in (1, -1):
        x = sorted((s * 3.0, s * 3.32))
        box("buegel", REIF, (x[0], -0.16, -0.3), (x[1], 0.16, 2.5), b)
        x = sorted((s * 2.4, s * 3.15))
        box("buegel", REIF, (x[0], -0.14, 2.4), (x[1], 0.14, 3.3), b)
        x = sorted((s * 1.2, s * 2.55))
        box("buegel", REIF, (x[0], -0.16, 3.2), (x[1], 0.16, 3.75), b)
    box("griff", GRIFF, (-1.25, -0.34, 3.1), (1.25, 0.34, 3.85), b)

    # ---- Kopf: breit und flach, das Kinn über dem Rand
    k = h.pivot(c, at((0, -1.1, 3.55)), (-4, 5, 5), name="kopf")
    box("kopf", HAUT, (-2.35, -1.75, 0.5), (2.35, 1.4, 2.6), k)
    box("kiefer", HAUT, (-2.6, -2.05, 0.0), (2.6, 1.2, 1.35), k)
    box("scheitel", HAUT, (-1.8, -1.4, 2.6), (1.8, 1.1, 2.95), k)
    for s in (1, -1):
        x = sorted((s * 1.3, s * 1.9))
        box("auge", AUGE, (x[0], -1.9, 1.4), (x[1], -1.6, 2.05), k)
        # drei Kiemenäste
        for z, y, winkel, zurueck, l in ((2.3, 0.35, 28, 8, 3.0), (1.6, 0.6, 62, 14, 3.3), (0.85, 0.5, 97, 10, 2.7)):
            p = h.pivot(c, (s * 2.15, y, z), (0, s * winkel, s * zurueck), k, name="kieme")
            box("feder", KIEME, (-0.95, -0.09, 0), (0.95, 0.09, l), p)
    box("scheitel", HAUT, (-1.5, -0.9, -1.1), (1.5, 1.05, 0.2), k)   # Nacken, geht ins Wasser

    # ---- Pfötchen auf dem Rand
    for s in (1, -1):
        x = sorted((s * 1.0, s * 2.1))
        box("pfote", HAUT, (x[0], -3.35, 2.75), (x[1], -2.2, 3.62))

    # ---- Schwanz mit Flossensaum, hinten über den Rand
    p = h.pivot(c, at((-0.85, 1.35, 2.6)), (-30, 0, 38), name="schwanz")
    box("schwanz", HAUT, (-0.45, -0.5, -0.3), (0.45, 0.5, 2.7), p)
    box("saum", KIEME, (-0.1, -1.35, 0.2), (0.1, 1.35, 4.2), p)

    # ---- Salamischeibe steckt halb im Wasser, Blasen
    box("salami", SALAMI, (0.2, 1.75, 2.45), (2.1, 1.97, 4.35))
    for x, y, z, r in ((3.3, -1.9, 4.3, 0.3), (1.5, 1.3, 4.9, 0.34), (0.5, -0.6, 7.3, 0.42)):
        box("blase", BLASE, (x - r, y - r, z), (x + r, y + r, z + 2 * r))
