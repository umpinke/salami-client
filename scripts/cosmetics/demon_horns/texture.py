"""Gestein mit Lavarissen: unten fast schwarz, nach oben immer mehr Glut."""
PAL = {"a": "#120a0d", "b": "#1f1014", "c": "#2e171b", "d": "#452024", "o": "#c8321e", "p": "#ff5a26", "q": "#ff9a3c", "w": "#ffe08a"}


def tex(rows):
    used = set("".join(rows))
    return {"palette": {k: v for k, v in PAL.items() if k in used}, "rows": rows, "fit": True}


# Zeile 0 ist oben. Je Glied ein klarer Riss auf dunklem Stein, erst die oberen zwei Glieder glühen ganz.
HORN = (
    ["bbabcb", "abpabb", "baqpab", "abbqab", "bcaobb", "abbbab"],
    ["babqab", "bbpqba", "abqbbc", "bapbab", "bbopba", "cabqbb"],
    ["aoqpo", "bpqob", "aqpba", "boqpa", "abpqb", "bapob", "aboqb"],
    ["pqwq", "oqwp", "opqp", "bpqo", "aoqp", "boqo", "abpb"],
    ["wwq", "qwq", "qqp", "pqp", "pqo", "opo"],
)
TEXTURES = {f"horn{i}": tex(rows) for i, rows in enumerate(HORN)} | {
    "sockel": tex(["cbbcb", "babab", "aobba", "bpoab", "abpqa", "babpo", "aabab"]),
    "ring": tex(["pqwqp"]),
    "spitze": tex(["w", "w", "q", "p"]),
}
SEITEN = ("front", "back", "left", "right")
USE = {f"horn{i}_*": {f: f"horn{i}" for f in SEITEN} for i in range(5)} | {
    "sockel": {f: "sockel" for f in SEITEN}, "ring": {f: "ring" for f in SEITEN}, "spitze": {f: "spitze" for f in SEITEN}}
