#!/usr/bin/env python3
"""
Baut ein Cosmetic aus seinem Ordner und zeigt es – ohne Blender, in ein bis zwei Sekunden:

    python3 scripts/cosmetics/schnell.py <id> [--ohne-textur] [--mit id,id] [--gross] [--skin datei.png]

Liest model.py und texture.py genau wie werkstatt.py und schreibt in den Ordner des Cosmetics entry.json und bild.png:
oben nah (schräg vorn, vorn, Seite, hinten), unten die ganze Figur (vorn, hinten), dieselbe nachts und aus 15 Blöcken
Entfernung (so klein sieht man sie im Spiel, vergrößert). ``--gross`` schreibt dazu nah.png mit zwei großen Ansichten,
``--mit`` zieht der Figur weitere Cosmetics an, ``--ohne-textur`` zeigt nur die Form.

Meldet außerdem Flächen, die im Spiel flimmern (zwei verschiedene Farben genau aufeinander).

model.py bekommt hier einen Ersatz für blender_hats mit hat, box, pivot und SHOULDER_ANCHOR; mathutils gibt es nicht.
Das Ergebnis ist dasselbe wie in Blender (geprüft an allen vorhandenen Modellen: ``--vergleich``).
"""

import fnmatch
import glob
import importlib.util
import json
import math
import os
import re
import sys

import numpy as np
from PIL import Image, ImageDraw

HIER = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HIER)
import baker  # noqa: E402
import zeichner as z  # noqa: E402

ID = re.compile(r"[a-z0-9_]{1,24}")
NACH_SPIEL = np.array(((1, 0, 0), (0, 0, -1), (0, 1, 0)), float)


class Fehler(ValueError):
    pass


# ------------------------------------------------------------------ Ersatz für blender_hats


def _zahl(wert):
    wert = round(float(wert), 3)
    return int(wert) if wert == int(wert) else wert


def _drehung(grad):
    x, y, zz = (math.radians(g) for g in grad)
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(zz), math.sin(zz)
    return np.array(((cz, -sz, 0), (sz, cz, 0), (0, 0, 1))) @ np.array(((cy, 0, sy), (0, 1, 0), (-sy, 0, cy))) @ np.array(((1, 0, 0), (0, cx, -sx), (0, sx, cx)))


def _winkel(m):
    """Matrix → Winkel XYZ in Bogenmaß; von den zwei Lösungen die mit den kleineren Winkeln (wie Blender)."""
    c = math.hypot(m[0][0], m[1][0])
    if c > 2e-6:
        eins = (math.atan2(m[2][1], m[2][2]), math.atan2(-m[2][0], c), math.atan2(m[1][0], m[0][0]))
        zwei = (math.atan2(-m[2][1], -m[2][2]), math.atan2(-m[2][0], -c), math.atan2(-m[1][0], -m[0][0]))
        return min((eins, zwei), key=lambda w: sum(map(abs, w)))
    return (math.atan2(-m[1][2], m[1][1]), math.atan2(-m[2][0], c), 0.0)


class Objekt(dict):
    def __init__(self, name, ort, dreh, parent, masse=None, farbe=None):
        super().__init__()
        self.name, self.ort, self.dreh, self.parent = name, np.array(ort, float), dreh, parent
        self.masse, self.farbe, self.kinder = masse, farbe, []
        if parent is not None:
            parent.kinder.append(self)

    __hash__ = object.__hash__


class Werkbank:
    """Dieselben Aufrufe wie blender_hats: hat, box, pivot."""

    SHOULDER_ANCHOR = (6.5, 0.0, 1.0)

    def __init__(self):
        self.huete, self.namen = {}, set()

    def _name(self, name):
        frei, n = name, 0
        while frei in self.namen:
            n += 1
            frei = f"{name}.{n:03d}"
        self.namen.add(frei)
        return frei

    def hat(self, hat_id, names, anchor="head", scale=1.0, glow=False, bob=0.0, sway=0.0, buddy=False, slot=None, covers=(), reward=None):
        if not ID.fullmatch(hat_id) or hat_id == "none":
            raise Fehler(f"id {hat_id!r} ungültig (a-z, 0-9, _, höchstens 24 Zeichen)")
        for sprache, text in names.items():
            if len(text) > 24:
                raise Fehler(f"Name {text!r} ({sprache}) ist länger als 24 Zeichen")
        hut = {"id": hat_id, "names": names, "anchor": anchor, "scale": scale, "glow": glow, "bob": bob, "sway": sway, "buddy": buddy, "slot": slot, "covers": list(covers), "reward": reward, "objekte": []}
        self.huete[hat_id] = hut
        return hut

    def box(self, into, color, low, high, parent=None, name=None):
        low, high = np.array(low, float), np.array(high, float)
        if min(high - low) <= 0:
            raise Fehler(f"Würfel {name or ''} {tuple(low)}..{tuple(high)} hat keine Größe")
        if not baker.COLOR.fullmatch(color):
            raise Fehler(f"Farbe {color!r} ist kein #rrggbb")
        o = Objekt(self._name(name or "Würfel"), (low + high) / 2, np.eye(3), parent, (high - low) / 2, color.lower())
        into["objekte"].append(o)
        return o

    def pivot(self, into, at, rotation=(0.0, 0.0, 0.0), parent=None, name=None):
        o = Objekt(self._name(name or "Drehpunkt"), at, _drehung(rotation), parent)
        into["objekte"].append(o)
        return o


def _kiste(o, ursprung):
    unten, oben = ursprung - o.masse, ursprung + o.masse
    g = oben - unten
    werte = [unten[0], -oben[2], unten[1], g[0], g[2], g[1]]
    if min(werte[3:]) < 0.05 - 1e-6 or max(abs(v) for v in werte) > 32:
        raise Fehler(f"{o.name}: Würfel zu klein (< 0,05) oder zu weit weg/zu groß (> 32)")
    return [_zahl(v) for v in werte]


def _teile(kinder, versatz):
    nach_farbe, teile, gedreht = {}, [], []
    for o in sorted(kinder, key=lambda o: o.name):
        if o.masse is not None:
            nach_farbe.setdefault((o.farbe, o.get("texture", "")), []).append(_kiste(o, o.ort + versatz))
        else:
            gedreht.append(o)
    for (farbe, textur), kisten in nach_farbe.items():
        teile.append({"color": farbe, **({"texture": json.loads(textur)} if textur else {}), "boxes": kisten})
    for o in gedreht:
        teil = {}
        if o.get("swing"):
            teil["swing"] = [_zahl(v) for v in o["swing"]]
        teil["at"] = [_zahl(v) for v in NACH_SPIEL @ (o.ort + versatz)]
        dreh = [_zahl(math.degrees(w)) for w in _winkel(NACH_SPIEL @ o.dreh @ NACH_SPIEL.T)]
        if any(dreh):
            teil["rot"] = dreh
        innen = _teile(o.kinder, np.zeros(3))
        schlicht = [t for t in innen if set(t) <= {"color", "texture", "boxes"}]
        if len(schlicht) == 1:
            teil.update(schlicht[0])
            innen = [t for t in innen if t is not schlicht[0]]
        if innen:
            teil["parts"] = innen
        if "boxes" not in teil and "parts" not in teil:
            raise Fehler(f"{o.name}: Drehpunkt ohne Würfel")
        teile.append(teil)
    return teile


def _eintrag(hut, tex):
    if not hut["names"].get("en_us"):
        raise Fehler("names braucht mindestens en_us")
    if hut["anchor"] not in ("head", "shoulder", "belt", "wings"):
        raise Fehler("anchor muss head, shoulder, belt oder wings sein")
    e = {"id": hut["id"], "names": hut["names"]}
    if hut["reward"]:
        e["reward"] = hut["reward"]
    if hut["anchor"] == "shoulder":
        e["anchor"] = "shoulder"
    for k in ("slot", "covers"):
        if hut[k]:
            e[k] = hut[k]
    if abs(hut["scale"] - 1) > 1e-6:
        e["scale"] = _zahl(hut["scale"])
    if hut["glow"]:
        e["glow"] = True
    for k in ("bob", "sway"):
        if hut[k]:
            e[k] = _zahl(hut[k])
    if tex is not None:
        e["textures"] = tex.TEXTURES
    versatz = -np.array(Werkbank.SHOULDER_ANCHOR) if hut["anchor"] == "shoulder" else np.zeros(3)
    e["parts"] = _teile([o for o in hut["objekte"] if o.parent is None], versatz)
    return e


def _bemalen(hut, tex):
    def letztes(tafel, name):
        fund = None
        for muster, wert in tafel.items():
            if fnmatch.fnmatchcase(name, muster):
                fund = wert
        return fund

    wuerfel = [o for o in hut["objekte"] if o.masse is not None]
    namen = {o.name.split(".")[0] for o in wuerfel}
    use, farben = getattr(tex, "USE", {}), getattr(tex, "COLORS", {})
    for muster in [*use, *farben]:
        if not any(fnmatch.fnmatchcase(n, muster) for n in namen):
            raise Fehler(f"texture.py: Muster {muster!r} passt auf keinen Würfel. Es gibt: {sorted(namen)}")
    for o in wuerfel:
        name = o.name.split(".")[0]
        farbe, textur = letztes(farben, name), letztes(use, name)
        if farbe:
            o.farbe = farbe.lower()
        if textur:
            o["texture"] = json.dumps(textur)


def _laden(name, pfad):
    spec = importlib.util.spec_from_file_location(name, pfad)
    modul = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modul)
    return modul


def bauen(ordner, ohne_textur=False):
    """→ (Art des Katalogs, Eintrag, Zahlen)"""
    cosmetic = os.path.basename(os.path.normpath(ordner))
    bank = Werkbank()
    _laden("model", os.path.join(ordner, "model.py")).build(bank)
    hut = bank.huete.get(cosmetic)
    if hut is None:
        raise Fehler(f"model.py: h.hat({cosmetic!r}, …) fehlt")
    tex, datei = None, os.path.join(ordner, "texture.py")
    if not ohne_textur and os.path.exists(datei):
        tex = _laden("texture", datei)
        _bemalen(hut, tex)
    eintrag = _eintrag(hut, tex)
    art = {"belt": "belts", "wings": "wings"}.get(hut["anchor"], "buddies" if hut["buddy"] else "hats")
    _flaechen, zahlen = baker.bake(eintrag, art)
    return art, eintrag, zahlen


# ------------------------------------------------------------------ prüfen und zeichnen


def anlegen(eintrag, art, zusatz=None):
    """Flächen des Cosmetics an seinem Platz an der Figur."""
    m = np.eye(4)
    if eintrag.get("anchor") == "shoulder" or art == "buddies":
        m = z.matrix(z.SCHULTER)
    return z.flaechen(eintrag["parts"], eintrag.get("textures"), m @ z.skalieren(eintrag.get("scale", 1)), eintrag.get("glow", False), zusatz=zusatz)


def flimmern(flaechen, figur):
    """Paare von Flächen, die in derselben Ebene liegen und verschiedene Farben zeigen: dort flimmert es im Spiel."""
    funde = {}
    raster = np.array([(a, b) for a in np.linspace(0.06, 0.94, 7) for b in np.linspace(0.06, 0.94, 7)])

    def ton(f, a, b):
        return f.bild[(b / f.sv + 1e-6).astype(int) % f.bild.shape[0], (a / f.su + 1e-6).astype(int) % f.bild.shape[1]]

    alle = [f for f in flaechen if f.b > 0.05 and f.h > 0.05]
    normalen = np.array([f.n for f in alle + figur])
    ebenen = np.array([f.ecke @ f.n for f in alle + figur])
    for i, f in enumerate(alle):
        nah = np.nonzero((normalen @ f.n > 0.9999) & (np.abs(ebenen - ebenen[i]) < 0.012))[0]
        for j in nah:
            if j <= i:
                continue
            g = (alle + figur)[j]
            a, b = raster[:, 0] * f.b, raster[:, 1] * f.h
            punkte = f.ecke + a[:, None] * f.u + b[:, None] * f.v - g.ecke
            c, d = punkte @ g.u, punkte @ g.v
            drin = (c > 0.02) & (c < g.b - 0.02) & (d > 0.02) & (d < g.h - 0.02)
            if not drin.any():
                continue
            eins, zwei = ton(f, a[drin], b[drin]).astype(int), ton(g, c[drin], d[drin]).astype(int)
            anders = (eins[:, 3] > 0) & (zwei[:, 3] > 0) & (np.abs(eins[:, :3] - zwei[:, :3]).sum(1) > 18)
            teil = anders.sum() / len(raster) * f.b * f.h
            if teil > 0.12:
                wo = "Figur" if g.wer == "figur" else "anderer Würfel"
                mitte = (f.ecke + f.u * f.b / 2 + f.v * f.h / 2) * z.WELT
                funde.setdefault(wo, []).append((round(float(teil), 2), [round(float(k), 1) for k in mitte]))
    return funde


def guete(teile, leib):
    """Was man im Spiel sieht: (Anteil einfarbiger Fläche, größte einfarbige Flächen, nie sichtbare texturierte Flächen).
    Zwölf Blicke rundum; einfarbig heißt: höchstens zwei Töne auf mehr als 1,5 Pixeln Fläche."""
    ecken = np.concatenate([f.ecken() for f in teile]) * z.WELT
    unten, oben = ecken.min(0), ecken.max(0)
    mitte, weit = (unten + oben) / 2, max(float(np.linalg.norm(oben - unten)), 5.0) * 2.35
    alle, gesehen = teile + leib, np.zeros(len(teile))
    for dreh, neigung in [(d, n) for d in (0, 60, 120, 180, 240, 300) for n in (12, -20)] + [(20, 75), (200, 75), (20, -75)]:
        feld = np.full((220, 220), -1)
        z.zeichne(alle, z.Blick(mitte, dreh, neigung, weit), 220, 220, fein=1, nummern=feld)
        zahl = np.bincount(feld[(feld >= 0) & (feld < len(teile))], minlength=len(teile))
        gesehen += zahl
    flach = []
    for f, zahl in zip(teile, gesehen):
        toene = {tuple(p[:3]) for p in f.bild.reshape(-1, 4) if p[3] > 127}
        if zahl and f.b * f.h > 1.5 and len(toene) <= 2:
            flach.append((int(zahl), f))
    flach.sort(key=lambda p: -p[0])
    nie = [f for f, zahl in zip(teile, gesehen) if not zahl and f.textur and f.b * f.h > 0.3 and (f.bild[..., 3] > 127).any()]
    return sum(n for n, _ in flach) / max(1, gesehen.sum()), flach, nie


def ansichten(cosmetics, haupt, skin):
    """Blatt mit acht Ansichten. ``cosmetics``: Liste (Art, Eintrag); ``haupt``: Nummer des gezeigten."""
    leib = z.figur(skin)
    je = [anlegen(e, a) for a, e in cosmetics]
    alle = [f for teil in je for f in teil] + leib
    ecken = np.concatenate([f.ecken() for f in je[haupt]]) * z.WELT
    unten, oben = ecken.min(0), ecken.max(0)
    mitte, gross = (unten + oben) / 2, max(float(np.linalg.norm(oben - unten)), 5.0)
    nah = gross * 2.35
    links = cosmetics[haupt][0] == "buddies"
    s = -1 if links else 1
    figurmitte = ((min(unten[0], -8) + max(oben[0], 8)) / 2 * 0.6, (min(unten[1], -8) + 24) / 2, 0)
    hoch = max(24 - min(unten[1], -8), (max(oben[0], 8) - min(unten[0], -8)) * 1.05)
    fern = hoch * 2.55
    hinten = cosmetics[haupt][0] in ("belts", "wings") and mitte[2] > 1
    vorn = 180 if hinten else 0
    bilder = [
        ("schräg", z.zeichne(alle, z.Blick(mitte, vorn + 32 * s, 14, nah))),
        ("vorn" if not hinten else "hinten", z.zeichne(alle, z.Blick(mitte, vorn, 4, nah))),
        ("Seite", z.zeichne(alle, z.Blick(mitte, 90 * s, 6, nah))),
        ("hinten" if not hinten else "vorn", z.zeichne(alle, z.Blick(mitte, vorn + 180 - 28 * s, 16, nah))),
        ("Figur vorn", z.zeichne(alle, z.Blick(figurmitte, 28 * s, 8, fern))),
        ("Figur hinten", z.zeichne(alle, z.Blick(figurmitte, 180 - 28 * s, 10, fern))),
        ("nachts", z.zeichne(alle, z.Blick(figurmitte, vorn + 28 * s, 8, fern), nacht=True)),
    ]
    klein = 116
    weit = z.zeichne(alle, z.Blick(figurmitte, vorn + 20 * s, 6, fern * 1.12), klein, klein, fein=3)
    bilder.append(("15 Blöcke weit", weit.resize((400, 400), Image.NEAREST)))
    blatt = Image.new("RGB", (1600, 800))
    stift = ImageDraw.Draw(blatt)
    for i, (name, bild) in enumerate(bilder):
        x, y = i % 4 * 400, i // 4 * 400
        blatt.paste(bild, (x, y))
        stift.text((x + 8, y + 5), name, fill="#ffffff", font=z.schrift())
    stift.line([(0, 400), (1600, 400)], fill="#30343c")
    for x in (400, 800, 1200):
        stift.line([(x, 0), (x, 800)], fill="#30343c")
    return blatt, alle, mitte, nah, vorn, s


def ordner_von(cosmetic):
    return cosmetic if os.path.isdir(cosmetic) else os.path.join(HIER, cosmetic)


def vergleich():
    """Baut alle vorhandenen Modelle nach und vergleicht die Flächen mit denen aus Blender."""
    gut = schlecht = ohne = 0
    for datei in sorted(glob.glob(os.path.join(HIER, "*", "entry.json"))):
        ordner = os.path.dirname(datei)
        if "mathutils" in open(os.path.join(ordner, "model.py"), encoding="utf-8").read():
            ohne += 1
            continue
        alt = json.load(open(datei, encoding="utf-8"))
        try:
            art, eintrag, _ = bauen(ordner)
            a, b = (sorted((tuple(round(k, 2) for p in ecken for k in p), farbe) for ecken, _n, farbe in baker.bake(e, art)[0]) for e in (alt["entry"], eintrag))
            fern = max((abs(p - q) for (x, _), (y, _) in zip(a, b) for p, q in zip(x, y)), default=0) if len(a) == len(b) else 99
            rest = {k: v for k, v in alt["entry"].items() if k not in ("parts", "textures")} == {k: v for k, v in eintrag.items() if k not in ("parts", "textures")}
            ok = art == alt["kind"] and rest and len(a) == len(b) and (fern < 0.05 or sorted(f for _, f in a) == sorted(f for _, f in b))
        except Exception as fehler:  # noqa: BLE001
            ok, fern = False, repr(fehler)
        gut, schlecht = gut + ok, schlecht + (not ok)
        if not ok:
            print("ANDERS", os.path.basename(ordner), fern)
    print(f"{gut} gleich, {schlecht} anders, {ohne} brauchen mathutils (nicht geprüft)")
    return schlecht == 0


def main():
    args = sys.argv[1:]
    if "--vergleich" in args:
        sys.exit(0 if vergleich() else 1)

    def wert(name):
        return args[args.index(name) + 1] if name in args else None

    ordner = ordner_von(args[0])
    try:
        art, eintrag, zahlen = bauen(ordner, "--ohne-textur" in args)
    except Fehler as fehler:
        sys.exit(f"FEHLER: {fehler}")
    except baker.FormatError as fehler:
        sys.exit(f"FEHLER: {fehler}")
    with open(os.path.join(ordner, "entry.json"), "w", encoding="utf-8") as datei:
        json.dump({"kind": art, "entry": eintrag}, datei, ensure_ascii=False, indent=1)
    dazu = []
    for andere in filter(None, (wert("--mit") or "").split(",")):
        a, e, _ = bauen(ordner_von(andere))
        dazu.append((a, e))
    skin = z.skin_laden(wert("--skin"))
    blatt, alle, mitte, nah, vorn, s = ansichten([(art, eintrag), *dazu], 0, skin)
    blatt.save(os.path.join(ordner, "bild.png"))
    zellen = zahlen["cells"]
    print(f"{art} {eintrag['id']}: {zahlen['boxes']}/64 Würfel, {zahlen['parts']}/32 Teile, {zellen}/6000 Bildpunkte, {len(eintrag.get('textures', {}))}/16 Texturen, {zahlen['quads']} Flächen")
    if zahlen["unused_textures"]:
        print("UNBENUTZTE TEXTUREN:", ", ".join(zahlen["unused_textures"]))
    ecken = np.concatenate([f.ecken() for f in anlegen(eintrag, art)]) * z.WELT
    print("Ausdehnung x {:.1f}…{:.1f}, y {:.1f}…{:.1f} (unten +), z {:.1f}…{:.1f} (vorn −)".format(*[v for i in range(3) for v in (ecken[:, i].min(), ecken[:, i].max())]))
    for wo, funde in flimmern(anlegen(eintrag, art), z.figur(skin)).items():
        funde.sort(reverse=True)
        print(f"FLIMMERT ({wo}): {len(funde)} Stellen, größte (Fläche, Ort im Spielmodell): {funde[:5]} – Würfel um mindestens 0,03 versetzen")
    if "--ohne-textur" not in args:
        anteil, flach, nie = guete(anlegen(eintrag, art), z.figur(skin))
        wo = "; ".join(f"{f.seite} von Würfel {f.kiste} ({f.b:.1f}×{f.h:.1f})" for _, f in flach[:3])
        print(f"EINFARBIG: {anteil:.0%} der sichtbaren Fläche{' – größte: ' + wo if anteil > 0.08 else ''}")
        if len(nie) > 5:
            je = {}
            for f in nie:
                je[f"{f.textur}/{f.seite}"] = je.get(f"{f.textur}/{f.seite}", 0) + 1
            print(f"NIE ZU SEHEN: {len(nie)} texturierte Flächen (Textur weglassen spart Flächen): " + ", ".join(f"{k} ×{v}" for k, v in sorted(je.items(), key=lambda p: -p[1])[:8]))
    print("BILD", os.path.join(ordner, "bild.png"))
    if "--gross" in args:
        gross = Image.new("RGB", (1600, 800))
        gross.paste(z.zeichne(alle, z.Blick(mitte, vorn + 32 * s, 14, nah * 0.86), 800, 800), (0, 0))
        gross.paste(z.zeichne(alle, z.Blick(mitte, vorn - 14 * s, 6, nah * 0.86), 800, 800), (800, 0))
        gross.save(os.path.join(ordner, "nah.png"))
        print("BILD", os.path.join(ordner, "nah.png"))


if __name__ == "__main__":
    main()
