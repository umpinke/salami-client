//! ATLauncher: `instance.json` im Instanzordner, der zugleich Spielordner ist.

use crate::curseforge::sha1_werte;
use crate::herkunft::{modrinth_projekt, Angabe, Projekt};
use crate::lesen::{self, zahl};
use crate::{Instanz, Launcher};
use serde_json::Value;
use std::path::Path;

pub fn lesen(ordner: &Path) -> Option<Instanz> {
    let datei = ordner.join("instance.json");
    if !datei.is_file() {
        return None;
    }
    let mut i = lesen::kaputt(Launcher::AtLauncher, ordner);
    let Some(j) = lesen::json(&datei) else {
        return Some(i);
    };
    // Andere Launcher benutzen denselben Dateinamen.
    let l = &j["launcher"];
    l.as_object()?;
    i.name = lesen::name(l["name"].as_str(), ordner);
    i.minecraft = lesen::minecraft(j["id"].as_str());
    i.kaputt = i.minecraft.is_none();
    let lader = &l["loaderVersion"];
    i.lader = match lader["type"].as_str() {
        None if lader.is_null() && !i.kaputt => lesen::lader("", None, None),
        None => i.lader,
        Some(art) => lesen::lader(art, lader["version"].as_str(), i.minecraft.as_deref()),
    };
    i.speicher = lesen::speicher(zahl(&l["initialMemory"]), zahl(&l["maximumMemory"]));
    Some(i)
}

pub fn angaben(ordner: &Path) -> Vec<Angabe> {
    let j = lesen::json(&ordner.join("instance.json")).unwrap_or_default();
    let mods = j["launcher"]["mods"].as_array().into_iter().flatten();
    mods.flat_map(|m| [modrinth(m), curseforge(m)])
        .flatten()
        .collect()
}

fn modrinth(m: &Value) -> Option<Angabe> {
    let v = &m["modrinthVersion"];
    let dateien = v["files"].as_array().into_iter().flatten();
    Some(Angabe {
        titel: m["name"].as_str().map(Into::into),
        projekt: modrinth_projekt(&v["project_id"], &v["id"])?,
        summen: dateien
            .filter_map(|d| d["hashes"]["sha512"].as_str())
            .map(Into::into)
            .collect(),
        fingerabdruck: None,
    })
}

fn curseforge(m: &Value) -> Option<Angabe> {
    let d = &m["curseForgeFile"];
    Some(Angabe {
        titel: m["name"].as_str().map(Into::into),
        projekt: Projekt::CurseForge {
            projekt: zahl(&m["curseForgeProjectId"])?,
            datei: zahl(&m["curseForgeFileId"])?,
        },
        summen: sha1_werte(&d["hashes"]),
        fingerabdruck: zahl(&d["packageFingerprint"]),
    })
}
