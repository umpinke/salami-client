//! CurseForge-App: `minecraftinstance.json` im Instanzordner, der zugleich Spielordner ist.

use crate::herkunft::{Angabe, Projekt};
use crate::lesen::{self, feld};
use crate::{Instanz, Laderangabe, Launcher};
use serde::Deserialize;
use serde_json::Value;
use std::path::Path;

const DATEI: &str = "minecraftinstance.json";

/// Nur das Nötige: Der Rest der Datei ist bei großen Packs riesig.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", default)]
#[derive(Default)]
struct Kopf {
    name: Value,
    game_version: Value,
    base_mod_loader: Value,
    is_memory_override: Value,
    allocated_memory: Value,
}

pub fn lesen(ordner: &Path) -> Option<Instanz> {
    let datei = ordner.join(DATEI);
    if !datei.is_file() {
        return None;
    }
    let mut i = lesen::kaputt(Launcher::CurseForge, ordner);
    let Some(k) = lesen::text(&datei).and_then(|t| serde_json::from_str::<Kopf>(&t).ok()) else {
        return Some(i);
    };
    i.name = lesen::name(k.name.as_str(), ordner);
    let lader = &k.base_mod_loader;
    i.minecraft = lesen::minecraft(k.game_version.as_str())
        .or_else(|| lesen::minecraft(feld(lader, "minecraftVersion").as_str()));
    i.kaputt = i.minecraft.is_none();
    i.lader = match (lader, feld(lader, "name").as_str()) {
        (Value::Null, _) if i.kaputt => i.lader,
        (Value::Null, _) => lesen::lader("", None, None),
        // z. B. forge-47.2.0 oder fabric-0.15.7-1.20.1
        (_, Some(n)) if !n.trim().is_empty() => {
            let (art, version) = n.split_once('-').map_or((n, None), |t| (t.0, Some(t.1)));
            lesen::lader(art, version, i.minecraft.as_deref())
        }
        _ => Laderangabe::Unbekannt { name: "?".into() },
    };
    if k.is_memory_override == true {
        i.speicher = lesen::speicher(None, lesen::zahl(&k.allocated_memory));
    }
    Some(i)
}

pub fn angaben(ordner: &Path) -> Vec<Angabe> {
    #[derive(Deserialize)]
    struct Datei {
        #[serde(rename = "installedAddons", default)]
        addons: Vec<Addon>,
    }
    #[derive(Deserialize)]
    struct Addon {
        #[serde(rename = "addonID", default)]
        id: Value,
        #[serde(rename = "installedFile", default)]
        datei: Option<Installiert>,
    }
    #[derive(Deserialize)]
    struct Installiert {
        #[serde(alias = "Id", default)]
        id: Value,
        #[serde(rename = "packageFingerprint", alias = "PackageFingerprint", default)]
        fingerabdruck: Value,
        #[serde(alias = "Hashes", default)]
        hashes: Value,
    }
    let text = lesen::text(&ordner.join(DATEI)).unwrap_or_default();
    let Ok(d) = serde_json::from_str::<Datei>(&text) else {
        return vec![];
    };
    d.addons
        .iter()
        .filter_map(|a| {
            let d = a.datei.as_ref()?;
            Some(Angabe {
                titel: None,
                projekt: Projekt::CurseForge {
                    projekt: lesen::zahl(&a.id)?,
                    datei: lesen::zahl(&d.id)?,
                },
                summen: sha1_werte(&d.hashes),
                fingerabdruck: lesen::zahl(&d.fingerabdruck),
            })
        })
        .collect()
}

/// Die Liste mischt SHA-1 und MD5; die Länge verrät, was es ist.
pub fn sha1_werte(hashes: &Value) -> Vec<String> {
    let werte = hashes.as_array().into_iter().flatten();
    werte
        .filter_map(|h| feld(h, "value").as_str())
        .filter(|w| w.len() == 40)
        .map(Into::into)
        .collect()
}
