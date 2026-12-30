"""Partybrille 2027: die Ziffern sind die Fassung, leuchtend in Salamirot auf Creme, dazu zwei Funken an den Ecken."""
ZIFFERN = {
    "2": ((0, 4, 3, 5), (2, 2, 3, 4), (0, 2, 2, 3), (0, 0, 1, 2), (1, 0, 3, 1)),
    "0": ((0, 0, 1, 5), (2, 0, 3, 5), (1, 4, 2, 5), (1, 0, 2, 1)),
    "7": ((0, 4, 3, 5), (2, 0, 3, 4)),
}
B, H = 0.86, 1.0
FARBE, RAND, BUEGEL = "#d23238", "#fff0d8", "#a02830"


def build(h):
    c = h.hat("glasses_2027", {"en_us": "2027 party glasses", "de_de": "Partybrille 2027"}, anchor="head", slot="face", glow=True, reward="silvester_glasses")
    links = -(4 * 3 * B + 3 * 0.5) / 2
    for i, ziffer in enumerate("2027"):
        # Ziffern leicht versetzt, wie aus Pappe geschnitten
        x, z = links + i * (3 * B + 0.5), 1.5 + (0.22 if i % 2 else 0)
        for x0, z0, x1, z1 in ZIFFERN[ziffer]:
            zeile = "oben" if z0 >= 4 else "unten" if z1 <= 1 else "mitte"
            h.box(c, FARBE, (x + x0 * B, -5.25, z + z0 * H), (x + x1 * B, -4.75, z + z1 * H), name=f"ziffer_{zeile}")
            h.box(c, RAND, (x + x0 * B - 0.24, -4.86, z + z0 * H - 0.24), (x + x1 * B + 0.24, -4.5, z + z1 * H + 0.24), name="rand")
    h.box(c, RAND, (links + 0.4, -4.84, 4.05), (-links - 0.4, -4.56, 4.45), name="rand")
    for s in (-1, 1):
        a, b = sorted((s * 4.3, s * 4.75))
        h.box(c, BUEGEL, (a, -4.7, 3.9), (b, 1.6, 4.5), name="buegel")
        f = h.pivot(c, (s * 6.1, -5.1, 7.3 if s > 0 else 1.2), (0, 20 * s, 0), name="funke")
        h.box(c, "#ffe2a0", (-1.1, -0.03, -1.1), (1.1, 0.03, 1.1), f, name="funke")
