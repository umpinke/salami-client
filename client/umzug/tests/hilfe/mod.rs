#![allow(dead_code)]

use salami_core::datei::{sha1_hex, sha512_datei};
use salami_core::laden::Lader as Downloads;
use salami_core::{Abbruch, Ordner};
use salami_daten::{Daten, Datenordner};
use salami_inhalte::{Adressen, Dienste};
use salami_umzug::*;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs;
use std::io::{Cursor, Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, SystemTime};
use zip::write::SimpleFileOptions;

pub struct Welt {
    pub ordner: tempfile::TempDir,
    pub daten: Arc<Daten>,
    pub dienste: Dienste,
}

impl Welt {
    /// Ohne Netz: Alle Anfragen scheitern sofort.
    pub fn neu() -> Self {
        Self::mit("http://127.0.0.1:1", None)
    }

    pub fn mit(basis: &str, schluessel: Option<&str>) -> Self {
        let ordner = tempfile::tempdir().unwrap();
        let wurzel = ordner.path().join("salami");
        let daten = Daten::oeffnen(Datenordner::neu(&wurzel, None).unwrap()).unwrap();
        let o = Ordner::neu(&wurzel).unwrap();
        let mut l = Downloads::neu(&o, Arc::new(|_| {}), Abbruch::new()).unwrap();
        l.pause = Duration::from_millis(1);
        let a = Adressen {
            modrinth: format!("{basis}/mr"),
            curseforge: format!("{basis}/cf"),
            curseforge_schluessel: schluessel.map(Into::into),
            pack_rechner: vec![],
        };
        Self {
            daten: Arc::new(daten),
            dienste: Dienste::neu(&o, &a, l).unwrap(),
            ordner,
        }
    }

    pub fn alt(&self, pfad: &str) -> PathBuf {
        self.ordner.path().join("alt").join(pfad)
    }

    pub fn legen(&self, pfad: &str, inhalt: impl AsRef<[u8]>) {
        legen(&self.alt(pfad), inhalt);
    }

    pub fn suchen(&self, pfad: &str) -> Vec<Instanz> {
        suchen_in(&self.alt(pfad), &Abbruch::new()).unwrap()
    }

    pub fn vorschau(&self, i: &Instanz) -> Vorschau {
        vorschau(&self.daten, i, &Abbruch::new()).unwrap()
    }

    pub async fn importieren(&self, i: &Instanz, a: &Auswahl) -> Ergebnis<Import> {
        let still: Melder = Arc::new(|_| {});
        importieren(&self.daten, &self.dienste, i, a, still, &Abbruch::new()).await
    }

    pub fn neu_ordner(&self, i: &Import) -> PathBuf {
        self.daten.ordner.spielordner(&i.profil).unwrap()
    }

    /// Weder Profil noch angefangener Ordner sind übrig.
    pub fn nichts_uebrig(&self) {
        assert!(self.daten.profile().unwrap().profile.is_empty());
        let rest: Vec<_> = fs::read_dir(&self.daten.ordner.profile)
            .into_iter()
            .flatten()
            .map(|e| e.unwrap().file_name())
            .filter(|n| n != ".papierkorb")
            .collect();
        assert!(rest.is_empty(), "{rest:?}");
    }
}

pub fn alles() -> Auswahl {
    Auswahl {
        bereiche: Bereich::ALLE.to_vec(),
        ..Default::default()
    }
}

pub fn legen(pfad: &Path, inhalt: impl AsRef<[u8]>) {
    fs::create_dir_all(pfad.parent().unwrap()).unwrap();
    fs::write(pfad, inhalt).unwrap();
}

/// Pfad → Art, Änderungszeit und Prüfsumme (bei Verknüpfungen das Ziel)
pub fn abdruck(ordner: &Path) -> BTreeMap<PathBuf, (SystemTime, String)> {
    let mut l = BTreeMap::new();
    let mut offen = vec![ordner.to_owned()];
    while let Some(p) = offen.pop() {
        let m = fs::symlink_metadata(&p).unwrap();
        let was = if m.is_dir() {
            offen.extend(fs::read_dir(&p).unwrap().map(|e| e.unwrap().path()));
            "Ordner".into()
        } else if m.is_symlink() {
            fs::read_link(&p).unwrap().display().to_string()
        } else {
            sha512_datei(&p).unwrap()
        };
        l.insert(p, (m.modified().unwrap(), was));
    }
    l
}

/// Fabric-Mod mit Kennung und Name.
pub fn mod_jar(id: &str) -> Vec<u8> {
    let mut z = zip::ZipWriter::new(Cursor::new(vec![]));
    z.start_file("fabric.mod.json", SimpleFileOptions::default())
        .unwrap();
    let j = json!({"id": id, "name": format!("Mod {id}"), "version": "1.0"});
    z.write_all(j.to_string().as_bytes()).unwrap();
    z.finish().unwrap().into_inner()
}

pub fn sha512(daten: &[u8]) -> String {
    let d = tempfile::NamedTempFile::new().unwrap();
    fs::write(d.path(), daten).unwrap();
    sha512_datei(d.path()).unwrap()
}

/// Version, wie Modrinth sie auf `version_files` nennt.
pub fn mr_antwort(projekt: &str, version: &str, datei: &str, inhalt: &[u8]) -> Value {
    json!({ sha1_hex(inhalt): {
        "id": version, "project_id": projekt, "version_number": "9.9", "version_type": "release",
        "game_versions": ["1.20"], "loaders": ["forge", "fabric"],
        "files": [{"hashes": {"sha1": sha1_hex(inhalt), "sha512": sha512(inhalt)},
            "url": "https://cdn.modrinth.com/x.jar", "filename": datei, "primary": true, "size": inhalt.len()}],
    }})
}

/// Beantwortet jede Anfrage, deren Weg so anfängt; `None` antwortet nie.
pub fn server(antworten: Vec<(&'static str, Option<Value>)>) -> String {
    let horcher = TcpListener::bind("127.0.0.1:0").unwrap();
    let basis = format!("http://{}", horcher.local_addr().unwrap());
    std::thread::spawn(move || {
        let mut offen = vec![];
        for s in horcher.incoming() {
            let mut s = s.unwrap();
            let mut kopf = vec![];
            let mut b = [0];
            while !kopf.ends_with(b"\r\n\r\n") && s.read(&mut b).is_ok_and(|n| n > 0) {
                kopf.push(b[0]);
            }
            let kopf = String::from_utf8_lossy(&kopf).to_lowercase();
            let laenge = kopf
                .lines()
                .find_map(|z| z.strip_prefix("content-length: ")?.parse().ok());
            let mut inhalt = vec![0; laenge.unwrap_or(0)];
            let _ = s.read_exact(&mut inhalt);
            let weg = kopf.split(' ').nth(1).unwrap_or_default();
            let (status, daten) = match antworten.iter().find(|(w, _)| weg.starts_with(w)) {
                Some((_, None)) => {
                    offen.push(s);
                    continue;
                }
                Some((_, Some(j))) => (200, j.to_string()),
                None => (404, String::new()),
            };
            let laenge = daten.len();
            let _ = write!(
                s,
                "HTTP/1.1 {status} X\r\nContent-Length: {laenge}\r\nConnection: close\r\n\r\n{daten}"
            );
        }
    });
    basis
}
