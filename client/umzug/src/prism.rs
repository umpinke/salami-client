//! Prism und MultiMC: `instance.cfg` (INI), `mmc-pack.json` und die Mod-Angaben in `mods/.index` (packwiz-Format).

use crate::herkunft::{modrinth_projekt, Angabe, Projekt};
use crate::lesen::{self, feld, ist_ordner};
use crate::{Instanz, Laderangabe, Launcher};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

const LADER: [(&str, &str); 5] = [
    ("net.fabricmc.fabric-loader", "fabric"),
    ("org.quiltmc.quilt-loader", "quilt"),
    ("net.neoforged", "neoforge"),
    ("net.minecraftforge", "forge"),
    ("com.mumfrey.liteloader", "LiteLoader"),
];

pub fn lesen(ordner: &Path, launcher: Launcher) -> Option<Instanz> {
    let cfg = ordner.join("instance.cfg");
    if !cfg.is_file() {
        return None;
    }
    let mut i = Instanz {
        spielordner: spielordner(ordner),
        ..lesen::kaputt(launcher, ordner)
    };
    let cfg = lesen::ini(&lesen::text(&cfg).unwrap_or_default());
    let wert = |n: &str| cfg.get(n).map(String::as_str).filter(|w| !w.is_empty());
    i.name = lesen::name(wert("name"), ordner);
    if wert("overridememory").is_some_and(|w| w.eq_ignore_ascii_case("true")) {
        let mib = |n: &str| wert(n)?.trim().parse().ok();
        i.speicher = lesen::speicher(mib("minmemalloc"), mib("maxmemalloc"));
    }
    let teile = lesen::json(&ordner.join("mmc-pack.json"));
    let teile = teile.as_ref().and_then(|j| j["components"].as_array());
    let mut lader = vec![];
    if let Some(teile) = teile {
        for t in teile.iter().filter(|t| t["disabled"] != true) {
            let version = t["version"].as_str().or(t["cachedVersion"].as_str());
            let uid = t["uid"].as_str().unwrap_or_default();
            if uid == "net.minecraft" {
                i.minecraft = lesen::minecraft(version);
            } else if let Some((_, art)) = LADER.iter().find(|(u, _)| *u == uid) {
                lader.push((*art, version));
            } else if !uid.starts_with("org.lwjgl")
                && !matches!(uid, "net.fabricmc.intermediary" | "org.quiltmc.hashed")
            {
                let name = t["cachedName"].as_str().unwrap_or(uid);
                i.besonderheiten.push(lesen::name(Some(name), ordner));
            }
        }
    } else if !ordner.join("mmc-pack.json").exists() {
        // Vor `mmc-pack.json` stand alles in der INI-Datei.
        i.minecraft = lesen::minecraft(wert("intendedversion"));
        lader.extend(wert("forgeversion").map(|v| ("forge", Some(v))));
        lader.extend(wert("liteloaderversion").map(|v| ("LiteLoader", Some(v))));
    }
    // LiteLoader lief oft neben Forge.
    if lader.len() > 1 && lader.iter().any(|l| l.0 == "LiteLoader") {
        lader.retain(|l| l.0 != "LiteLoader");
        i.besonderheiten.push("LiteLoader".into());
    }
    i.kaputt = i.minecraft.is_none();
    i.lader = match &lader[..] {
        // Ohne lesbare Bestandteile ist auch „kein Lader“ nicht sicher.
        [] if i.kaputt => i.lader,
        [] => lesen::lader("", None, None),
        [(art, version)] => lesen::lader(art, *version, i.minecraft.as_deref()),
        mehrere => Laderangabe::Unbekannt {
            name: mehrere.iter().map(|l| l.0).collect::<Vec<_>>().join(" + "),
        },
    };
    Some(i)
}

/// Heißt je nach System und Alter der Instanz verschieden.
fn spielordner(ordner: &Path) -> PathBuf {
    let [punkt, ohne] = [".minecraft", "minecraft"].map(|n| ordner.join(n));
    let benutzt = |o: &Path| {
        ["saves", "mods", "options.txt"]
            .iter()
            .any(|n| o.join(n).exists())
    };
    let punkt_da = fs::symlink_metadata(&punkt).is_ok();
    if ist_ordner(&ohne) && (!punkt_da || !benutzt(&punkt) && benutzt(&ohne)) {
        ohne
    } else {
        punkt
    }
}

/// Aufbau nach „mod.pw.toml“ in der packwiz-Doku.
pub fn angaben(spielordner: &Path) -> Vec<Angabe> {
    let mut l = vec![];
    for ordner in ["mods", "resourcepacks", "shaderpacks"] {
        let index = spielordner.join(ordner).join(".index");
        if !ist_ordner(&spielordner.join(ordner)) || !ist_ordner(&index) {
            continue;
        }
        let dateien = fs::read_dir(index).into_iter().flatten().flatten();
        for e in dateien.filter(|e| e.file_name().to_string_lossy().ends_with(".pw.toml")) {
            let toml = lesen::text(&e.path()).and_then(|t| toml::from_str::<Value>(&t).ok());
            l.extend(toml.and_then(|t| angabe(&t)));
        }
    }
    l
}

fn angabe(t: &Value) -> Option<Angabe> {
    let (m, c) = (&t["update"]["modrinth"], &t["update"]["curseforge"]);
    let projekt = modrinth_projekt(&m["mod-id"], &m["version"]).or_else(|| {
        Some(Projekt::CurseForge {
            projekt: lesen::zahl(&c["project-id"])?,
            datei: lesen::zahl(&c["file-id"])?,
        })
    })?;
    let summe = feld(&t["download"], "hash");
    let murmur = t["download"]["hash-format"] == "murmur2";
    Some(Angabe {
        titel: t["name"].as_str().map(Into::into),
        projekt,
        summen: summe
            .as_str()
            .filter(|_| !murmur)
            .map(Into::into)
            .into_iter()
            .collect(),
        fingerabdruck: lesen::zahl(summe).filter(|_| murmur),
    })
}
