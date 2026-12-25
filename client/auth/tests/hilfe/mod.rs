//! Nachgebaute Dienste auf 127.0.0.1. Alle Konten und Token sind erfunden.
#![allow(dead_code)]

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use salami_auth::*;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, VecDeque};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;
use url::Url;
use uuid::Uuid;
use zeroize::Zeroizing;

pub const CLIENT_ID: &str = "11111111-2222-3333-4444-555555555555";
pub const ID: &str = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
pub const TAG: i64 = 86_400;

/// Alle Token, die der Nachbau ausgibt; sie dürfen nirgends sichtbar werden.
pub const GEHEIMNISSE: [&str; 7] = [
    "CODE-geheim",
    "MSZUGRIFF-geheim",
    "ERNEUERUNG-geheim",
    "XBL-geheim",
    "XSTS-geheim",
    "UHS-geheim",
    "MCTOKEN-geheim",
];

#[derive(Clone)]
pub enum Antwort {
    Json(u16, Value),
    Roh(u16, &'static str, &'static str),
    Warten(Duration),
}

pub struct Anfrage {
    pub pfad: String,
    pub kopf: String,
    pub inhalt: String,
}

#[derive(Default)]
struct Zustand {
    fest: HashMap<String, Antwort>,
    folge: HashMap<String, VecDeque<Antwort>>,
    anfragen: Vec<Anfrage>,
    probe: Option<String>,
}

#[derive(Clone)]
pub struct Nachbau {
    pub url: Url,
    zustand: Arc<Mutex<Zustand>>,
}

impl Nachbau {
    pub fn neu() -> Self {
        let horcher = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = Url::parse(&format!("http://{}", horcher.local_addr().unwrap())).unwrap();
        let zustand = Arc::new(Mutex::new(Zustand::default()));
        let n = Self {
            url,
            zustand: zustand.clone(),
        };
        n.setze("/token", token_antwort("ERNEUERUNG-geheim-1"));
        n.setze("/xbox", xbox_antwort("XBL-geheim"));
        n.setze("/xsts", xbox_antwort("XSTS-geheim"));
        n.setze("/minecraft", mc_antwort("MCTOKEN-geheim-1", TAG));
        n.setze(
            "/besitz",
            besitz_antwort(&["product_minecraft", "game_minecraft"]),
        );
        n.setze("/profil", profil_antwort(ID, "Testspieler"));
        std::thread::spawn(move || {
            for strom in horcher.incoming().flatten() {
                let zustand = zustand.clone();
                std::thread::spawn(move || bedienen(strom, &zustand));
            }
        });
        n
    }

    pub fn setze(&self, pfad: &str, a: Antwort) {
        self.zustand.lock().unwrap().fest.insert(pfad.into(), a);
    }
    /// Einmalige Antworten vor der festen.
    pub fn zuerst(&self, pfad: &str, a: Vec<Antwort>) {
        self.zustand
            .lock()
            .unwrap()
            .folge
            .insert(pfad.into(), a.into());
    }
    pub fn anzahl(&self, pfad: &str) -> usize {
        let z = self.zustand.lock().unwrap();
        z.anfragen.iter().filter(|a| a.pfad == pfad).count()
    }
    pub fn letzte<T>(&self, pfad: &str, f: impl Fn(&Anfrage) -> T) -> T {
        let z = self.zustand.lock().unwrap();
        f(z.anfragen.iter().rfind(|a| a.pfad == pfad).unwrap())
    }
    pub fn merke_probe(&self, probe: String) {
        self.zustand.lock().unwrap().probe = Some(probe);
    }

    pub fn adressen(&self) -> Adressen {
        let u = |p: &str| self.url.join(p).unwrap();
        Adressen {
            anmeldeseite: u("/anmeldeseite"),
            token: u("/token"),
            xbox: u("/xbox"),
            xsts: u("/xsts"),
            minecraft: u("/minecraft"),
            besitz: u("/besitz"),
            profil: u("/profil"),
            proben: vec![self.url.clone()],
        }
    }

    /// Reichlich Zeit: Auf einem ausgelasteten Rechner braucht auch der Nachbau mal eine Sekunde.
    pub fn einstellungen(&self) -> Einstellungen {
        let mut e = Einstellungen::neu(Some(CLIENT_ID));
        e.adressen = self.adressen();
        e.zeiten = Zeiten {
            gesamt: Duration::from_secs(60),
            je_anfrage: Duration::from_secs(30),
            erste_pause: Duration::from_millis(20),
            probe: Duration::from_secs(10),
        };
        e.ablauf = Duration::from_secs(60);
        e
    }

    /// Für Störungen, die nicht aufhören: Hier ist erst am Ende der Frist Schluss.
    /// Die Pausen (20 ms, 40 ms, …) legen den letzten Versuch in die Mitte der Frist,
    /// damit er auch auf einem ausgelasteten Rechner noch eine Antwort bekommt.
    pub fn knapp(&self) -> Einstellungen {
        let mut e = self.einstellungen();
        e.zeiten.gesamt = Duration::from_secs(5);
        e.zeiten.je_anfrage = Duration::from_secs(5);
        e
    }
}

fn bedienen(mut strom: TcpStream, zustand: &Mutex<Zustand>) {
    let mut daten = Vec::new();
    let mut stueck = [0; 4096];
    let (kopf, inhalt) = loop {
        let Ok(n) = strom.read(&mut stueck) else {
            return;
        };
        if n == 0 {
            return;
        }
        daten.extend_from_slice(&stueck[..n]);
        let text = String::from_utf8_lossy(&daten).into_owned();
        if let Some((kopf, inhalt)) = text.split_once("\r\n\r\n") {
            let laenge = kopf
                .lines()
                .filter_map(|z| z.split_once(": "))
                .find(|(n, _)| n.eq_ignore_ascii_case("content-length"))
                .map_or(0, |(_, l)| l.parse().unwrap());
            if inhalt.len() >= laenge {
                break (kopf.to_owned(), inhalt.to_owned());
            }
        }
    };
    let pfad = kopf.split(' ').nth(1).unwrap().to_owned();
    let antwort = {
        let mut z = zustand.lock().unwrap();
        // Der Nachbau prüft PKCE so wie Microsoft.
        let pkce_falsch = pfad == "/token"
            && inhalt.contains("grant_type=authorization_code")
            && feld(&inhalt, "code_verifier").map(|v| URL_SAFE_NO_PAD.encode(Sha256::digest(v)))
                != z.probe;
        z.anfragen.push(Anfrage {
            pfad: pfad.clone(),
            kopf,
            inhalt,
        });
        if pkce_falsch {
            Antwort::Json(400, json!({"error": "invalid_grant"}))
        } else {
            z.folge
                .get_mut(&pfad)
                .and_then(VecDeque::pop_front)
                .or_else(|| z.fest.get(&pfad).cloned())
                .unwrap_or(Antwort::Json(404, json!({})))
        }
    };
    let (status, zusatz, text) = match antwort {
        Antwort::Json(s, j) => (s, "Content-Type: application/json\r\n", j.to_string()),
        Antwort::Roh(s, k, t) => (s, k, t.to_owned()),
        Antwort::Warten(d) => return std::thread::sleep(d),
    };
    let _ = write!(
        strom,
        "HTTP/1.1 {status} X\r\n{zusatz}Content-Length: {}\r\nConnection: close\r\n\r\n{text}",
        text.len()
    );
}

pub fn feld(formular: &str, name: &str) -> Option<String> {
    url::form_urlencoded::parse(formular.as_bytes())
        .find(|(n, _)| n == name)
        .map(|(_, w)| w.into_owned())
}

pub fn token_antwort(erneuerung: &str) -> Antwort {
    Antwort::Json(
        200,
        json!({"token_type": "Bearer", "expires_in": 3600, "access_token": "MSZUGRIFF-geheim", "refresh_token": erneuerung}),
    )
}
pub fn xbox_antwort(token: &str) -> Antwort {
    Antwort::Json(
        200,
        json!({"Token": token, "DisplayClaims": {"xui": [{"uhs": "UHS-geheim"}]}}),
    )
}
pub fn mc_antwort(token: &str, dauer: i64) -> Antwort {
    Antwort::Json(
        200,
        json!({"username": "nicht-die-uuid", "access_token": token, "token_type": "Bearer", "expires_in": dauer}),
    )
}
pub fn besitz_antwort(namen: &[&str]) -> Antwort {
    let liste: Vec<Value> = namen.iter().map(|n| json!({"name": n})).collect();
    Antwort::Json(200, json!({ "items": liste }))
}
pub fn profil_antwort(id: &str, name: &str) -> Antwort {
    Antwort::Json(200, json!({"id": id.replace('-', ""), "name": name}))
}

/// Eigener leerer Ordner je Test.
pub struct Ordner(pub PathBuf);
impl Ordner {
    pub fn neu() -> Self {
        let p = std::env::temp_dir().join(format!(
            "salami-auth-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p).unwrap();
        Self(p)
    }
    pub fn datei(&self) -> PathBuf {
        self.0.join("konten.json")
    }
    pub fn unlesbare(&self) -> usize {
        std::fs::read_dir(&self.0)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().contains(".unlesbar-"))
            .count()
    }
}
impl Drop for Ordner {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// Ohne Verschlüsselung, damit Tests hineinsehen können.
pub struct Offen;
impl Schutz for Offen {
    fn verschliessen(&self, k: &[u8]) -> Ergebnis<Huelle> {
        Ok(Huelle {
            art: "offen".into(),
            daten: String::from_utf8(k.to_vec()).unwrap(),
            ..Default::default()
        })
    }
    fn oeffnen(&self, h: &Huelle) -> Ergebnis<Zeroizing<Vec<u8>>> {
        Ok(Zeroizing::new(h.daten.clone().into_bytes()))
    }
}

pub fn verwaltung(ordner: &Ordner, n: &Nachbau) -> Kontenverwaltung {
    Kontenverwaltung::neu(&ordner.0, Box::new(Offen), n.einstellungen())
}

/// Dieselben Konten, aber mit kurzer Frist
pub fn verwaltung_knapp(ordner: &Ordner, n: &Nachbau) -> Kontenverwaltung {
    Kontenverwaltung::neu(&ordner.0, Box::new(Offen), n.knapp())
}

/// Schickt eine GET-Anfrage und liefert die ganze Antwort.
pub fn abrufen(verbinden: &str, ziel: &str, host: &str) -> String {
    let mut s = TcpStream::connect(verbinden).unwrap();
    write!(s, "GET {ziel} HTTP/1.1\r\nHost: {host}\r\n\r\n").unwrap();
    let mut t = String::new();
    let _ = s.read_to_string(&mut t);
    t
}

pub struct Browseranfrage {
    pub port: u16,
    pub state: String,
    pub felder: HashMap<String, String>,
}

pub fn browseranfrage(adresse: &str) -> Browseranfrage {
    let url = Url::parse(adresse).unwrap();
    let felder: HashMap<String, String> = url.query_pairs().into_owned().collect();
    Browseranfrage {
        port: Url::parse(&felder["redirect_uri"]).unwrap().port().unwrap(),
        state: felder["state"].clone(),
        felder,
    }
}

/// Meldet sich an; der „Browser“ ruft `spieler` in einem eigenen Faden auf. Liefert auch dessen Ergebnis.
pub fn anmelden_mit<T: Send + 'static>(
    v: &Kontenverwaltung,
    n: &Nachbau,
    spieler: impl Fn(Browseranfrage) -> T + Send + Sync + 'static,
) -> (Ergebnis<KontoAnsicht>, Option<T>) {
    let (tx, rx) = mpsc::channel();
    let spieler = Arc::new(spieler);
    let n = n.clone();
    let tx = Mutex::new(tx);
    let browser = move |adresse: &str| {
        let a = browseranfrage(adresse);
        n.merke_probe(a.felder["code_challenge"].clone());
        let (tx, spieler) = (tx.lock().unwrap().clone(), spieler.clone());
        std::thread::spawn(move || tx.send(spieler(a)));
        Ok(())
    };
    let ergebnis = v.anmelden(&Anmeldeauftrag {
        sprache: Sprache::Deutsch,
        browser: &browser,
        abbruch: Abbruch::neu(),
        fortschritt: &|_| {},
    });
    // Ging nie ein Browser auf, ist damit der letzte Sender weg und niemand wartet.
    drop(browser);
    let gesehen = rx.recv_timeout(Duration::from_secs(60)).ok();
    (ergebnis, gesehen)
}

/// Der Spieler stimmt zu; liefert die Seite, die er danach sieht.
pub fn zustimmen(a: Browseranfrage) -> String {
    abrufen(
        &format!("127.0.0.1:{}", a.port),
        &format!("/?code=CODE-geheim&state={}", a.state),
        &format!("localhost:{}", a.port),
    )
}

pub fn anmelden(v: &Kontenverwaltung, n: &Nachbau) -> Ergebnis<KontoAnsicht> {
    anmelden_mit(v, n, zustimmen).0
}

pub fn id(text: &str) -> Uuid {
    Uuid::parse_str(text).unwrap()
}

/// Port, auf dem niemand horcht.
pub fn toter_port() -> Url {
    let h = TcpListener::bind("127.0.0.1:0").unwrap();
    Url::parse(&format!("http://{}", h.local_addr().unwrap())).unwrap()
}

pub fn ohne_geheimnisse(text: &str) {
    for g in GEHEIMNISSE {
        assert!(!text.contains(g), "{g} sichtbar in: {text}");
    }
}
