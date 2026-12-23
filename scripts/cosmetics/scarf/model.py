"""Schal: zwei weiche Lagen um den Hals (vorn und hinten unter z -0.5, der Kopf dreht sich darüber), ein Ende vorn, eins hinten."""
CREME, FRANSE = "#ece1cb", "#d8c9ad"


def build(h):
    c = h.hat("scarf", {"en_us": "Cozy scarf", "de_de": "Kuschelschal"}, anchor="belt")

    # Lagen: je zwei Quader ineinander ergeben abgesetzte Ecken; leicht gegeneinander gekippt
    for name, z, tilt, wide, deep, high in (("lage_oben", -1.35, 2.0, 5.0, 3.6, 0.72), ("lage_unten", -2.75, -2.5, 5.2, 4.1, 0.95)):
        p = h.pivot(c, (0, 0, z), (0, tilt, 0), name=name + "_punkt")
        h.box(c, CREME, (-wide, -deep + 0.6, -high + 0.08), (wide, deep - 0.6, high - 0.08), p, name=name + "_breit")
        h.box(c, CREME, (-wide + 0.7, -deep, -high), (wide - 0.7, deep, high), p, name=name)
    # über die Schultern; der Kragen füllt die Lücke unter dem Kinn, bleibt aber innerhalb der Kopffläche
    for s in (-1, 1):
        a, b = sorted((s * 4.1, s * 5.25))
        h.box(c, CREME, (a, -2.9, -1.4), (b, 2.9, 0.36), name="schulter")
    h.box(c, CREME, (-4.0, -2.75, -1.3), (4.0, 2.75, -0.08), name="kragen")

    # Enden: vorn links lang, hinten rechts kürzer
    for s, x, long in ((-1, 1.9, 6.4), (1, -1.7, 5.2)):
        h.box(c, CREME, (x - 1.55, min(s * 3.0, s * 4.5), -3.9), (x + 1.55, max(s * 3.0, s * 4.5), -1.75), name="schlaufe")
        end = h.pivot(c, (x, s * 4.02, -3.5), (s * 4, 0, 0), name="ende_punkt")
        end["swing"] = [9, 0, 3]
        h.box(c, CREME, (-1.35, -0.34, -long), (1.35, 0.34, 0.0), end, name="ende")
        h.box(c, FRANSE, (-1.3, -0.14, -long - 0.9), (1.3, 0.14, -long + 0.05), end, name="fransen")
