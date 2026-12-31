"""Dackelfell: ruhiger dunkler Sattel mit gezackter Kante und kurzen Haarstrichen, rotbraune Flanken, helle Abzeichen; Salami mit Fettpunkten."""
from malen import Bild

F = {
    "a": "#35120f", "b": "#4a1b13", "c": "#5a2416", "y": "#692c18", "d": "#7a351b",  # Sattel
    "e": "#8f421f", "f": "#a24e24", "g": "#b8602b", "h": "#cf7a38",  # Fell
    "p": "#e39d5c", "q": "#f3bd80", "r": "#c17a40", "t": "#9a5a30",  # Abzeichen
    "k": "#1f0e10", "n": "#6b2f18", "w": "#fff3e4", "v": "#a8562c", "s": "#5b3a34",  # Augen, Nase
    "1": "#6e1230", "2": "#8f1a34", "3": "#b3243a", "4": "#cf3f4d", "5": "#ffe0d2", "6": "#f0a898",  # Salami
}


def bild(*zeilen):
    b = Bild(len(zeilen[0]), len(zeilen))
    return b.je(lambda x, y, _: F.get(zeilen[y][x]))


def tex(*zeilen, **wie):
    return bild(*zeilen).tex(**(wie or {"fit": True}))


TEXTURES = {
    # Spalten laufen am Hund entlang, erste und letzte Spalte sind gleich: So passen die Stücke am Knick zusammen
    "ruecken": tex("cyycdd", "cccccc", "cccgcc", "yccccc", "dyydee"),
    "haengt": tex("dffedde", "yccyddy", "ccccccg", "cyycccc", "yccdyyd", "dffdeed"),
    "flanke": tex("yyycccyy", "dddyyydc", "fffeeefd", "gggfffhf", "hhhggghp", "ppphhhqh", "qqqpppqp", texel=0.5),
    "kopf_vorn": tex(
        "fgedccccdegf",
        "ggqpdccdpqgg",
        "gqqgfddfgqqg",
        "gkwkgddgkwkg",
        "gkkkgffgkkkg",
        "gkskgffgkskg",
        "gghhhgghhhgg",
        "hgghphhphggh",
        "hqphpppphpqh",
        "hqphpppphpqh",
        "hqphpppphpqh",
    ),
    "schn_oben": tex("gddg", "hfdh", "qhhq"),
    "schn_seite": tex("hhp", "ppq", "qqp", "nnk"),
    "nase": tex("kwsk", "kkkk", "kkkk"),
    "ohr": tex("dyyd", "ycdy", "cdyc", "cedy", "dffd"),
    "bein": tex("e", "g", "p"),
    "pfote": tex("hppph", "qpqpq", "rkrkr"),
    "rinde": tex("443444544", "343543343", "533233325", "223222522"),
    "schnitt": tex("4454", "4444", "5464", "4445", texel=0.38),
    "halsband": tex("4544", "3333", "2222"),
    "marke": tex("..333..", ".34443.", "3454453", "3444543", "3454442", ".34442.", "..222.."),
    "schwanz": tex("hgd", "gfy", "ged"),
    "backe": tex("dyyd", "effe", "fggf", "ghhg", "ghhg"),
}
USE = {
    "nacken": {"top": "ruecken", "back": "flanke", "bottom": "bein"},
    "wulst": {"back": "backe", "left": "bein", "right": "bein"},
    "ring": {"top": "ruecken", "back": "flanke", "bottom": "bein"},
    "haengt": {"top": "haengt", "front": "backe", "back": "backe"},
    "backe": {"bottom": "bein", "front": "backe", "left": "bein", "right": "bein"},
    "pfote": {"front": "pfote", "left": "bein", "right": "bein"},
    "schaedel": {"front": "kopf_vorn", "left": "backe", "right": "backe", "bottom": "bein"},
    "scheitel": {"top": "ruecken"},
    "schnauze": {"bottom": "bein", "front": "schn_seite", "top": "schn_oben", "left": "schn_seite", "right": "schn_seite"},
    "nase": {"front": "nase", "top": "nase"},
    "ohr_l": {"left": "ohr"},
    "ohr_r": {"right": "ohr"},
    "salami": {"front": "rinde", "top": "halsband", "bottom": "halsband", "right": "schnitt"},
    "marke": {"front": "marke"},
    "halsband": {f: "halsband" for f in ("front", "top")},
    "schwanz": {f: "schwanz" for f in ("front", "back", "right")},
    "spitze": {f: "bein" for f in ("front", "back", "left", "right")},
    "vorrat": {"top": "halsband", "back": "schnitt"},
}
