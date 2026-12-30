#!/usr/bin/env python3
"""
Zeigt ein Emote als Bildstreifen – ohne Spiel und ohne Browser:

    python3 scripts/emotes/ansicht.py <id|datei.json> [--bilder 12] [--von 0] [--bis 3.2] [--dreh 25] [--neigung 8]
                                      [--aus streifen.png] [--film film.mp4] [--skin skin.png] [--weit 1.0]

``<id>`` sucht in server/capes/emotes.json; eine Datei enthält ein Emote oder {"emotes": […]} (das erste zählt). Jedes Bild
trägt seine Zeit. Zu sehen sind Figur, Requisiten, Verwandlung, Wurf und Partikel über einem Boden mit Raster (ein Feld
= 4 Pixel), damit rutschende oder versinkende Füße auffallen. Rechnet wie das Spiel (Emote.java) und der Launcher
(bewegung.ts). Darunter steht, wie tief die Füße im Boden stecken und wo Geräusche liegen.
"""

import json
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw

HIER = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HIER, "..", "cosmetics"))
import gelenk as g  # noqa: E402
import zeichner as z  # noqa: E402

KATALOG = os.path.join(HIER, "..", "..", "server", "capes", "emotes.json")
BODEN = 24.0
FUNKEN = {
    "portal": ("#a24bff", "#5b1fb0"), "soul": ("#5ff0f0", "#2a8f9a"), "enchant": ("#d8d0ff", "#8a78e8"), "flame": ("#ffb040", "#ff6a20"), "smoke": ("#6a6a6e", "#8c8c92"),
    "heart": ("#ff4a6a", "#ff8aa0"), "note": ("#6adf6a", "#ff8ad0"), "snow": ("#ffffff", "#dfeaf6"), "spark": ("#fff2c0", "#ffd070"),
}
STEIGT = {"flame": 14, "smoke": 18, "soul": 16, "heart": 10, "note": 12, "spark": 2, "snow": -12, "portal": 0, "enchant": -6}


def weg(kurve, x):
    if kurve == "linear":
        return x
    if kurve == "in":
        return x**3
    if kurve == "out":
        return 1 - (1 - x) ** 3
    if kurve == "back":
        return 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2
    if kurve == "hold":
        return 0 if x < 1 else 1
    if kurve == "bounce":
        n, d = 7.5625, 2.75
        for grenze, ab, plus in ((1 / d, 0, 0), (2 / d, 1.5 / d, 0.75), (2.5 / d, 2.25 / d, 0.9375), (9, 2.625 / d, 0.984375)):
            if x < grenze:
                return n * (x - ab) ** 2 + plus
    return 0.5 - 0.5 * math.cos(math.pi * x)


def lesen(bilder, takt, t):
    """bilder: Liste (Zeit, Wert, Kurve)"""
    n = len(bilder)
    if n == 1:
        return bilder[0][1]
    if takt:
        t = t % takt
    elif t <= bilder[0][0]:
        return bilder[0][1]
    elif t >= bilder[-1][0]:
        return bilder[-1][1]
    k = 0
    while k < n and bilder[k][0] <= t:
        k += 1
    a, b = bilder[(k - 1) % n], bilder[k % n]
    ta = a[0] - (takt or 0) if k == 0 else a[0]
    tb = b[0] + (takt or 0) if k == n else b[0]
    f = weg(a[2], min(1, max(0, (t - ta) / (tb - ta))) if tb > ta else 1)
    return [v + (w - v) * f for v, w in zip(a[1], b[1])]


def spur(s, t):
    return lesen([(k["t"], k["rot"], k.get("curve", s.get("ease", "sine"))) for k in s["keys"]], s.get("cycle"), t)


def koerper(b, t):
    if not b:
        return np.eye(4)
    pos, rot = (lesen([(k["t"], k.get(was, [0, 0, 0]), k.get("curve", "sine")) for k in b["keys"]], b.get("cycle"), t) for was in ("pos", "rot"))
    p = b.get("pivot", 12)
    return z.matrix(pos) @ z.matrix((0, p, 0), rot) @ z.matrix((0, -p, 0))


RUHE = {"right_arm": (0, 0, 3), "left_arm": (0, 0, -3)}


def glieder(tracks, t):
    lage = {}
    for name in ("head", "right_arm", "left_arm", "right_leg", "left_leg"):
        s = (tracks or {}).get(name)
        ruhe = RUHE.get(name, (0, 0, 0))
        if not s:
            lage[name] = z.matrix(rot=ruhe)
            continue
        w = spur(s, t)
        if s.get("base") == "current":
            w = [a + b for a, b in zip(w, ruhe)]
        lage[name] = z.matrix(rot=w)
    lage["body"] = np.eye(4)
    return lage


def haltung(e, t):
    """Körperteil → (Lage der Haupthälfte im Modell, Lage der Nebenhälfte darin oder None, Netz oder None)"""
    w = e.get("waist")
    drehung = spur(w, t) if w else (0, 0, 0)
    knickt = any(abs(v) > 0.01 for v in drehung)
    brust, huefte = g.taille(drehung) if knickt else (np.eye(4), None)
    raus = {"body": (brust, huefte, (lambda kiste: g.rumpf_netz(kiste, drehung)) if knickt else None)}
    lage = glieder(e.get("tracks"), t)
    for name, dreh in lage.items():
        if name == "body":
            continue
        davor = brust if name in ("head", "right_arm", "left_arm") else np.eye(4)
        haupt, neben, netz = z.matrix(z.GELENK[name]) @ dreh, None, None
        s = (e.get("tracks") or {}).get(name)
        if s and any("bend" in k for k in s["keys"]):
            bieg = lesen([(k["t"], g.biegung(name, k.get("bend", 0)), k.get("curve", s.get("ease", "sine"))) for k in s["keys"]], s.get("cycle"), t)
            if math.hypot(*bieg) > 0.01:
                q, knick = g.biege_drehung(bieg), g.knickpunkt(name)
                haupt, neben = haupt @ g.um_punkt(q, knick), g.um_punkt(q.T, knick)
                netz = lambda kiste, q=q, knick=knick: g.glied_netz(kiste, knick, q)
        raus[name] = (davor @ haupt, neben, netz)
    return raus


def traeger(lage, stueck):
    """Lage der Hälfte, an der eine Requisite oder Partikelquelle hängt (``half``)."""
    name = stueck.get("on", "body")
    haupt, neben, _ = lage[name]
    ueblich = "upper" if name == "body" else "lower"
    return haupt @ neben if neben is not None and stueck.get("half", ueblich) != ueblich else haupt


def szene(e, t, skin):
    """→ (Flächen, Funken, tiefster Punkt der Figur in Pixeln unter dem Boden)"""
    m = koerper(e.get("body"), t)
    lage = haltung(e, t)
    tex = e.get("textures")
    alle = []
    kostuem = e.get("costume")
    if kostuem:
        kl = glieder(kostuem.get("tracks") or e.get("tracks"), t)
        hub = kostuem.get("hop", 0) * abs(math.sin(math.pi * t / kostuem.get("hop_cycle", 0.5))) if kostuem.get("hop") else 0
        mass = kostuem.get("scale", 1)
        # um die Füße herum vergrößern
        km = m @ z.matrix((0, -hub, 0)) @ z.matrix((0, BODEN, 0)) @ z.skalieren(mass) @ z.matrix((0, -BODEN, 0))
        alle += z.flaechen(kostuem["parts"], tex, km, zusatz=lambda teil, tiefe: kl[teil["follow"]] if tiefe == 1 and teil.get("follow") else None)
    else:
        alle += z.figur(skin, m=m, gelenke=lage)
    tief = max(((f.ecken() * z.WELT)[:, 1].max() for f in alle), default=0) - BODEN

    for p in e.get("props", ()):
        if p.get("from", 0) <= t < p.get("to", 1e9):
            alle += z.flaechen(p["parts"], tex, m @ traeger(lage, p) @ z.matrix(p.get("at", (0, 0, 0)), p.get("rot", (0, 0, 0))) @ z.skalieren(p.get("scale", 1)))
    wurf = e.get("throw")
    if wurf and wurf["t"] <= t < wurf["t"] + 1.2:
        n = (t - wurf["t"]) * 20
        ab = m @ lage["right_arm"][0] @ np.array((-1, 10, 0, 1.0))
        hoch, fall = wurf.get("up", 0.1), wurf.get("gravity", 0.03)
        ort = (ab[0] * 0.5, ab[1] - 16 * (hoch * n - fall * n * n / 2), ab[2] - 16 * wurf.get("speed", 1) * n)
        alle += z.flaechen(wurf["parts"], tex, z.matrix(ort, (wurf.get("spin", 0) * n, 0, 0)) @ z.skalieren(wurf.get("scale", 1)))
    funken = []
    zufall = np.random.default_rng(int(t * 1000) + 5)
    for p in e.get("particles", ()):
        ab, bis, rate = p.get("from", 0), p.get("to", 1e9), p.get("rate", 8)
        # Partikel leben ungefähr 0,8 s und steigen oder fallen dabei
        for _ in range(max(1, round(rate * 0.8))):
            alter = zufall.uniform(0, 0.8)
            if not ab <= t - alter <= bis:
                continue
            gm = koerper(e.get("body"), t - alter) @ traeger(haltung(e, t - alter), p)
            weite = p.get("spread", 4)
            ort = (gm @ np.array([*p.get("at", (0, 0, 0)), 1.0]))[:3] + zufall.uniform(-1, 1, 3) * weite * 0.6
            ort[1] -= STEIGT.get(p["kind"], 0) * alter
            funken.append((ort, FUNKEN[p["kind"]][int(zufall.integers(2))], 1.5 if p["kind"] in ("smoke", "heart", "note") else 1.0))
    return alle, funken, tief


def boden():
    """Raster aus Feldern zu 4 Pixeln, dünn unter den Füßen."""
    feld = {"palette": {"a": "#5f8a4a", "b": "#577f44"}, "rows": ["ab", "ba"], "texel": 4}
    return z.flaechen([{"color": "#5a8447", "texture": {"top": "g"}, "boxes": [[-28, BODEN, -28, 56, 0.4, 56]]}], {"g": feld}, np.eye(4), wer="boden")


def laden(was):
    if os.path.exists(was):
        d = json.load(open(was, encoding="utf-8"))
        return d["emotes"][0] if "emotes" in d else d
    for e in json.load(open(KATALOG, encoding="utf-8"))["emotes"]:
        if e["id"] == was:
            return e
    sys.exit(f"Emote {was} gibt es nicht")


def main():
    args = sys.argv[1:]

    def wert(name, sonst, art=float):
        return art(args[args.index(name) + 1]) if name in args else sonst

    e = laden(args[0])
    dauer = e.get("duration") or max([s["cycle"] for s in [*e.get("tracks", {}).values(), e.get("body") or {}] if s.get("cycle")] or [4])
    n = wert("--bilder", 12, int)
    von, bis = wert("--von", 0.0), wert("--bis", dauer)
    skin = z.skin_laden(wert("--skin", None, str))
    dreh, neigung, weit = wert("--dreh", 25.0), wert("--neigung", 8.0), wert("--weit", 1.0)
    grund = boden()
    # Kamera so weit weg, dass Figur und Requisiten in jedem Bild ganz zu sehen sind
    ecken = np.concatenate([np.concatenate([f.ecken() for f in szene(e, von + (bis - von) * i / 15, skin)[0]]) * z.WELT for i in range(16)])
    unten, oben = np.minimum(ecken.min(0), (-10, -10, -10)), np.maximum(ecken.max(0), (10, BODEN, 10))
    mitte = ((unten[0] + oben[0]) / 2, (unten[1] + oben[1]) / 2, (unten[2] + oben[2]) / 2)
    seite = abs(math.cos(math.radians(dreh))) * (oben[0] - unten[0]) + abs(math.sin(math.radians(dreh))) * (oben[2] - unten[2])
    fern = max((oben[1] - unten[1]) * 1.12, seite * 1.12 * 300 / 266) / 2 / math.tan(math.radians(13)) + (oben[2] - unten[2]) / 3

    def bild(t, breite, hoehe, fein=2):
        alle, funken, tief = szene(e, t, skin)
        return z.zeichne(grund + alle, z.Blick(mitte, dreh, neigung, fern * weit), breite, hoehe, funken=funken, fein=fein), tief

    spalten = min(6, n)
    zeilen = math.ceil(n / spalten)
    b, h = 266, 300
    blatt = Image.new("RGB", (spalten * b, zeilen * h))
    stift = ImageDraw.Draw(blatt)
    tiefen = []
    for i in range(n):
        t = von + (bis - von) * (i / max(1, n - 1) if not e.get("loop") else i / n)
        teil, tief = bild(t, b, h)
        tiefen.append((round(t, 2), round(tief, 1)))
        blatt.paste(teil, (i % spalten * b, i // spalten * h))
        stift.text((i % spalten * b + 6, i // spalten * h + 5), f"{t:.2f} s", fill="#ffffff")
    aus = wert("--aus", os.path.join(HIER, f"{e['id']}.streifen.png"), str)
    blatt.save(aus)
    print(f"{e['id']}: {'Schleife' if e.get('loop') else str(e.get('duration')) + ' s'}, {len(e.get('props', []))}/8 Requisiten, {len(e.get('sounds', []))}/8 Geräusche, {len(e.get('particles', []))}/6 Partikel, {len(json.dumps(e)) / 1024:.1f} KB")
    print("Tiefster Punkt (Zeit s, Pixel unter dem Boden; 0 = steht, − = in der Luft):", tiefen)
    if e.get("sounds"):
        print("Geräusche:", [(s["t"], s["sound"]) for s in e["sounds"]])
    print("BILD", aus)
    film = wert("--film", None, str)
    if film:
        fps = 20
        gesamt = max(1, round((bis - von) * fps))
        lauf = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "480x540", "-r", str(fps), "-i", "-", "-pix_fmt", "yuv420p", "-crf", "20", film], stdin=subprocess.PIPE)
        for i in range(gesamt):
            lauf.stdin.write(bild(von + i / fps, 480, 540)[0].tobytes())
        lauf.stdin.close()
        lauf.wait()
        print("FILM", film)


if __name__ == "__main__":
    main()
