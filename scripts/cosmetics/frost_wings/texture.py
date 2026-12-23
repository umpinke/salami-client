"""Geschliffenes Eis: links der dunkle, rechts der helle Schliff, dazwischen ein weißer Grat; vom tiefen Blau am Rücken
zu fast weißen Spitzen."""

DUNKEL = ["#3f86d2", "#5599de", "#6fafe8", "#8cc4f0", "#a9d7f7"]  # Ansatz → Spitze
HELL = ["#6fb0ea", "#8cc6f3", "#a9d9f9", "#c5e8fd", "#dcf3ff"]
GRAT = ["#a8d6f7", "#c2e5fb", "#daf1fe", "#eefaff", "#ffffff"]
PAL = dict(zip("abcde", DUNKEL)) | dict(zip("ABCDE", HELL)) | dict(zip("12345", GRAT)) | {"w": "#ffffff"}


def tex(rows):
    used = set("".join(rows)) - {"."} or {"w"}
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, "fit": True}


TEXTURES, USE = {"offen": tex(["."])}, {}


def seiten(name, vorn, vorn_r):
    """Vorder- und Rückseite gespiegelt, je Flügel spiegelbildlich."""
    TEXTURES[name], TEXTURES[name + "_m"] = tex(vorn), tex([r[::-1] for r in vorn])
    if vorn_r != [r[::-1] for r in vorn]:
        TEXTURES[name + "_r"], TEXTURES[name + "_rm"] = tex(vorn_r), tex([r[::-1] for r in vorn_r])
        return (name, name + "_m"), (name + "_r", name + "_rm")
    return (name, name + "_m"), (name + "_m", name)


def kristall(name, von, bis, laengen):
    """Balken: Kante, Schliff, Grat, Schliff, Kante; die Stufe steigt von ``von`` bis ``bis``."""
    rows, kante = [], []
    for stufe, n in zip(range(von, bis + 1), laengen):
        d, l, g = "abcde"[stufe], "ABCDE"[stufe], "12345"[stufe]
        rows += [d * 3 + g + l * 3] * n
        kante += [g] * n
    TEXTURES[name + "_kante"] = tex(kante)
    links, rechts = seiten(name, rows, [r[::-1] for r in rows])
    for tag, (front, back) in (("l", links), ("r", rechts)):
        USE[f"{name}_{tag}"] = {"front": front, "back": back, "left": name + "_kante", "right": name + "_kante", "top": "offen", "bottom": "offen"}

    # Spitze übereck: Grat läuft über die Diagonale, die äußere Ecke ist weiß
    N, d, l = 5, "abcde"[bis], "ABCDE"[bis]
    bild = ["".join("w" if r + s >= 2 * N - 4 or r == s else l if s > r else d for s in range(N)) for r in range(N)]
    links, rechts = seiten(name + "sp", bild, ["".join(z) for z in zip(*bild)])
    TEXTURES.setdefault("weiss", tex(["w"]))
    for tag, (front, back) in (("l", links), ("r", rechts)):
        USE[f"{name}spitze_{tag}"] = {"all": "weiss", "front": front, "back": back}


kristall("gross", 0, 4, (2, 2, 2, 2, 2))
kristall("klein", 0, 3, (2, 2, 2, 2))
USE["herz_l"], USE["herz_r"] = USE["grossspitze_l"], USE["grossspitze_r"]
