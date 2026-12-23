"""Horn mit weichem Verlauf zu hellen Spitzen, schlichter grüner Reif, Lämpchen mit Glanzpunkt."""


def bild(farben, rows, **mehr):
    return {"palette": {k: v for k, v in farben.items() if any(k in r for r in rows)}, "rows": rows, **(mehr or {"fit": True})}


HORN = {"a": "#75523a", "b": "#86603f", "c": "#977049", "d": "#a98459", "e": "#bf9d72", "f": "#d6bb93", "g": "#e9d6b4"}


def lampe(hell, mittel, dunkel):
    return bild({"w": "#fffdf4", "h": hell, "m": mittel, "d": dunkel}, ["hhh", "wmh", "mmm", "mmd"])


TEXTURES = {
    "horn": bild(HORN, ["cb"]),
    "spitze": bild(HORN, ["gf", "fe", "ed", "dc", "cb"]),
    "rose": bild(HORN, ["d", "b"]),
    "rot": lampe("#ff7d78", "#ec3f47", "#c02a36"),
    "gold": lampe("#ffe594", "#ffc640", "#e39c22"),
    "gruen": lampe("#93e6ae", "#46bd74", "#2b9457"),
    "weiss": lampe("#fffaea", "#ffeec6", "#f0d194"),
}
STAB = {"front": "horn", "back": "horn", "left": "horn", "right": "horn"}
USE = {
    "horn": STAB,
    "spitze": {k: "spitze" for k in STAB},
    "rose": {k: "rose" for k in STAB},
    "lampe_rot": "rot", "lampe_gold": "gold", "lampe_gruen": "gruen", "lampe_weiss": "weiss",
}
COLORS = {"spitze": "#c4a57c"}
