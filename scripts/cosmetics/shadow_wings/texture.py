"""Anthrazit mit hellerem Grat, violetter Schimmer nur an Vorderkante und Spitze."""

TONES = {
    "0": "#201f29", "1": "#2b2936", "2": "#393645", "3": "#4a4658", "4": "#625d74",
    "t": "#3f3266", "u": "#553c94", "v": "#7450cc", "V": "#a57bff",
}


def tex(rows):
    used = set("".join(rows)) - {"."} or {"0"}
    return {"palette": {k: v for k, v in TONES.items() if k in used}, "rows": rows, "fit": True}


TEXTURES, USE = {"offen": tex(["."])}, {}


def plate(pattern, name, rows):
    """Vorder- und Rückseite gespiegelt, Ränder passend ausgeschnitten, je Flügel spiegelbildlich."""
    m, outer, inner = name + "_m", name + "_v", name + "_h"
    TEXTURES[name], TEXTURES[m] = tex(rows), tex([row[::-1] for row in rows])
    TEXTURES[outer], TEXTURES[inner] = tex([row[-1] for row in rows]), tex([row[0] for row in rows])
    USE[pattern + "_l"] = {"front": name, "back": m, "left": outer, "right": inner, "bottom": "offen"}
    USE[pattern + "_r"] = {"front": m, "back": name, "left": inner, "right": outer, "bottom": "offen"}


# Spalten hinten → Vorderkante: Schatten, Fläche, Grat, Fläche, Schimmerkante; hinten schräg zur Spitze geschnitten
plate("schwinge", "schwinge", ["01121t"] * 5 + ["01121u"] * 5 + ["01121v"] * 2 + [
    ".0121v", ".0121v", "..021v", "..021V", "..021V", "...01V", "...01V", "....0V", "....0V", ".....V",
])
plate("deck", "deck", ["12232t"] * 4 + ["12232u"] * 2 + [".1232u", ".1232v", "..132v", "...12v", "....1v", ".....v"])
plate("kralle", "kralle", ["2343"] * 4 + [".243", ".243", "..24", "..2v", "...v"])
TEXTURES["schiene"] = tex(["4", "3", "3", "2", "1"])
USE["arm_*"] = USE["hand_*"] = {"front": "schiene", "back": "schiene"}
