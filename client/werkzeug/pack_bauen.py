#!/usr/bin/env python3
"""Baut core/pack/salami.json aus einer Auswahl {Mod: {Minecraft-Version: Modrinth-Versions-ID}}.

Aufruf: pack_bauen.py auswahl.json. Adressen, Größen, Prüfsummen und Abhängigkeiten kommen von Modrinth.
"""
import json, sys, time, urllib.parse, urllib.request
from pathlib import Path

ZIEL = Path(__file__).resolve().parent.parent / "core/pack/salami.json"
API = "https://api.modrinth.com/v2/versions?ids="


def versionen(ids):
    da = {}
    for i in range(0, len(ids), 50):
        url = API + urllib.parse.quote(json.dumps(ids[i : i + 50]))
        anfrage = urllib.request.Request(url, headers={"User-Agent": "SalamiClient/pack"})
        with urllib.request.urlopen(anfrage, timeout=30) as antwort:
            da.update({v["id"]: v for v in json.load(antwort)})
        time.sleep(0.5)
    fehlt = set(ids) - set(da)
    if fehlt:
        sys.exit(f"Modrinth kennt nicht: {sorted(fehlt)}")
    return da


def main():
    auswahl = json.loads(Path(sys.argv[1]).read_text())
    ids = sorted({v for m in auswahl["mods"] for v in m.get("versionen", {}).values()})
    da = versionen(ids)
    projekt = {}
    for m in auswahl["mods"]:
        for v in m.get("versionen", {}).values():
            projekt[da[v]["project_id"]] = m["id"]
    mods = []
    for m in auswahl["mods"]:
        gruppen, braucht = {}, set(m.get("braucht", []))
        for mc, v in m.get("versionen", {}).items():
            gruppen.setdefault(v, []).append(mc)
        dateien = list(m.get("dateien", []))
        for v, mcs in gruppen.items():
            datei = next((d for d in da[v]["files"] if d["primary"]), da[v]["files"][0])
            fremd = [mc for mc in mcs if mc not in da[v]["game_versions"]]
            if fremd or "fabric" not in da[v]["loaders"]:
                print(f"Achtung: {m['id']} {v} nennt {fremd} / fabric nicht", file=sys.stderr)
            for d in da[v]["dependencies"]:
                if d["dependency_type"] == "required":
                    if d["project_id"] in projekt:
                        braucht.add(projekt[d["project_id"]])
                    else:
                        print(f"Achtung: {m['id']} {mcs} braucht {d['project_id']}, fehlt im Pack", file=sys.stderr)
            dateien.append({
                "minecraft": mcs,
                "datei": datei["filename"],
                "quelle": {"art": "url", "url": datei["url"], "sha512": datei["hashes"]["sha512"], "groesse": datei["size"]},
            })
        mod = {"id": m["id"], "name": m["name"]}
        if braucht:
            mod["braucht"] = sorted(braucht)
        mods.append({**mod, "dateien": dateien})
    pack = {"format": 1, "id": "salami", "name": "Salami-Pack", "mods": mods}
    ZIEL.write_text(json.dumps(pack, indent=2, ensure_ascii=False) + "\n")
    print(f"{len(mods)} Mods, {sum(len(m['dateien']) for m in mods)} Dateien")


main()
