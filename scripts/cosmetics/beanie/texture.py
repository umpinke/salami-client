"""Grobstrick in Anthrazit: Rippen mit Licht auf der Mitte, Rillen dunkel, oben laufen die Rippen zur Mitte."""
WOLLE = {"h": "#565b66", "l": "#4a4f59", "m": "#40444d", "d": "#33363e", "k": "#25282e"}
BUND = {"h": "#666c78", "l": "#595e69", "m": "#4d525c", "d": "#3e424a", "k": "#2a2d33"}


def bild(farben, rows):
    return {"palette": {k: v for k, v in farben.items() if any(k in r for r in rows)}, "rows": rows, "fit": True}


def rippe(k):
    """Ton der Zelle k (0 = Mitte der Kopfseite), vier Zellen je Rippe."""
    return "lmkm"[abs(k) % 4]


def wand(n, zeilen):
    return ["".join(rippe(i - n // 2) for i in range(n))] * zeilen


def deckel(breit, tief, leer):
    """Deckfläche: Rippen laufen von jeder Kante zur Mitte; leer(x, y) sagt, was unter der nächsten Stufe liegt."""
    rows = []
    for r in range(tief):
        zeile = ""
        for s in range(breit):
            x, y = s - breit // 2, r - tief // 2
            zeile += "." if leer(abs(x), abs(y)) else rippe(x if abs(y) >= abs(x) else y).replace("k", "d")
        rows.append(zeile)
    return rows


TEXTURES = {
    "bundrippe": bild(BUND, ["hhh", "lhl", "lhl", "lhl", "lhl", "lhl", "mlm"]),
    "bund_rille": bild(BUND, ["k"]),
    "rippe": bild(WOLLE, ["dmd"] + ["mlm"] * 5),
    "rille": bild(WOLLE, ["k"]),
    "schulter": bild(WOLLE, deckel(29, 29, lambda x, y: max(x, y) < 12)),
    "wand_25": bild(WOLLE, wand(25, 1)),
    "wand_21": bild(WOLLE, wand(21, 1)),
    "wand_19": bild(WOLLE, wand(19, 1)),
    "wand_15": bild(WOLLE, wand(15, 1)),
    "kuppe_a": bild(WOLLE, deckel(25, 21, lambda x, y: x < 10)),
    "kuppe_b": bild(WOLLE, deckel(21, 25, lambda x, y: max(x, y) < 7)),
    "spitze_a": bild(WOLLE, deckel(19, 15, lambda x, y: x < 7)),
    "spitze_b": bild(WOLLE, deckel(15, 19, lambda x, y: False)),
    "etikett": bild({"o": "#dd8f3a", "s": "#f0c583", "d": "#b86f25"}, ["o", "s", "o", "o", "o", "o", "o", "d"]),
}


def seiten(x, y, oben):
    return {"front": x, "back": x, "left": y, "right": y, "top": oben}


USE = {
    "bund": "bund_rille",
    "bundrippe_y": {"front": "bundrippe", "back": "bundrippe"},
    "bundrippe_x": {"left": "bundrippe", "right": "bundrippe"},
    "wolle": {"front": "rille", "back": "rille", "left": "rille", "right": "rille", "top": "schulter"},
    "rippe_y": {"front": "rippe", "back": "rippe"},
    "rippe_x": {"left": "rippe", "right": "rippe"},
    "kuppe_a": seiten("wand_25", "wand_21", "kuppe_a"),
    "kuppe_b": seiten("wand_21", "wand_25", "kuppe_b"),
    "spitze_a": seiten("wand_19", "wand_15", "spitze_a"),
    "spitze_b": seiten("wand_15", "wand_19", "spitze_b"),
    "etikett": {"front": "etikett"},
}
COLORS = {"bund": "#3e424a", "wolle": "#363a42"}
