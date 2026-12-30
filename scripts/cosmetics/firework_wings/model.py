"""Feuerwerksflügel: je Seite ein aufgehender Feuerwerksfächer, außen platzen zwei kleinere Sterne – Rot, Käse-Orange, Creme, Basilikum."""
ROOT = (1.6, 3.2, -4.4)
#         Winkel (0 = hoch, 90 = außen), Länge
STRAHLEN = ((14, 13.5), (33, 16.5), (52, 18), (71, 17), (90, 14.5), (109, 12), (128, 9.5))
STERNE = ((15.0, 15.8, 4.2, "gruen"), (20.4, 3.6, 3.4, "creme"), (6.8, 18.2, 2.8, "creme"), (13.4, -6.6, 2.8, "gruen"))


def build(h):
    c = h.hat("firework_wings", {"en_us": "Firework wings", "de_de": "Feuerwerksflügel"}, anchor="wings", glow=True, reward="silvester_firework_wings")
    for s, tag in ((1, "l"), (-1, "r")):
        w = h.pivot(c, (ROOT[0] * s, ROOT[1], ROOT[2]), (0, 0, 20 * s), name=f"fluegel_{tag}")
        w["swing"] = [0, 6 * s, 9 * s]
        h.box(c, "#fff3d0", (-0.9, -0.5, -0.9), (0.9, 0.5, 0.9), w, name="kern")
        for i, (winkel, lang) in enumerate(STRAHLEN):
            y = (i % 2) * 0.5 - 0.25
            p = h.pivot(c, (0, y, 0), (0, winkel * s, 0), w, name="strahl")
            h.box(c, "#ff7a3c", (-1.15, -0.32, 1.0), (1.15, 0.32, lang), p, name="strahl_" + ("a" if i % 2 else "b"))
        for x, z, r, art in STERNE:
            for dreh in (0, 45):
                p = h.pivot(c, (x * s, 0.7 if dreh else 0.5, z), (0, dreh, 0), w, name="stern")
                h.box(c, "#8ed070" if art == "gruen" else "#ffe2b0", (-r, -0.2, -r), (r, 0.2, r), p, name=f"stern_{art}")
