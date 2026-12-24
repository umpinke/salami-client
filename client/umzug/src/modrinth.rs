//! Modrinth-App: `app.db` (SQLite) und Ordner unter `profiles`; ganz alte Fassungen hatten je Ordner `profile.json`.
//!
//! Der Aufbau der Datenbank ist nirgends dokumentiert und hat sich 2026 geändert. Spalten werden deshalb nach Namen
//! gesucht; was fehlt oder widersprüchlich ist, gilt als unbekannt.

use crate::herkunft::{modrinth_projekt, Angabe};
use crate::lesen::{self, ist_ordner, zahl};
use crate::{Ergebnis, Fehler, Instanz, Laderangabe, Launcher};
use rusqlite::types::ValueRef;
use rusqlite::Connection;
use salami_core::pfade::relativ;
use salami_core::Abbruch;
use serde_json::{Map, Value};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

type Zeile = Map<String, Value>;

pub fn lesen(wurzel: &Path, abbruch: &Abbruch) -> Ergebnis<Vec<Instanz>> {
    let mut wurzeln = vec![wurzel.to_owned()];
    let (mut zeilen, mut teile) = (vec![], vec![]);
    if let Some((_kopie, db)) = kopie_oeffnen(wurzel, abbruch)? {
        // Umgestellte Datenbanken haben beide Tabellen; die neue gilt.
        zeilen = tabelle(&db, "instances");
        teile = tabelle(&db, "instance_content_sets");
        zeilen.extend(tabelle(&db, "profiles"));
        let verlegt = tabelle(&db, "settings")
            .iter()
            .find_map(|z| z.get("custom_dir")?.as_str().map(PathBuf::from));
        wurzeln.extend(verlegt.filter(|v| v.is_absolute() && !crate::suche::netzpfad(v)));
    }
    let mut l: Vec<Instanz> = vec![];
    for w in &wurzeln {
        let profile = w.join("profiles");
        for z in &zeilen {
            let Some(ordner) = z.get("path").and_then(|p| relativ(p.as_str()?).ok()) else {
                continue;
            };
            let ordner = profile.join(ordner);
            if ist_ordner(&ordner) && !l.iter().any(|i| i.ordner == ordner) {
                l.push(aus_zeile(z, &teile, &ordner));
            }
        }
        // Was die Datenbank nicht nennt, hat trotzdem vielleicht Welten.
        for e in fs::read_dir(profile).into_iter().flatten().flatten() {
            let ordner = e.path();
            if ist_ordner(&ordner) && !l.iter().any(|i| i.ordner == ordner) {
                let alt = aus_datei(&ordner);
                l.push(alt.unwrap_or_else(|| lesen::kaputt(Launcher::Modrinth, &ordner)));
            }
        }
    }
    Ok(l)
}

fn aus_zeile(z: &Zeile, teile: &[Zeile], ordner: &Path) -> Instanz {
    let mut i = lesen::kaputt(Launcher::Modrinth, ordner);
    // Neuer Aufbau: Version und Lader stehen in einer zweiten Tabelle.
    let id = z.get("id").filter(|id| !id.is_null());
    let mut eigene: Vec<&Zeile> = teile
        .iter()
        .filter(|t| id.is_some() && t.get("instance_id") == id)
        .collect();
    let gewaehlt = z
        .iter()
        .find(|(k, _)| k.ends_with("content_set_id"))
        .map(|(_, v)| v);
    if let Some(t) = eigene.iter().find(|t| t.get("id") == gewaehlt) {
        eigene = vec![*t];
    }
    i.name = lesen::name(z.get("name").and_then(Value::as_str), ordner);
    let mc = wert(z, &eigene, &["game_version"]);
    i.minecraft = lesen::minecraft(mc);
    i.kaputt = i.minecraft.is_none();
    if let Some(art) = wert(z, &eigene, &["mod_loader", "loader"]) {
        let version = wert(z, &eigene, &["mod_loader_version", "loader_version"]);
        i.lader = lesen::lader(art, version, mc);
    }
    i.speicher = lesen::speicher(None, z.get("override_mc_memory_max").and_then(zahl));
    i
}

/// Steht in der Zeile selbst oder einheitlich in allen zugehörigen.
fn wert<'a>(z: &'a Zeile, teile: &[&'a Zeile], namen: &[&str]) -> Option<&'a str> {
    let in_zeile = |z: &'a Zeile| namen.iter().find_map(|n| z.get(*n)?.as_str());
    in_zeile(z).or_else(|| {
        let mut alle = teile.iter().map(|t| in_zeile(t));
        let erster = alle.next()??;
        alle.all(|w| w == Some(erster)).then_some(erster)
    })
}

/// Fassungen vor der Datenbank
fn aus_datei(ordner: &Path) -> Option<Instanz> {
    let j = lesen::json(&ordner.join("profile.json"))?;
    let m = &j["metadata"];
    let mut i = lesen::kaputt(Launcher::Modrinth, ordner);
    i.name = lesen::name(m["name"].as_str(), ordner);
    i.minecraft = lesen::minecraft(m["game_version"].as_str());
    i.kaputt = i.minecraft.is_none();
    let version = &m["loader_version"];
    let version = version["id"].as_str().or(version.as_str());
    i.lader = match m["loader"].as_str() {
        Some(art) => lesen::lader(art, version, i.minecraft.as_deref()),
        None => Laderangabe::Unbekannt { name: "?".into() },
    };
    i.speicher = lesen::speicher(None, zahl(&j["memory"]["maximum"]));
    Some(i)
}

pub fn angaben(ordner: &Path) -> Vec<Angabe> {
    let j = lesen::json(&ordner.join("profile.json")).unwrap_or_default();
    let projekte = j["projects"].as_object().into_iter().flatten();
    projekte
        .filter_map(|(_, p)| {
            let m = &p["metadata"];
            Some(Angabe {
                titel: m["project"]["title"].as_str().map(Into::into),
                projekt: modrinth_projekt(&m["project"]["id"], &m["version"]["id"])?,
                summen: vec![p["sha512"].as_str()?.into()],
                fingerabdruck: None,
            })
        })
        .collect()
}

/// Kopiert die Datenbank samt Protokoll und öffnet nur die Kopie. Unlesbares ist `None`.
fn kopie_oeffnen(
    wurzel: &Path,
    abbruch: &Abbruch,
) -> Ergebnis<Option<(tempfile::TempDir, Connection)>> {
    let dateien = ["app.db", "app.db-wal"].map(|n| wurzel.join(n));
    let stand = || -> Vec<Option<(u64, Option<SystemTime>)>> {
        let stand = |p| fs::metadata(p).ok().map(|m| (m.len(), m.modified().ok()));
        dateien.iter().map(stand).collect()
    };
    for _ in 0..3 {
        let vorher = stand();
        if vorher[0].is_none() {
            return Ok(None);
        }
        let Ok(ordner) = tempfile::tempdir() else {
            return Ok(None);
        };
        for (d, da) in dateien.iter().zip(&vorher) {
            let ziel = ordner.path().join(d.file_name().unwrap_or_default());
            if da.is_some() && !kopieren(d, &ziel, abbruch)? {
                return Ok(None);
            }
        }
        // Hat die App währenddessen geschrieben, passen die beiden Dateien nicht zusammen.
        if stand() != vorher {
            continue;
        }
        let db = Connection::open(ordner.path().join("app.db"));
        return Ok(db.ok().map(|db| (ordner, db)));
    }
    Ok(None)
}

fn kopieren(von: &Path, nach: &Path, abbruch: &Abbruch) -> Ergebnis<bool> {
    let (Ok(mut von), Ok(mut nach)) = (File::open(von), File::create(nach)) else {
        return Ok(false);
    };
    let mut puffer = vec![0; 1 << 20];
    loop {
        if abbruch.is_cancelled() {
            return Err(Fehler::Kern(salami_core::Fehler::Abgebrochen));
        }
        match von.read(&mut puffer) {
            Ok(0) => return Ok(true),
            Ok(n) if nach.write_all(&puffer[..n]).is_ok() => {}
            _ => return Ok(false),
        }
    }
}

/// Alle Zeilen; fehlt die Tabelle oder ist sie beschädigt, was lesbar ist.
fn tabelle(db: &Connection, name: &str) -> Vec<Zeile> {
    let lesen = |raus: &mut Vec<Zeile>| -> rusqlite::Result<()> {
        // Nur echte Tabellen: Eine Sicht könnte endlos rechnen.
        db.query_row(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1",
            [name],
            |_| Ok(()),
        )?;
        let mut abfrage = db.prepare(&format!("SELECT * FROM \"{name}\" LIMIT 10000"))?;
        let spalten: Vec<String> = abfrage
            .column_names()
            .iter()
            .map(|s| s.to_string())
            .collect();
        let mut zeilen = abfrage.query([])?;
        while let Some(z) = zeilen.next()? {
            let mut raus_zeile = Zeile::new();
            for (n, spalte) in spalten.iter().enumerate() {
                let wert = match z.get_ref(n)? {
                    ValueRef::Integer(i) => i.into(),
                    ValueRef::Real(f) => f.into(),
                    ValueRef::Text(t) => String::from_utf8_lossy(t).into(),
                    ValueRef::Null | ValueRef::Blob(_) => Value::Null,
                };
                raus_zeile.insert(spalte.to_lowercase(), wert);
            }
            raus.push(raus_zeile);
        }
        Ok(())
    };
    let mut raus = vec![];
    let _ = lesen(&mut raus);
    raus
}
