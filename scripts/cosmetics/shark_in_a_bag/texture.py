"""Folie nur als Kanten und Glanz, Wasser mit Wellenkamm, darin der Hai mit platt gedrücktem Zahngrinsen."""
from malen import Bild

PAL = {
    # Folie
    "f": "#c9fff6", "j": "#a9fdf0", "g": "#ffffff", "e": "#8ff0e4",
    # Wasser
    "W": "#e6fffa", "1": "#8ff6ea", "2": "#4eeadb", "3": "#2ee0d0", "4": "#22cfc6", "5": "#1bb3b6", "6": "#15959f",
    # Hai
    "i": "#cda6ff", "h": "#b48cff", "l": "#9466f2", "m": "#7a4be0", "n": "#6238c4", "d": "#4a28a0", "k": "#2a1440",
    "u": "#34196f", "p": "#ffd9e8", "q": "#ffb8d2", "P": "#ffa3cb", "r": "#ef8fb8", "z": "#ffffff", "c": "#ff7fae", "o": "#ff8a3c", "O": "#ffb066", "y": "#d9531e", "x": "#a81f4e",
    # Schnur
    "A": "#ff8a94", "B": "#ff3f5e", "C": "#cf2448", "D": "#8e1536",
}


def tex(rows, **mehr):
    if len({len(z) for z in rows}) > 1:
        raise ValueError([len(z) for z in rows])
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used} or {"f": PAL["f"]}, "rows": rows, **(mehr or {"fit": True})}


# ---- Flosse: nur die Fläche hinter der glatten Vorderkante; hinten ein einziger ruhiger Bogen
FEIN = 16 / 5.4  # Bildpunkte je Einheit
flosse = Bild(16, 17)
HINTEN = ((-0.1, -1.35), (3.1, -1.2), (6.33, -1.8))
VORN = ((-0.2, 2.2), (2.5, 1.6), (4.6, 0.55), (6.1, -1.0))


def kante(linie, hoch):
    (z0, x0), (z1, x1) = next(p for p in zip(linie, linie[1:]) if hoch <= p[1][0])
    return (x0 + (x1 - x0) * (hoch - z0) / (z1 - z0) + 3.2) * FEIN


for y in range(17):
    hoch = 5.94 * (1 - (y + 0.5) / 17)
    von, bis = round(kante(HINTEN, hoch) + 0.5), round(kante(VORN, hoch) - 0.7)
    for x in range(von, max(bis, von + 1)):
        ab, vorn = x - von, bis - 1 - x
        flosse.punkt(x, y, PAL["n" if y > 13 or ab < 1 else "l" if vorn < 3 and y < 12 else "m"])

# ---- schräge Folienbahn: unten ein Saum auf der Wasserkante, darüber nur ein Glanzstreifen
dach = tex([
    "....ffffffff....",
    "................",
    "........gg......",
    "......1.gg......",
    "......1.gg......",
    "......1.gg......",
    "........gg......",
    "........gg......",
    "................",
    "ffffffffffffffff"])
loch = tex([
    "....ffffffff....",
    ".......ff.......",
    "...f..fkkf..f...",
    "....ffkkkkff....",
    ".....fkkkkf.....",
    "..fffkkkkkkfff..",
    "....fkkkkkkf....",
    "...fkkkkkkkkf...",
    "..ff.ffffff.ff..",
    "ffffffffffffffff"])

# ---- Rumpf hinter der Folie: hinten schmal, vorn läuft er in den Kopf hinein; eine einzige große Brustflosse
seite = [
    "2222222222222222",
    "3W33311111111111",
    "33111iiiiiiiiiii",
    "111iiiiiiiidhdhd",
    "iiiihhhnnnhdhdhd",
    "hhhhhnnllnuhhhhh",
    "ppphnlllmnuppppp",
    "pppnlllmnupppppp",
    "11nlmmnu11111111",
    "4uuuuuu444444W44"]

# ---- Gesicht, über das sich die Folie spannt: rundum ein Folienrand, oben links als weißer Glanzbogen, dazu ein Schimmer auf Stirn und Wange
gesicht = Bild(16, 16)
for y, zeile in enumerate([
        "...hhhhhhhh...",
        ".llhhhhhhhhll.",
        ".lllhhhhhhlll.",
        "lllllhhhhlllll",
        "mmlllllllllllm",
        "mmmmllllllmmmm",
        "mmmmmnmmnmmmmm",
        "mkkmmmmmmmmkkm",
        "ckzzkkkkkkzzkc",
        "ckxzzzzzzzzxkc",
        "pckxzxzzxzxkcp",
        "ppkkxxccxxkkpp",
        ".pqqkkkkkkqqp.",
        "..ppqrrrrqpp.."]):
    for x, f in enumerate(zeile):
        if f != ".":
            gesicht.punkt(x + 1, y + 1, PAL[f])
innen = gesicht.kopie()
gesicht.je(lambda x, y, f: f or (PAL["j"] if any(not innen._leer(x + a, y + b) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))) else None))
for x, y, f in (*((x, 0, "g") for x in range(4, 9)), *((0, y, "g") for y in range(4, 8)), (3, 1, "g"), (2, 1, "g"), (1, 2, "g"), (1, 3, "g"), (8, 1, "f"), (7, 2, "f"), (14, 10, "g"), (14, 11, "f"), (13, 12, "f")):
    gesicht.punkt(x, y, PAL[f])

TEXTURES = {
    "leer": tex(["."]),
    "dach": dach,
    "dach_loch": loch,
    "zipfel": tex([".j....j.", ".jj..1j.", "1jj..1jj", "11jj11j1", "12112112", "23223223"]),
    "welle": tex(["1", "3", "5"]),
    "glanz": tex(["f111111", "f222222", "f222g22", "f222g22", "f333g33", "f333g33", "f333g33", "f333333", "f444g44", "f444444"]),
    "blasen": tex(["f111111", "f222222", "f222W22", "f22W1W2", "f333W33", "f333333", "f3W3333", "f333333", "f444WW4", "f444W14"]),
    "seite": tex(seite),
    "seite_m": tex([z[::-1] for z in seite]),
    "gesicht": gesicht.tex(fit=True),
    "auge": tex(["..zzz..", ".zkkkz.", "zkzzkkz", "zkzzkkz", "zkkkkkz", ".pkkkp.", "..ppp.."]),
    "flanke": tex(["hhhhh", "llhll", "mmmmm", "nnnnn"]),
    "schwanz": tex([
        ".uu.............",
        ".uhuu...........",
        ".uhlluu.........",
        "..uhlllu...uuuuu",
        "..uhllmmuuunnnnn",
        "...uhlmmmmnnnnnn",
        "...uhlmmnnuuuuuu",
        "..uhlmnuu..OO...",
        "..uhlnu.y.oOOO..",
        ".uhlnu..yooooWk.",
        ".uhnu...yyoooky.",
        ".uuu....y.oooo..",
        ".........y.yy..."]),
    "flosse": flosse.tex(fit=True),
    "flosse_m": flosse.spiegel().tex(fit=True),
    "schnur": tex(["ABBC", "BBCD", "BCDA", "CDAB"], texel=0.8),
}
S = ("front", "back", "left", "right")
R = {k: "leer" for k in ("top", "bottom")}
COLORS = {"leiste": PAL["h"], "hinten": PAL["d"], "saum": PAL["3"], "kante": PAL["f"], "schulter*": PAL["3"], "bauch*": PAL["3"], "boden*": PAL["3"], "tropfen": PAL["3"], "hals": PAL["3"]}
USE = {
    "bahn_l": {"all": "leer", "left": "dach"},
    "bahn_loch": {"all": "leer", "right": "dach_loch"},
    "bahn_v": {"all": "leer", "front": "dach"},
    "bahn_h": {"all": "leer", "back": "dach"},
    "saum": {k: "welle" for k in (*S, "bottom")},
    "zipfel": {**{k: "zipfel" for k in S}, **R},
    "bauch_quer": {"left": "seite_m", "right": "seite"},
    "bauch_x_a": {"left": "glanz", "right": "glanz"},
    "bauch_x_b": {"front": "blasen", "back": "blasen"},
"schulter*": {k: "welle" for k in (*S, "bottom")}, "boden*": {k: "welle" for k in (*S, "bottom")}, "bauch_tief": {k: "welle" for k in (*S, "bottom")},
    "tropfen": {k: "welle" for k in (*S, "bottom")}, "hals": {k: "welle" for k in (*S, "bottom")},
    "gesicht": {"all": "leer", "front": "gesicht"},
    "kopf": {"left": "flanke", "right": "flanke", "back": "flanke", "top": "flanke"},
    "rumpf": {"left": "flanke", "right": "flanke", "back": "flanke", "top": "flanke"},
    "auge": {"all": "leer", "front": "auge"},
    "schwanz": {"all": "leer", "back": "schwanz"},
    "flosse": {"all": "leer", "front": "flosse", "back": "flosse_m"},
    "gurt": {**{k: "schnur" for k in S}, **R}, "schnur": {k: "schnur" for k in S}, "knoten": {k: "schnur" for k in S}, "schlaufe": {k: "schnur" for k in S},
}
