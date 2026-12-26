//! Kleiner Server, der beide Plattformen und ihre Downloads spielt.
#![allow(dead_code)]

use salami_core::datei::{sha1_hex, sha512_datei};
use salami_core::laden::Lader as Downloads;
use salami_core::{Abbruch, Ereignis, Ordner};
use salami_inhalte::{Adressen, Dienste};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{Cursor, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use zip::write::SimpleFileOptions;

#[derive(Clone)]
pub struct Antwort {
    pub status: u16,
    pub kopf: String,
    pub daten: Vec<u8>,
}

#[derive(Clone, Debug)]
pub struct Anfrage {
    /// Weg samt Fragen, bei POST mit `POST ` davor
    pub weg: String,
    pub kopf: String,
    pub inhalt: String,
}

type Antworten = Arc<Mutex<HashMap<String, Vec<Antwort>>>>;

pub struct Server {
    pub basis: String,
    antworten: Antworten,
    pub anfragen: Arc<Mutex<Vec<Anfrage>>>,
    pub ereignisse: Arc<Mutex<Vec<Ereignis>>>,
}

pub const SCHLUESSEL: &str = "geheim-123";

impl Server {
    pub async fn neu() -> Self {
        let horcher = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let basis = format!("http://{}", horcher.local_addr().unwrap());
        let antworten = Antworten::default();
        let anfragen: Arc<Mutex<Vec<Anfrage>>> = Default::default();
        let (a, f) = (antworten.clone(), anfragen.clone());
        tokio::spawn(async move {
            while let Ok((mut s, _)) = horcher.accept().await {
                let (a, f) = (a.clone(), f.clone());
                tokio::spawn(async move {
                    let mut kopf = vec![];
                    while !kopf.ends_with(b"\r\n\r\n") {
                        let Ok(b) = s.read_u8().await else { return };
                        kopf.push(b);
                    }
                    let kopf = String::from_utf8(kopf).unwrap();
                    let laenge = kopf
                        .to_lowercase()
                        .lines()
                        .find_map(|z| z.strip_prefix("content-length: ")?.parse().ok())
                        .unwrap_or(0);
                    let mut inhalt = vec![0; laenge];
                    s.read_exact(&mut inhalt).await.unwrap();
                    let mut erste = kopf.split(' ');
                    let art = erste.next().unwrap();
                    let weg = erste.next().unwrap();
                    let weg = if art == "GET" {
                        weg.to_owned()
                    } else {
                        format!("{art} {weg}")
                    };
                    let ohne_fragen = weg.split('?').next().unwrap().to_owned();
                    f.lock().unwrap().push(Anfrage {
                        weg: weg.clone(),
                        kopf,
                        inhalt: String::from_utf8(inhalt).unwrap(),
                    });
                    // Genauer Weg zuerst, sonst ohne Fragen; die letzte Antwort bleibt.
                    let antwort = {
                        let mut a = a.lock().unwrap();
                        let l = if a.contains_key(&weg) {
                            a.get_mut(&weg)
                        } else {
                            a.get_mut(&ohne_fragen)
                        };
                        match l {
                            Some(l) if l.len() > 1 => l.remove(0),
                            Some(l) => l[0].clone(),
                            None => Antwort {
                                status: 404,
                                kopf: String::new(),
                                daten: vec![],
                            },
                        }
                    };
                    let kopf = format!(
                        "HTTP/1.1 {} X\r\nContent-Length: {}\r\n{}Connection: close\r\n\r\n",
                        antwort.status,
                        antwort.daten.len(),
                        antwort.kopf
                    );
                    let _ = s
                        .write_all(&[kopf.into_bytes(), antwort.daten].concat())
                        .await;
                });
            }
        });
        Self {
            basis,
            antworten,
            anfragen,
            ereignisse: Default::default(),
        }
    }

    pub fn legen(&self, weg: &str, antworten: Vec<Antwort>) {
        self.antworten.lock().unwrap().insert(weg.into(), antworten);
    }
    pub fn json(&self, weg: &str, j: Value) {
        self.datei(weg, j.to_string().as_bytes());
    }
    pub fn datei(&self, weg: &str, daten: &[u8]) {
        self.legen(weg, vec![gut(daten)]);
    }
    pub fn gefragt(&self, teil: &str) -> Vec<Anfrage> {
        let a = self.anfragen.lock().unwrap();
        a.iter().filter(|a| a.weg.contains(teil)).cloned().collect()
    }

    pub fn dienste(&self, ordner: &Path, schluessel: bool) -> Dienste {
        self.dienste_mit(ordner, schluessel, Abbruch::new())
    }
    pub fn dienste_mit(&self, ordner: &Path, schluessel: bool, abbruch: Abbruch) -> Dienste {
        let o = Ordner::neu(ordner).unwrap();
        let e = self.ereignisse.clone();
        let mut l =
            Downloads::neu(&o, Arc::new(move |x| e.lock().unwrap().push(x)), abbruch).unwrap();
        l.pause = Duration::from_millis(5);
        let a = Adressen {
            modrinth: format!("{}/mr", self.basis),
            curseforge: format!("{}/cf", self.basis),
            curseforge_schluessel: schluessel.then(|| SCHLUESSEL.into()),
            pack_rechner: vec!["127.0.0.1".into()],
        };
        Dienste::neu(&o, &a, l).unwrap()
    }

    /// Modrinth-Version samt Datei zum Laden.
    pub fn mr_version(
        &self,
        projekt: &str,
        id: &str,
        art: &str,
        datei: &str,
        inhalt: &[u8],
        braucht: Value,
    ) -> Value {
        let weg = format!("/lade/{id}/{datei}");
        self.datei(&weg, inhalt);
        let endung_mod = datei.ends_with(".jar");
        let v = json!({
            "id": id, "project_id": projekt, "name": id, "version_number": id, "version_type": art,
            "game_versions": ["1.21.11"], "loaders": [if endung_mod { "fabric" } else { "minecraft" }],
            // Kennungen enden auf eine Ziffer: höher heißt neuer.
            "date_published": format!("2026-01-0{}T00:00:00Z", id.chars().last().unwrap()),
            "files": [{"hashes": {"sha1": sha1_hex(inhalt), "sha512": sha512(inhalt)},
                "url": format!("{}{weg}", self.basis), "filename": datei, "primary": true, "size": inhalt.len()}],
            "dependencies": braucht,
        });
        self.json(&format!("/mr/versions?ids=%5B%22{id}%22%5D"), json!([v]));
        v
    }
}

pub fn gut(daten: &[u8]) -> Antwort {
    Antwort {
        status: 200,
        kopf: String::new(),
        daten: daten.to_vec(),
    }
}
pub fn status(status: u16, kopf: &str) -> Antwort {
    Antwort {
        status,
        kopf: kopf.into(),
        daten: vec![],
    }
}

pub fn sha512(daten: &[u8]) -> String {
    let d = tempfile::NamedTempFile::new().unwrap();
    std::fs::write(d.path(), daten).unwrap();
    sha512_datei(d.path()).unwrap()
}

pub fn mr_projekt(id: &str, titel: &str, typ: &str) -> Value {
    json!({"id": id, "slug": titel.to_lowercase(), "project_type": typ, "title": titel, "description": "", "game_versions": ["1.21.11"], "versions": ["x1"]})
}

pub fn cf_datei(mod_id: u64, id: u64, name: &str, inhalt: &[u8], url: Option<String>) -> Value {
    json!({"id": id, "modId": mod_id, "displayName": name, "fileName": name, "releaseType": 1,
        "hashes": [{"value": "ab", "algo": 2}, {"value": sha1_hex(inhalt).to_uppercase(), "algo": 1}],
        "fileDate": format!("2026-01-01T00:00:0{}Z", id % 10), "fileLength": inhalt.len(), "downloadUrl": url,
        "gameVersions": ["1.21.11", "Fabric", "Client"], "dependencies": [], "fileFingerprint": 1})
}

pub fn cf_mod(id: u64, name: &str, klasse: u32) -> Value {
    json!({"id": id, "name": name, "classId": klasse, "downloadCount": 5.0,
        "links": {"websiteUrl": format!("https://www.curseforge.com/minecraft/mc-mods/{name}")}})
}

pub fn zip(dateien: &[(&str, &[u8])]) -> Vec<u8> {
    let mut z = zip::ZipWriter::new(Cursor::new(vec![]));
    for (name, inhalt) in dateien {
        z.start_file(*name, SimpleFileOptions::default()).unwrap();
        z.write_all(inhalt).unwrap();
    }
    z.finish().unwrap().into_inner()
}

pub fn mod_jar(id: &str, version: &str) -> Vec<u8> {
    let j = json!({"schemaVersion": 1, "id": id, "version": version}).to_string();
    zip(&[("fabric.mod.json", j.as_bytes())])
}

/// Alle Dateien samt verborgenen Resten, relativ und sortiert.
pub fn baum(ordner: &Path) -> Vec<String> {
    fn rein(o: &Path, wurzel: &Path, l: &mut Vec<String>) {
        for e in std::fs::read_dir(o).into_iter().flatten().flatten() {
            if e.path().is_dir() {
                rein(&e.path(), wurzel, l);
            } else {
                let p = e.path();
                let p = p.strip_prefix(wurzel).unwrap().to_str().unwrap();
                l.push(p.replace('\\', "/"));
            }
        }
    }
    let mut l = vec![];
    rein(ordner, ordner, &mut l);
    l.sort();
    l
}
