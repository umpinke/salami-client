//! Startet je Test einen eigenen Prüfstand (`werkzeug/dienste.mjs`) mit leeren Servern auf 127.0.0.1.

use salami_auth::{Geheim, Passwortschutz, Schutz};
use salami_dienste::app::Screenshot;
use salami_dienste::clips::Clip;
use salami_dienste::spielzeit::Sitzung;
use salami_dienste::{
    Adressen, Aktiv, AlteHuellen, Aufbau, Ausweis, Code, Ereignis, Ergebnis, Salami, Umfeld,
};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tempfile::TempDir;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::{Semaphore, SemaphorePermit};
use uuid::Uuid;

/// Ein Prüfstand sind fünf Node-Prozesse.
static PLATZ: Semaphore = Semaphore::const_new(3);

/// Der App-Server braucht Node 24; auf dem Rechner kann ein älteres im PATH stehen.
fn node() -> PathBuf {
    if let Some(n) = std::env::var_os("SALAMI_NODE") {
        return n.into();
    }
    let ordner = PathBuf::from(std::env::var_os("HOME").unwrap()).join(".nvm/versions/node");
    let mut l: Vec<(u32, PathBuf)> = std::fs::read_dir(ordner)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            let haupt = name.strip_prefix('v')?.split('.').next()?.parse().ok()?;
            Some((haupt, e.path().join("bin/node")))
        })
        .collect();
    l.sort();
    l.pop().map_or_else(|| "node".into(), |(_, p)| p)
}

pub struct Pruefstand {
    pub dienste: String,
    mojang: String,
    steuer: String,
    http: reqwest::Client,
    _prozess: Child,
    _platz: SemaphorePermit<'static>,
}

impl Pruefstand {
    pub async fn neu() -> Self {
        let platz = PLATZ.acquire().await.unwrap();
        let skript = Path::new(env!("CARGO_MANIFEST_DIR")).join("../werkzeug/dienste.mjs");
        let mut p = Command::new(node())
            .arg(skript)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            // Endet die Eingabe, räumt der Prüfstand auf; das gilt auch, wenn der Test abstürzt.
            .spawn()
            .expect("Node 24 fehlt (SALAMI_NODE)");
        let mut zeile = String::new();
        let aus = p.stdout.take().unwrap();
        BufReader::new(aus).read_line(&mut zeile).await.unwrap();
        let v: Value = serde_json::from_str(&zeile).expect("Prüfstand startet nicht");
        let t = |n: &str| v[n].as_str().unwrap().to_owned();
        Self {
            dienste: t("dienste"),
            mojang: t("mojang"),
            steuer: t("steuer"),
            http: reqwest::Client::new(),
            _prozess: p,
            _platz: platz,
        }
    }

    pub async fn steuern(&self, was: &str, inhalt: Value) -> Value {
        let r = self.http.post(format!("{}/{was}", self.steuer));
        let a = r.body(inhalt.to_string()).send().await.unwrap();
        let (gut, text) = (a.status().is_success(), a.text().await.unwrap());
        assert!(gut, "steuer/{was}: {text}");
        serde_json::from_str(&text).unwrap_or(Value::Null)
    }

    pub async fn stoeren(&self, inhalt: Value) {
        self.steuern("stoerung", inhalt).await;
    }

    /// Alle Wege seit dem letzten Leeren, als „METHODE weg“
    pub async fn anfragen(&self) -> Vec<String> {
        let a = self.http.get(format!("{}/protokoll?leeren=1", self.steuer));
        let v: Value =
            serde_json::from_str(&a.send().await.unwrap().text().await.unwrap()).unwrap();
        let l = v["anfragen"].as_array().unwrap();
        let t = |a: &Value, n: &str| a[n].as_str().unwrap().to_owned();
        l.iter()
            .map(|a| format!("{} {}", t(a, "methode"), t(a, "weg")))
            .collect()
    }

    pub fn adressen(&self) -> Adressen {
        Adressen {
            dienste: self.dienste.clone(),
            mojang: self.mojang.clone(),
        }
    }
}

pub fn uuid(name: &str) -> Uuid {
    let mut b = [7; 16];
    for (n, z) in name.bytes().take(16).enumerate() {
        b[n] = z;
    }
    uuid::Builder::from_random_bytes(b).into_uuid()
}

/// Konten des Launchers. Das Minecraft-Token heißt `pruef-<Name>` und darf nirgends auftauchen.
#[derive(Default)]
pub struct Konten {
    pub aktiv: Mutex<Option<Aktiv>>,
    pub namen: Mutex<HashMap<Uuid, String>>,
    pub gefragt: AtomicU32,
    pub abgelaufen: AtomicBool,
}

impl Ausweis for Konten {
    fn aktiv(&self) -> Ergebnis<Option<Aktiv>> {
        Ok(self.aktiv.lock().unwrap().clone())
    }

    fn beitritt(&self, spieler: Uuid) -> Ergebnis<(String, Geheim)> {
        self.gefragt.fetch_add(1, Ordering::SeqCst);
        if self.abgelaufen.load(Ordering::SeqCst) {
            return Err(Code::NeuanmeldungNoetig.into());
        }
        let name = self.namen.lock().unwrap()[&spieler].clone();
        let token = Geheim::neu(format!("pruef-{name}"));
        Ok((name, token))
    }
}

#[derive(Default)]
pub struct Drumherum {
    pub abgleich: AtomicBool,
    pub startet: AtomicBool,
    pub laufende: Mutex<Vec<Sitzung>>,
    pub bilder: Mutex<Vec<Screenshot>>,
    pub clips: Mutex<Option<Vec<Clip>>>,
}

impl Umfeld for Drumherum {
    fn abgleich_an(&self) -> bool {
        self.abgleich.load(Ordering::SeqCst)
    }
    fn laufende(&self) -> Vec<Sitzung> {
        self.laufende.lock().unwrap().clone()
    }
    fn startet(&self) -> bool {
        self.startet.load(Ordering::SeqCst)
    }
    fn screenshots(&self) -> Vec<Screenshot> {
        self.bilder.lock().unwrap().clone()
    }
    fn clips(&self) -> Option<Vec<Clip>> {
        self.clips.lock().unwrap().clone()
    }
}

/// Ein Launcher mit eigenem Datenordner
pub struct Launcher {
    pub salami: Salami,
    pub ordner: Arc<TempDir>,
    pub konten: Arc<Konten>,
    pub umfeld: Arc<Drumherum>,
    pub ereignisse: Arc<Mutex<Vec<(String, Value)>>>,
}

pub fn schutz() -> Arc<dyn Schutz> {
    Arc::new(Passwortschutz::neu(Geheim::neu("nur für Tests")).unwrap())
}

impl Launcher {
    pub fn neu(p: &Pruefstand, name: Option<&str>) -> Self {
        Self::mit(p.adressen(), Arc::new(tempfile::tempdir().unwrap()), name)
    }

    pub fn mit(adressen: Adressen, ordner: Arc<TempDir>, name: Option<&str>) -> Self {
        let konten = Arc::new(Konten::default());
        if let Some(n) = name {
            konten.setzen(Some(n));
        }
        let umfeld = Arc::new(Drumherum {
            abgleich: true.into(),
            ..Default::default()
        });
        let ereignisse: Arc<Mutex<Vec<(String, Value)>>> = Default::default();
        let e = ereignisse.clone();
        let salami = Salami::oeffnen(Aufbau {
            wurzel: ordner.path().into(),
            adressen,
            schutz: schutz(),
            ausweis: konten.clone(),
            umfeld: umfeld.clone(),
            sender: Arc::new(move |x: Ereignis| {
                e.lock().unwrap().push((x.name().into(), x.daten()));
            }),
            alt: AlteHuellen::default(),
        });
        Self {
            salami,
            ordner,
            konten,
            umfeld,
            ereignisse,
        }
    }

    /// Schließt den Launcher und öffnet ihn mit demselben Ordner wieder.
    pub async fn neustart(self, p: &Pruefstand, name: Option<&str>) -> Self {
        self.salami.beenden().await;
        Self::mit(p.adressen(), self.ordner.clone(), name)
    }

    pub async fn wechseln(&self, name: Option<&str>) {
        self.konten.setzen(name);
        self.salami.konto_geaendert().await;
    }

    pub fn pfad(&self, name: &str) -> PathBuf {
        self.ordner.path().join(name)
    }

    pub fn anzahl(&self, ereignis: &str) -> usize {
        let e = self.ereignisse.lock().unwrap();
        e.iter().filter(|(n, _)| n == ereignis).count()
    }

    pub async fn ereignis(&self, name: &str) -> Value {
        warten(name, || {
            let e = self.ereignisse.lock().unwrap();
            e.iter()
                .rev()
                .find(|(n, _)| n == name)
                .map(|(_, d)| d.clone())
        })
        .await
    }
}

impl Konten {
    pub fn setzen(&self, name: Option<&str>) {
        *self.aktiv.lock().unwrap() = name.map(|n| Aktiv {
            uuid: uuid(n),
            name: n.into(),
            abgelaufen: false,
        });
        if let Some(n) = name {
            self.namen.lock().unwrap().insert(uuid(n), n.into());
        }
    }
}

/// Wartet, bis `da` etwas liefert, höchstens 15 Sekunden.
pub async fn warten<T>(worauf: &str, mut da: impl FnMut() -> Option<T>) -> T {
    let ab = Instant::now();
    loop {
        if let Some(t) = da() {
            return t;
        }
        assert!(
            ab.elapsed() < Duration::from_secs(15),
            "kommt nicht: {worauf}"
        );
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}

pub fn wahr(b: bool) -> Option<()> {
    b.then_some(())
}

pub fn cape(farbe: [u8; 4]) -> Vec<u8> {
    let mut raus = vec![];
    let mut e = png::Encoder::new(&mut raus, 64, 32);
    e.set_color(png::ColorType::Rgba);
    e.set_depth(png::BitDepth::Eight);
    let mut w = e.write_header().unwrap();
    w.write_image_data(&farbe.repeat(64 * 32)).unwrap();
    w.finish().unwrap();
    raus
}

pub fn zaehlen(anfragen: &[String], anfang: &str) -> usize {
    anfragen.iter().filter(|a| a.starts_with(anfang)).count()
}

pub fn nichts() -> Value {
    json!({})
}
