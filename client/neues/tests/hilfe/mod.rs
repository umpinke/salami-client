//! Eigener kleiner Webserver und eigene Schlüssel. Nichts hier spricht mit echten Servern.
#![allow(dead_code)]

use base64::{engine::general_purpose::STANDARD, Engine};
use ring::signature::{Ed25519KeyPair, KeyPair};
use salami_neues::{Adressen, Netz};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Cursor, Write};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

pub const STILLE: Duration = Duration::from_millis(600);

#[derive(Clone)]
pub enum Antwort {
    Gut(Vec<u8>),
    Fehler(u16),
    /// Nimmt an und sagt nie etwas
    Haengt,
    /// Schickt die Hälfte und schweigt
    HalbHaengt(Vec<u8>),
    /// Schickt die Hälfte und legt auf
    HalbWeg(Vec<u8>),
    /// Schickt in kleinen Stücken mit Pausen
    Langsam(Vec<u8>, Duration),
}

pub struct Server {
    pub basis: String,
    wege: Arc<Mutex<HashMap<String, Antwort>>>,
    fragen: Arc<Mutex<Vec<String>>>,
}

impl Server {
    pub async fn neu() -> Self {
        let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let s = Self {
            basis: format!("http://{}", l.local_addr().unwrap()),
            wege: Default::default(),
            fragen: Default::default(),
        };
        let (wege, fragen) = (s.wege.clone(), s.fragen.clone());
        tokio::spawn(async move {
            while let Ok((mut c, _)) = l.accept().await {
                let (wege, fragen) = (wege.clone(), fragen.clone());
                tokio::spawn(async move {
                    let mut kopf = vec![];
                    while !kopf.ends_with(b"\r\n\r\n") {
                        let Ok(b) = c.read_u8().await else { return };
                        kopf.push(b);
                    }
                    let kopf = String::from_utf8_lossy(&kopf).into_owned();
                    let weg = kopf.split(' ').nth(1).unwrap_or_default().to_owned();
                    fragen.lock().unwrap().push(weg.clone());
                    let a = wege.lock().unwrap().get(&weg).cloned();
                    let _ = antworten(&mut c, a.unwrap_or(Antwort::Fehler(404))).await;
                });
            }
        });
        s
    }

    pub fn legen(&self, weg: &str, a: Antwort) {
        self.wege.lock().unwrap().insert(weg.into(), a);
    }

    pub fn fragen(&self) -> Vec<String> {
        self.fragen.lock().unwrap().clone()
    }

    pub fn gefragt(&self, weg: &str) -> usize {
        self.fragen().iter().filter(|f| *f == weg).count()
    }
}

async fn antworten(c: &mut tokio::net::TcpStream, a: Antwort) -> std::io::Result<()> {
    let kopf = |status: u16, n: usize| {
        format!("HTTP/1.1 {status} X\r\ncontent-length: {n}\r\nconnection: close\r\n\r\n")
    };
    let ewig = tokio::time::sleep(Duration::from_secs(600));
    match a {
        Antwort::Gut(d) => {
            c.write_all(kopf(200, d.len()).as_bytes()).await?;
            c.write_all(&d).await?;
        }
        Antwort::Fehler(s) => c.write_all(kopf(s, 0).as_bytes()).await?,
        Antwort::Haengt => ewig.await,
        Antwort::HalbHaengt(d) => {
            c.write_all(kopf(200, d.len()).as_bytes()).await?;
            c.write_all(&d[..d.len() / 2]).await?;
            c.flush().await?;
            ewig.await;
        }
        Antwort::HalbWeg(d) => {
            c.write_all(kopf(200, d.len()).as_bytes()).await?;
            c.write_all(&d[..d.len() / 2]).await?;
        }
        Antwort::Langsam(d, pause) => {
            c.write_all(kopf(200, d.len()).as_bytes()).await?;
            for s in d.chunks(d.len().div_ceil(10)) {
                c.write_all(s).await?;
                c.flush().await?;
                tokio::time::sleep(pause).await;
            }
        }
    }
    c.shutdown().await
}

pub fn netz() -> Netz {
    Netz::neu(STILLE)
}

/// Im Test erzeugte Schlüssel für Launcher und Mod-Liste
pub struct Schluessel {
    paket: minisign::KeyPair,
    liste: Ed25519KeyPair,
}

impl Schluessel {
    pub fn neu() -> Self {
        let zufall = ring::rand::SystemRandom::new();
        let p = Ed25519KeyPair::generate_pkcs8(&zufall).unwrap();
        Self {
            paket: minisign::KeyPair::generate_unencrypted_keypair(minisign::KeyAlgorithm::Ed25519)
                .unwrap(),
            liste: Ed25519KeyPair::from_pkcs8(p.as_ref()).unwrap(),
        }
    }

    pub fn adressen(&self, basis: &str) -> Adressen {
        let offen = self.paket.pk.to_box().unwrap().to_string();
        Adressen {
            github: basis.into(),
            capes: format!("{basis}/capes"),
            update_schluessel: STANDARD.encode(offen),
            mod_schluessel: STANDARD.encode(self.liste.public_key()),
        }
    }

    pub fn paket(&self, daten: &[u8], kommentar: &str) -> String {
        let s = minisign::sign(
            Some(&self.paket.pk),
            &self.paket.sk,
            Cursor::new(daten),
            Some(kommentar),
            None,
        );
        STANDARD.encode(s.unwrap().to_string())
    }

    pub fn liste(&self, inhalt: &serde_json::Value) -> Vec<u8> {
        let payload = inhalt.to_string();
        let daten = format!("salami-mod-manifest-v1\n{payload}");
        let s = STANDARD.encode(self.liste.sign(daten.as_bytes()));
        serde_json::json!({"payload": payload, "signature": s})
            .to_string()
            .into_bytes()
    }
}

pub fn sha256(d: &[u8]) -> String {
    Sha256::digest(d)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

pub fn mod_jar(version: &str) -> Vec<u8> {
    let mut z = zip::ZipWriter::new(Cursor::new(vec![]));
    let o = zip::write::SimpleFileOptions::default();
    z.start_file("fabric.mod.json", o).unwrap();
    let j = serde_json::json!({"schemaVersion": 1, "id": "salami", "version": version});
    z.write_all(j.to_string().as_bytes()).unwrap();
    z.finish().unwrap().into_inner()
}
