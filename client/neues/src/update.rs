//! Selbst-Update: suchen, laden, prüfen, einbauen lassen.
//!
//! Die Angaben im Netz (`latest.json`) sind nicht unterschrieben, nur das Paket. Deshalb zählt am Ende allein die
//! Prüfung in [`crate::signatur::paket`]. Zurück auf eine ältere Version geht es nie.

use crate::netz::Teil;
use crate::{
    blockierend, jetzt, offen, signatur, vergleichen, version, Adressen, Ergebnis, Fehler, Kanal,
    Netz,
};
use futures_util::future::join_all;
use semver::Version;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::cmp::Ordering;
use std::future::Future;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tokio::time::timeout;

const ANGABEN_HOECHSTENS: usize = 1 << 20;
const PAKET_HOECHSTENS: u64 = 500 << 20;
const TEXT_HOECHSTENS: usize = 40_000;
const FRIST_ANGABEN: Duration = Duration::from_secs(10);
const TAKT: Duration = Duration::from_millis(100);

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Haelt {
    Spiel,
    Vorgang,
    /// Ab hier sagt es die Oberfläche: Ein Neustart nähme dem Spieler gerade etwas weg.
    Anruf,
    Cape,
    Schnitt,
    Stick,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Hindernis {
    Entwicklung,
    Stick,
    Flatpak,
    Paket,
}

/// Der Stand in der Form der Brücke, siehe `Updatestand` in `ui/src/bruecke/neues.ts`
#[derive(Clone, Debug, Serialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Stand<F = Fehler> {
    NichtMoeglich {
        grund: Hindernis,
    },
    Ungeprueft,
    Prueft,
    Aktuell {
        geprueft: i64,
    },
    Bereit {
        version: String,
        kanal: Kanal,
        neuigkeiten: String,
        geladen: bool,
        haelt_auf: Option<Haelt>,
    },
    Laedt {
        version: String,
        bytes: u64,
        bytes_gesamt: Option<u64>,
    },
    Installiert {
        version: String,
    },
    Fehler {
        version: Option<String>,
        fehler: F,
    },
    ZeitAbgelaufen,
}

impl<F> Stand<F> {
    /// Tauscht nur die Art des Fehlers.
    pub fn mit<G>(self, um: impl FnOnce(F) -> G) -> Stand<G> {
        match self {
            Self::NichtMoeglich { grund } => Stand::NichtMoeglich { grund },
            Self::Ungeprueft => Stand::Ungeprueft,
            Self::Prueft => Stand::Prueft,
            Self::Aktuell { geprueft } => Stand::Aktuell { geprueft },
            Self::Bereit {
                version,
                kanal,
                neuigkeiten,
                geladen,
                haelt_auf,
            } => Stand::Bereit {
                version,
                kanal,
                neuigkeiten,
                geladen,
                haelt_auf,
            },
            Self::Laedt {
                version,
                bytes,
                bytes_gesamt,
            } => Stand::Laedt {
                version,
                bytes,
                bytes_gesamt,
            },
            Self::Installiert { version } => Stand::Installiert { version },
            Self::Fehler { version, fehler } => Stand::Fehler {
                version,
                fehler: um(fehler),
            },
            Self::ZeitAbgelaufen => Stand::ZeitAbgelaufen,
        }
    }
}

/// Ein gefundenes Update
#[derive(Clone, Debug)]
pub struct Fund {
    pub version: Version,
    pub kanal: Kanal,
    /// Schlüssel in `platforms`, z. B. `linux-x86_64-deb`
    pub ziel: String,
    pub neuigkeiten: String,
    pub url: String,
    pub signatur: String,
}

/// Was das Programm beisteuert
pub trait Umgebung: Send + Sync + 'static {
    fn melden(&self, stand: Stand);
    /// Läuft gerade etwas, das ein Neustart stören würde? Darf kurz blockieren.
    fn haelt_auf(&self) -> Option<Haelt>;
    /// Tauscht das Programm aus; `paket` ist geprüft. Blockiert. Unter Windows kehrt das nicht zurück.
    fn einbauen(&self, fund: &Fund, paket: &[u8]) -> Result<(), String>;
}

/// Warum nicht installiert wird, ohne dass etwas schiefging
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Abgelehnt {
    Haelt(Haelt),
    LaeuftSchon,
    /// Es liegt kein Update bereit.
    Verfallen,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Ende {
    /// Eingebaut, jetzt neu starten
    Neustart,
    /// Steht im Stand: wieder `bereit` oder `fehler`
    Bleibt,
}

#[derive(Clone, Copy, Debug)]
pub struct Fristen {
    pub pruefen: Duration,
    pub laden: Duration,
    pub einbauen: Duration,
}

impl Default for Fristen {
    fn default() -> Self {
        Self {
            pruefen: Duration::from_secs(8),
            laden: Duration::from_secs(90),
            einbauen: Duration::from_secs(120),
        }
    }
}

/// Was vor dem Hauptfenster geschah. Nur bei `Neustart` erscheint es nicht.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Vorstart {
    Weiter,
    Fehler,
    ZeitAbgelaufen,
    Neustart,
}

#[derive(Default)]
struct Innen {
    stand: Option<Stand>,
    fund: Option<Fund>,
    /// Zuletzt gewünschte Kanäle. Verliert ein Konto die Freigabe, gilt auch ein schon geladenes Paket nicht mehr.
    erlaubt: Vec<Kanal>,
    /// Höchste Version der gefragten Kanäle
    neueste: Option<Version>,
    geprueft: Option<i64>,
}

pub struct Selbstupdate {
    netz: Netz,
    adressen: Adressen,
    laufend: Version,
    /// Unter diesen Namen steht das passende Paket in `latest.json`, der beste zuerst.
    ziele: Vec<String>,
    ordner: PathBuf,
    umgebung: Arc<dyn Umgebung>,
    innen: Mutex<Innen>,
    /// Hält, wer gerade sucht, lädt oder einbaut.
    arbeit: tokio::sync::Mutex<()>,
}

/// Merkt sich, was von selbst schon einmal versucht wurde. Sonst liefe ein Update, das sich nicht einbauen lässt,
/// bei jedem Start wieder an, und unter Windows käme der Launcher nie hoch.
#[derive(Debug, PartialEq, Serialize, Deserialize)]
struct Versuch {
    version: String,
    signatur: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Neuigkeiten {
    pub version: String,
    pub text: String,
}

struct Angaben {
    version: Version,
    text: String,
    ziele: Map<String, Value>,
}

fn angaben(daten: &[u8]) -> Ergebnis<Angaben> {
    let falsch = |grund: &str| Fehler::Antwort {
        grund: format!("latest.json: {grund}"),
    };
    let roh: Value = serde_json::from_slice(daten).map_err(|e| falsch(&e.to_string()))?;
    let v = roh["version"].as_str().and_then(version);
    Ok(Angaben {
        version: v.ok_or_else(|| falsch("Version"))?,
        text: roh["notes"]
            .as_str()
            .unwrap_or_default()
            .chars()
            .take(TEXT_HOECHSTENS)
            .collect(),
        ziele: roh["platforms"]
            .as_object()
            .cloned()
            .ok_or_else(|| falsch("platforms"))?,
    })
}

impl Selbstupdate {
    pub fn neu(
        netz: Netz,
        adressen: Adressen,
        laufend: Version,
        ziele: Vec<String>,
        ordner: PathBuf,
        umgebung: Arc<dyn Umgebung>,
    ) -> Self {
        let s = Self {
            netz,
            adressen,
            laufend,
            ziele,
            ordner,
            umgebung,
            innen: Default::default(),
            arbeit: Default::default(),
        };
        // Reste eines abgebrochenen Ladens
        s.aufraeumen(|n| !n.ends_with(".teil"));
        // Ist die Version da, zählt der Versuch nicht mehr.
        if let Some(v) = s.versuch().and_then(|v| version(&v.version)) {
            if vergleichen(&v, &s.laufend) != Ordering::Greater {
                let _ = std::fs::remove_file(s.ordner.join("versuch.json"));
            }
        }
        s
    }

    fn innen(&self) -> MutexGuard<'_, Innen> {
        offen(&self.innen)
    }

    pub fn stand(&self) -> Stand {
        self.innen().stand.clone().unwrap_or(Stand::Ungeprueft)
    }

    /// Letzte erfolgreiche Suche
    pub fn geprueft(&self) -> Option<i64> {
        self.innen().geprueft
    }

    fn setzen(&self, stand: Stand) {
        self.innen().stand = Some(stand.clone());
        self.umgebung.melden(stand);
    }

    /// Es läuft eine Testfassung, die neuer ist als alles in den eigenen Kanälen.
    pub fn wartet(&self) -> bool {
        let i = self.innen();
        let neueste = i.neueste.as_ref();
        !self.laufend.pre.is_empty()
            && neueste.is_some_and(|n| vergleichen(n, &self.laufend) == Ordering::Less)
    }

    /// Nach Kontowechsel oder Schalter, ohne zu fragen: Ein Fund aus einem nicht mehr erlaubten Kanal verfällt.
    pub fn erlauben(&self, kanaele: &[Kanal]) {
        let mut i = self.innen();
        i.erlaubt = kanaele.to_vec();
        let verfallen =
            matches!(&i.stand, Some(Stand::Bereit { kanal, .. }) if !kanaele.contains(kanal));
        if verfallen {
            i.fund = None;
            drop(i);
            self.setzen(Stand::Ungeprueft);
        }
    }

    // ---- Suchen

    /// Fragt alle genannten Kanäle, der eigene steht vorn. `false`: Gerade läuft anderes, es bleibt beim Stand.
    /// `still`: nur zeigen, was sich geändert hat.
    pub async fn suchen(&self, kanaele: &[Kanal], still: bool) -> bool {
        self.innen().erlaubt = kanaele.to_vec();
        let _arbeit = match self.arbeit.try_lock() {
            Ok(a) => a,
            // Eine andere Suche ist gleich fertig, Laden und Einbauen dauern.
            Err(_) if matches!(self.stand(), Stand::Prueft) => {
                drop(self.arbeit.lock().await);
                return true;
            }
            Err(_) => return false,
        };
        let vorher = self.stand();
        let bekannt = matches!(&vorher, Stand::Bereit { kanal, .. } if kanaele.contains(kanal));
        // Wird die Suche abgebrochen, darf nicht für immer „prüft“ stehen.
        let zurueck = Zurueck(self, Some(vorher.clone()));
        if !(still && bekannt) {
            self.setzen(Stand::Prueft);
        }
        let stand = self.fragen(kanaele).await;
        zurueck.behalten();
        match stand {
            Ok(s) => self.setzen(s),
            Err(f) => {
                log::warn!("Suche nach Updates: {f:?}");
                // Ein schon gefundenes Update bleibt installierbar.
                if bekannt {
                    self.setzen(vorher);
                } else {
                    self.innen().fund = None;
                    self.setzen(Stand::Fehler {
                        version: None,
                        fehler: f,
                    });
                }
            }
        }
        true
    }

    async fn fragen(&self, kanaele: &[Kanal]) -> Ergebnis<Stand> {
        let eine = |k: Kanal| async move {
            let url = self.adressen.launcher(k);
            let daten = self.netz.klein(&url, ANGABEN_HOECHSTENS, FRIST_ANGABEN);
            let a = match daten.await {
                Ok(d) => angaben(&d)?,
                // In diesem Kanal gab es noch nie etwas.
                Err(Fehler::GibtEsNicht { .. }) if k != Kanal::Normal => return Ok(None),
                Err(f) => return Err(f),
            };
            if k == Kanal::Normal && !a.version.pre.is_empty() {
                // Eine Testfassung im normalen Kanal ist ein Versehen und darf nicht an alle gehen.
                log::warn!("Testfassung {} im normalen Kanal", a.version);
                return Ok(None);
            }
            Ok(Some((k, a)))
        };
        let antworten = join_all(kanaele.iter().map(|k| eine(*k))).await;
        let mut fehler = None;
        let mut da = vec![];
        for a in antworten {
            match a {
                Ok(a) => da.extend(a),
                Err(f) => fehler = fehler.or(Some(f)),
            }
        }
        // Bei Gleichstand gewinnt der eigene Kanal, er steht vorn.
        da.sort_by(|(_, a), (_, b)| vergleichen(&b.version, &a.version));
        if let Some((_, a)) = da.iter().find(|(_, a)| a.version == self.laufend) {
            self.neuigkeiten_merken(&self.laufend, &a.text, false);
        }
        let neuer = |a: &Angaben| vergleichen(&a.version, &self.laufend) == Ordering::Greater;
        let fund = da.iter().filter(|(_, a)| neuer(a)).find_map(|(k, a)| {
            let (ziel, z) = self
                .ziele
                .iter()
                .find_map(|z| Some((z, a.ziele.get(z.as_str())?)))?;
            Some(Fund {
                version: a.version.clone(),
                kanal: *k,
                ziel: ziel.clone(),
                neuigkeiten: a.text.clone(),
                url: z["url"].as_str()?.into(),
                signatur: z["signature"].as_str()?.into(),
            })
        });
        if let (None, Some(f)) = (&fund, fehler) {
            return Err(f);
        }
        let ohne_ziel = !da.is_empty()
            && !da
                .iter()
                .any(|(_, a)| self.ziele.iter().any(|z| a.ziele.contains_key(z)));
        {
            let mut i = self.innen();
            i.neueste = da.first().map(|(_, a)| a.version.clone());
            i.geprueft = Some(jetzt());
            i.fund = fund.clone();
        }
        if ohne_ziel {
            // Für diese Art der Installation wird nichts veröffentlicht, etwa ein `.deb` ohne eigenes Ziel.
            return Ok(Stand::NichtMoeglich {
                grund: Hindernis::Paket,
            });
        }
        let behalten = fund.as_ref().map(|f| dateiname(&f.version));
        self.aufraeumen(|n| Some(n) == behalten.as_deref() || !n.ends_with(".paket"));
        Ok(match fund {
            Some(f) => self.bereit(&f).await,
            None => Stand::Aktuell { geprueft: jetzt() },
        })
    }

    async fn haelt_auf(&self) -> Option<Haelt> {
        let u = self.umgebung.clone();
        let da = blockierend(move || Ok(u.haelt_auf())).await;
        // Im Zweifel nicht stören
        da.unwrap_or(Some(Haelt::Vorgang))
    }

    async fn bereit(&self, f: &Fund) -> Stand {
        Stand::Bereit {
            version: f.version.to_string(),
            kanal: f.kanal,
            neuigkeiten: f.neuigkeiten.clone(),
            geladen: self.paket(&f.version).is_file(),
            haelt_auf: self.haelt_auf().await,
        }
    }

    /// Regelmäßig aufrufen: merkt, wenn ein Spiel beginnt oder endet, solange ein Update bereitliegt.
    pub async fn nachsehen(&self) {
        if !matches!(self.stand(), Stand::Bereit { .. }) {
            return;
        }
        let jetzt = self.haelt_auf().await;
        let mut i = self.innen();
        let Some(Stand::Bereit { haelt_auf, .. }) = &mut i.stand else {
            return;
        };
        if std::mem::replace(haelt_auf, jetzt) == jetzt {
            return;
        }
        let neu = i.stand.clone().expect("gerade gelesen");
        drop(i);
        self.umgebung.melden(neu);
    }

    // ---- Laden

    fn paket(&self, v: &Version) -> PathBuf {
        self.ordner.join(dateiname(v))
    }

    /// Lädt und prüft das gefundene Paket. Liegt es schon da, geht das ohne Netz.
    async fn laden(&self, f: &Fund) -> Ergebnis<Vec<u8>> {
        let (ziel, version) = (self.paket(&f.version), f.version.to_string());
        if let Ok(daten) = self.pruefen(f, &ziel).await {
            return Ok(daten);
        }
        let _ = std::fs::remove_file(&ziel);
        let teil = Teil(self.ordner.join("paket.teil"));
        let mut zuletzt: Option<Instant> = None;
        let melden = |bytes, bytes_gesamt| {
            let fertig = Some(bytes) == bytes_gesamt;
            if fertig || zuletzt.is_none_or(|z| z.elapsed() >= TAKT) {
                zuletzt = Some(Instant::now());
                self.setzen(Stand::Laedt {
                    version: version.clone(),
                    bytes,
                    bytes_gesamt,
                });
            }
        };
        self.netz
            .datei(&f.url, &teil, PAKET_HOECHSTENS, melden)
            .await?;
        match self.pruefen(f, &teil.0).await {
            Ok(daten) => {
                teil.fertig(&ziel)?;
                Ok(daten)
            }
            Err(e) => {
                // Beim nächsten Start nicht noch einmal alles umsonst laden.
                self.versuch_merken(f)?;
                Err(e)
            }
        }
    }

    async fn pruefen(&self, f: &Fund, pfad: &Path) -> Ergebnis<Vec<u8>> {
        let (f, pfad) = (f.clone(), pfad.to_owned());
        let schluessel = self.adressen.update_schluessel.clone();
        blockierend(move || {
            let daten = std::fs::read(&pfad).map_err(|e| salami_core::Fehler::datei(&pfad, e))?;
            signatur::paket(&daten, &f.signatur, &schluessel, &f.version)?;
            Ok(daten)
        })
        .await
    }

    fn fund(&self) -> Option<Fund> {
        self.innen().fund.clone()
    }

    fn erlaubter_fund(&self) -> Option<Fund> {
        let i = self.innen();
        i.fund.clone().filter(|f| i.erlaubt.contains(&f.kanal))
    }

    fn gescheitert(&self, f: &Fund, fehler: Fehler) {
        log::error!("Update {}: {fehler:?}", f.version);
        self.setzen(Stand::Fehler {
            version: Some(f.version.to_string()),
            fehler,
        });
    }

    /// Nur laden, danach wieder `bereit`. `false`: ging schief, steht im Stand.
    pub async fn nur_laden(&self) -> bool {
        let (Ok(_arbeit), Some(f)) = (self.arbeit.try_lock(), self.fund()) else {
            return false;
        };
        match self.laden(&f).await {
            Ok(_) => {
                let bereit = self.bereit(&f).await;
                self.setzen(bereit);
                true
            }
            Err(e) => {
                self.gescheitert(&f, e);
                false
            }
        }
    }

    // ---- Einbauen

    /// Auf Klick des Spielers
    pub async fn installieren(&self) -> Result<Ende, Abgelehnt> {
        let Ok(_arbeit) = self.arbeit.try_lock() else {
            return Err(Abgelehnt::LaeuftSchon);
        };
        if matches!(self.stand(), Stand::Installiert { .. }) {
            return Err(Abgelehnt::LaeuftSchon);
        }
        let f = self.erlaubter_fund().ok_or(Abgelehnt::Verfallen)?;
        if let Some(h) = self.haelt_auf().await {
            return Err(Abgelehnt::Haelt(h));
        }
        let paket = match self.laden(&f).await {
            Ok(p) => p,
            Err(e) => {
                self.gescheitert(&f, e);
                return Ok(Ende::Bleibt);
            }
        };
        // Das Laden kann dauern: Inzwischen kann das Konto gewechselt haben.
        if self.erlaubter_fund().is_none() {
            self.innen().fund = None;
            self.setzen(Stand::Ungeprueft);
            return Ok(Ende::Bleibt);
        }
        // Hat der Spieler inzwischen etwas angefangen, entscheidet er neu.
        if self.haelt_auf().await.is_some() {
            let bereit = self.bereit(&f).await;
            self.setzen(bereit);
            return Ok(Ende::Bleibt);
        }
        // Ohne diese Notiz könnte sich ein kaputtes Update bei jedem Start wiederholen.
        if let Err(e) = self.versuch_merken(&f) {
            self.gescheitert(&f, e);
            return Ok(Ende::Bleibt);
        }
        self.neuigkeiten_merken(&f.version, &f.neuigkeiten, true);
        self.setzen(Stand::Installiert {
            version: f.version.to_string(),
        });
        let (u, fund) = (self.umgebung.clone(), f.clone());
        let einbau = blockierend(move || {
            u.einbauen(&fund, &paket)
                .map_err(|grund| Fehler::Einbau { grund })
        });
        match einbau.await {
            Ok(()) => {
                let _ = std::fs::remove_file(self.paket(&f.version));
                Ok(Ende::Neustart)
            }
            Err(e) => {
                self.gescheitert(&f, e);
                Ok(Ende::Bleibt)
            }
        }
    }

    /// Alles vor dem Hauptfenster. Kommt spätestens nach den Fristen zurück; was dann noch lädt, lädt im
    /// Hintergrund weiter und liegt danach bereit.
    ///
    /// `offen`: wird fertig, wenn bekannt ist, ob ein Spiel läuft. `von_selbst`: darf ohne Klick eingebaut werden.
    pub async fn vor_dem_start(
        self: &Arc<Self>,
        kanaele: impl Future<Output = Vec<Kanal>>,
        offen: impl Future<Output = ()>,
        von_selbst: bool,
        fristen: Fristen,
    ) -> Vorstart {
        let suche = async {
            let kanaele = async { self.suchen(&kanaele.await, false).await };
            tokio::join!(kanaele, offen);
        };
        if timeout(fristen.pruefen, suche).await.is_err() {
            return Vorstart::ZeitAbgelaufen;
        }
        self.nachsehen().await;
        match self.stand() {
            Stand::Bereit {
                haelt_auf: None, ..
            } if von_selbst => {}
            Stand::Fehler { .. } => return Vorstart::Fehler,
            _ => return Vorstart::Weiter,
        }
        let Some(f) = self.fund() else {
            return Vorstart::Weiter;
        };
        if self.versuch().is_some_and(|v| v == Versuch::zu(&f)) {
            log::info!(
                "Update {} schon einmal versucht, wartet auf Klick",
                f.version
            );
            return Vorstart::Weiter;
        }
        let s = self.clone();
        let laden = tokio::spawn(async move { s.nur_laden().await });
        match timeout(fristen.laden, laden).await {
            Err(_) => return Vorstart::ZeitAbgelaufen,
            Ok(Ok(true)) => {}
            Ok(_) => return Vorstart::Fehler,
        }
        let s = self.clone();
        let einbau = tokio::spawn(async move { s.installieren().await });
        match timeout(fristen.einbauen, einbau).await {
            Err(_) => Vorstart::ZeitAbgelaufen,
            Ok(Ok(Ok(Ende::Neustart))) => Vorstart::Neustart,
            Ok(Ok(Err(_))) => Vorstart::Weiter,
            Ok(_) if matches!(self.stand(), Stand::Bereit { .. }) => Vorstart::Weiter,
            Ok(_) => Vorstart::Fehler,
        }
    }

    // ---- Notizen

    fn versuch(&self) -> Option<Versuch> {
        serde_json::from_slice(&std::fs::read(self.ordner.join("versuch.json")).ok()?).ok()
    }

    fn versuch_merken(&self, f: &Fund) -> Ergebnis<()> {
        let text = serde_json::to_vec(&Versuch::zu(f)).unwrap_or_default();
        Ok(salami_core::datei::schreiben(
            &self.ordner.join("versuch.json"),
            &text,
        )?)
    }

    fn neuigkeiten_merken(&self, v: &Version, text: &str, ersetzen: bool) {
        if text.trim().is_empty() || !ersetzen && self.neuigkeiten().is_some() {
            return;
        }
        let n = Neuigkeiten {
            version: v.to_string(),
            text: text.into(),
        };
        let daten = serde_json::to_vec(&n).unwrap_or_default();
        if let Err(f) = salami_core::datei::schreiben(&self.ordner.join("neuigkeiten.json"), &daten)
        {
            log::debug!("Neuigkeiten nicht gemerkt: {f:?}");
        }
    }

    /// Was in der laufenden Version neu ist
    pub fn neuigkeiten(&self) -> Option<Neuigkeiten> {
        neuigkeiten(&self.ordner, &self.laufend)
    }

    fn aufraeumen(&self, behalten: impl Fn(&str) -> bool) {
        for d in std::fs::read_dir(&self.ordner)
            .into_iter()
            .flatten()
            .flatten()
        {
            if !d.file_name().to_str().is_some_and(&behalten) {
                let _ = std::fs::remove_file(d.path());
            }
        }
    }
}

/// Auch für einen Launcher, der sich nicht selbst aktualisiert
pub fn neuigkeiten(ordner: &Path, laufend: &Version) -> Option<Neuigkeiten> {
    let daten = std::fs::read(ordner.join("neuigkeiten.json")).ok()?;
    let n: Neuigkeiten = serde_json::from_slice(&daten).ok()?;
    (version(&n.version).as_ref() == Some(laufend)).then_some(n)
}

fn dateiname(v: &Version) -> String {
    format!("{v}.paket")
}

impl Versuch {
    fn zu(f: &Fund) -> Self {
        Self {
            version: f.version.to_string(),
            signatur: f.signatur.clone(),
        }
    }
}

/// Stellt den Stand vor der Suche wieder her, wenn sie mittendrin aufhört.
struct Zurueck<'a>(&'a Selbstupdate, Option<Stand>);

impl Zurueck<'_> {
    fn behalten(mut self) {
        self.1 = None;
    }
}

impl Drop for Zurueck<'_> {
    fn drop(&mut self) {
        if let Some(s) = self.1.take() {
            self.0.setzen(s);
        }
    }
}
