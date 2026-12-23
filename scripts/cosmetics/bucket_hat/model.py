"""Fischerhut: gerade Krone, rundum schräge Krempe. Vier breite Bretter und vier Eckbretter (45°), deren Oberseite in
texture.py als Dreieck ausgeschnitten ist – so schließt die Krempe ohne Lücke und ohne Kanten.
"""
import math

STOFF, FUTTER = "#93a683", "#e6dfca"
INNEN, AUSSEN, HALB = 4.72, 7.45, 4.72  # Krempe: Abstand innen/außen, halbe Breite der geraden Seiten
OBEN, FALL, DICKE = 7.15, 1.6, 0.3


def build(h):
    c = h.hat("bucket_hat", {"en_us": "Bucket hat", "de_de": "Fischerhut"}, anchor="head")

    def box(name, rx, ry, low, high):
        h.box(c, STOFF, (-rx, -ry, low), (rx, ry, high), name=name)

    box("krone_x", 5.02, 4.66, 6.4, 9.50)
    box("krone_y", 4.66, 5.02, 6.4, 9.55)
    box("kante_x", 4.62, 4.10, 9.4, 10.15)
    box("kante_y", 4.10, 4.62, 9.4, 10.20)
    # Webetikett in der Naht über der Krempe
    h.box(c, "#e6dfca", (2.2, -5.17, 7.5), (3.5, -4.9, 8.3), name="etikett")

    lauf = AUSSEN - INNEN
    ecke_innen, ecke_aussen = (INNEN + HALB) / math.sqrt(2), (AUSSEN + HALB) / math.sqrt(2)
    ecke_halb = (AUSSEN - HALB) / math.sqrt(2)
    for i in range(8):
        gerade = i % 2 == 0
        r, run, w = (INNEN, lauf, HALB) if gerade else (ecke_innen, ecke_aussen - ecke_innen, ecke_halb)
        a = math.radians(45 * i)
        p = h.pivot(c, (math.sin(a) * r, -math.cos(a) * r, OBEN), (math.degrees(math.atan2(FALL, run)), 0, 45 * i), name="krempe")
        lang = math.hypot(run, FALL)
        h.box(c, STOFF, (-w, -lang, -DICKE), (w, 0, 0), p, name="krempe" if gerade else "ecke")
