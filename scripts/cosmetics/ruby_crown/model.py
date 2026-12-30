"""Rubinkrone: schwebender, offener Reif aus dunklem Metall, darauf spitze Kristalle in Rubinrot bis Pink."""
import math

from mathutils import Matrix

REIF, RUBIN, SPLITTER = "#2b1220", "#e02a58", "#ff5f8a"
R = 5.15
#          Richtung (0 = vorn, + = links), Höhe, halbe Breite, Neigung nach außen
KRISTALLE = ((0, 5.6, 1.0, 4), (38, 3.9, 0.78, 9), (-38, 3.9, 0.78, 9), (76, 4.6, 0.85, 12), (-76, 4.6, 0.85, 12),
             (118, 3.3, 0.7, 12), (-118, 3.3, 0.7, 12), (180, 4.2, 0.82, 8))


def build(h):
    c = h.hat("ruby_crown", {"en_us": "Ruby Crown", "de_de": "Rubinkrone"}, anchor="head", slot="top", glow=True, bob=0.35, reward="shop_ruby_crown")
    z0, z1 = 8.5, 9.6
    schraeg = h.pivot(c, (0, 0, 0), (0, 0, 45), name="reif_schraeg")
    halb = R * math.tan(math.radians(22.5))
    for eltern, d in ((None, 0.0), (schraeg, 0.05)):
        for s in (-1, 1):
            a, b = sorted((s * (R - 0.35), s * (R + 0.3)))
            h.box(c, REIF, (-halb, a, z0 + d), (halb, b, z1 - d), eltern, name="reif")
            h.box(c, REIF, (a, -halb, z0 + d), (b, halb, z1 - d), eltern, name="reif")
    for i, (winkel, hoch, w, kipp) in enumerate(KRISTALLE):
        a = math.radians(winkel)
        # kippen und über Eck stellen in einer einzigen Drehung (spart je Kristall ein Teil)
        dreh = Matrix.Rotation(a, 3, "Z") @ Matrix.Rotation(math.radians(kipp), 3, "X") @ Matrix.Rotation(math.radians(45), 3, "Z")
        q = h.pivot(c, (R * math.sin(a), -R * math.cos(a), z1 - 0.7), [math.degrees(v) for v in dreh.to_euler("XYZ")], name="kristall")
        h.box(c, RUBIN, (-w, -w, 0), (w, w, hoch * 0.66), q, name="kristall")
        h.box(c, RUBIN, (-w * 0.66, -w * 0.66, hoch * 0.62), (w * 0.66, w * 0.66, hoch * 0.86), q, name="kristall_oben")
        h.box(c, RUBIN, (-w * 0.32, -w * 0.32, hoch * 0.84), (w * 0.32, w * 0.32, hoch * 1.06), q, name="kristall_spitze")
    for winkel, r, z, k in ((19, 6.7, 12.4, 0.26), (-57, 6.9, 13.8, 0.3), (97, 7.0, 12.0, 0.24), (-150, 6.6, 13.2, 0.28), (150, 6.8, 11.8, 0.22)):
        x, y = r * math.sin(math.radians(winkel)), -r * math.cos(math.radians(winkel))
        h.box(c, SPLITTER, (x - k, y - k, z - k), (x + k, y + k, z + k), name="splitter")
