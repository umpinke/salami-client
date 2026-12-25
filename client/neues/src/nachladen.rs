//! Neue Salami-Mods ohne Launcher-Update: eine unterschriebene Liste je Kanal, dazu geprüfte Dateien.
//!
//! Was in `meta/mod_hotupdate` liegt, stammt immer aus einer Liste mit gültiger Unterschrift. Die laufende Nummer
//! der Liste steigt nur; so lässt sich niemandem eine alte Liste unterschieben.

use crate::netz::Teil;
use crate::{
    blockierend, frisch, jetzt, offen, signatur, vergleichen, version, Adressen, Ergebnis, Fehler,
    Kanal, Netz,
};
use salami_core::datei::{self, Pruefsumme};
use semver::{Prerelease, Version};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::cmp::Ordering;
use std::collections::{BTreeMap, HashMap};
use std::fmt;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::oneshot::{channel, Sender};

const LISTE_HOECHSTENS: usize = 256 << 10;
const JAR_HOECHSTENS: u64 = 64 << 20;
const FRIST_LISTE: Duration = Duration::from_secs(7);
/// So lange wartet ein Spielstart höchstens.
pub const FRIST_START: Duration = Duration::from_secs(8);
/// So lange fragt der nächste Start nicht noch einmal.
const PAUSE_START: Duration = Duration::from_secs(600);

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Jar {
    mod_version: String,
    sha256: String,
    size: u64,
    #[serde(default)]
    min_launcher: Option<String>,
    channel: String,
    sequence: u64,
    /// Leer in Einträgen des alten Launchers
    #[serde(default)]
    minecraft: Vec<String>,
}

/// `state.json`, in der Form des alten Launchers
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct Zustand {
    sequences: BTreeMap<String, u64>,
    beta: bool,
    jars: BTreeMap<String, Jar>,
    /// Letzte erfolgreiche Prüfung
    geprueft: Option<i64>,
    #[serde(flatten)]
    weitere: Map<String, Value>,
}

#[derive(Deserialize)]
struct Huelle {
    payload: String,
    signature: String,
}

#[derive(Debug, Deserialize)]
struct Liste {
    format: u32,
    channel: String,
    sequence: u64,
    /// Fehlt, wenn alles zurückgezogen ist
    mod_version: Option<String>,
    #[serde(default)]
    min_launcher: Option<String>,
    jars: BTreeMap<String, Listenjar>,
}

#[derive(Clone, Debug, Deserialize)]
struct Listenjar {
    file: String,
    url: String,
    sha256: String,
    size: u64,
    #[serde(default)]
    min_launcher: Option<String>,
    #[serde(default)]
    minecraft: Vec<String>,
}

#[derive(Clone, Debug)]
pub struct Modstand {
    pub nachgeladen: bool,
    pub version: String,
    pub kanal: Kanal,
    pub geprueft: Option<i64>,
    pub braucht_launcher: Option<String>,
    pub fehler: Option<Fehler>,
}

#[derive(Default)]
struct Innen {
    zustand: Zustand,
    /// Letzter Versuch, auch ein gescheiterter
    versucht: i64,
    braucht_launcher: Option<String>,
    fehler: Option<Fehler>,
}

pub struct Nachladen {
    netz: Netz,
    /// `None`: es wird nie gefragt
    adressen: Option<Adressen>,
    laufend: Version,
    ordner: PathBuf,
    /// Ordner mit den mitgelieferten Mods
    beilagen: PathBuf,
    /// Dateinamen, die der Launcher ersetzen lässt
    namen: Vec<String>,
    beta: AtomicBool,
    /// Der Spieler will automatische Updates.
    von_selbst: AtomicBool,
    innen: Mutex<Innen>,
    pruefung: tokio::sync::Mutex<()>,
    /// Versionen der mitgelieferten Mods
    beilagenversion: Mutex<HashMap<String, Option<Modversion>>>,
    geaendert: Mutex<Option<Box<dyn Fn() + Send + Sync>>>,
}

/// Gehört die Liste in diesen Kanal? Wie der normale heißt, ist egal, solange es keiner der Testkanäle ist.
fn richtiger_kanal(beta: bool, name: &str) -> bool {
    match beta {
        true => name == "beta",
        false => !["beta", "owner"].contains(&name),
    }
}

fn hex(s: &str) -> bool {
    s.len() == 64
        && s.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

impl Nachladen {
    pub fn neu(
        netz: Netz,
        adressen: Option<Adressen>,
        laufend: Version,
        ordner: PathBuf,
        beilagen: PathBuf,
        namen: Vec<String>,
    ) -> Self {
        let zustand = std::fs::read(ordner.join("state.json")).ok();
        let zustand = zustand.and_then(|d| serde_json::from_slice(&d).ok());
        // Reste eines abgebrochenen Ladens
        for d in std::fs::read_dir(ordner.join("jars"))
            .into_iter()
            .flatten()
            .flatten()
        {
            if d.path().extension().is_some_and(|e| e == "teil") {
                let _ = std::fs::remove_file(d.path());
            }
        }
        Self {
            netz,
            adressen,
            laufend,
            ordner,
            beilagen,
            namen,
            beta: Default::default(),
            von_selbst: AtomicBool::new(true),
            innen: Mutex::new(Innen {
                zustand: zustand.unwrap_or_default(),
                ..Default::default()
            }),
            pruefung: Default::default(),
            beilagenversion: Default::default(),
            geaendert: Default::default(),
        }
    }

    /// Wird gerufen, wenn sich [`Self::stand`] geändert haben kann.
    pub fn bei_aenderung(&self, f: impl Fn() + Send + Sync + 'static) {
        *offen(&self.geaendert) = Some(Box::new(f));
    }

    fn melden(&self) {
        if let Some(f) = &*offen(&self.geaendert) {
            f();
        }
    }

    /// `true`: Der Kanal ist jetzt ein anderer und sollte bald geprüft werden.
    pub fn einstellen(&self, beta: bool, von_selbst: bool) -> bool {
        self.von_selbst.store(von_selbst, SeqCst);
        let anders = self.beta.swap(beta, SeqCst) != beta;
        if anders {
            let mut i = offen(&self.innen);
            i.versucht = 0;
            i.braucht_launcher = None;
            drop(i);
            self.melden();
        }
        anders
    }

    fn jar(&self, sha256: &str) -> PathBuf {
        self.ordner.join("jars").join(format!("{sha256}.jar"))
    }

    fn launcher_reicht(&self, ab: &Option<String>) -> bool {
        let Some(ab) = ab else { return true };
        version(ab).is_some_and(|ab| vergleichen(&ab, &self.laufend) != Ordering::Greater)
    }

    /// Steht in der `fabric.mod.json` der mitgelieferten Datei. `None`: fehlt oder ist unlesbar
    fn beilage(&self, name: &str) -> Option<Modversion> {
        if let Some(v) = offen(&self.beilagenversion).get(name) {
            return v.clone();
        }
        let v = modversion(&self.beilagen.join(name));
        offen(&self.beilagenversion).insert(name.into(), v.clone());
        v
    }

    /// Nur Neueres ersetzt die mitgelieferte Mod. Fehlt die, ist jede geprüfte besser als keine.
    fn neuer(&self, name: &str, mod_version: &str) -> bool {
        let Some(neu) = Modversion::lesen(mod_version) else {
            return false;
        };
        match self.beilage(name) {
            Some(alt) => neu > alt,
            None => !self.beilagen.join(name).is_file(),
        }
    }

    // ---- Prüfen

    /// Fragt nach der Liste und lädt, was fehlt.
    pub async fn pruefen(&self) -> Ergebnis<()> {
        self.pruefen_mit(None, None).await
    }

    /// `vorrang`: diese Datei zuerst. `fertig` meldet sich, sobald sie da ist oder feststeht, dass nichts kommt.
    async fn pruefen_mit(&self, vorrang: Option<&str>, fertig: Option<Sender<()>>) -> Ergebnis<()> {
        let rest = {
            let _allein = self.pruefung.lock().await;
            let ergebnis = self.pruefen_innen(vorrang).await;
            let mut i = offen(&self.innen);
            i.versucht = jetzt();
            i.fehler = ergebnis.as_ref().err().cloned();
            ergebnis
        };
        if let Some(f) = fertig {
            let _ = f.send(());
        }
        self.melden();
        // Ohne Sperre: Ein Start soll nicht auf Dateien warten, die er nicht braucht.
        for (name, jar, url) in rest? {
            if let Err(f) = self.holen(&name, jar, &url).await {
                offen(&self.innen).fehler = Some(f.clone());
                self.melden();
                return Err(f);
            }
        }
        self.aufraeumen();
        Ok(())
    }

    async fn pruefen_innen(&self, vorrang: Option<&str>) -> Ergebnis<Vec<(String, Jar, String)>> {
        let falsch = |grund: String| Fehler::Antwort {
            grund: format!("Mod-Liste: {grund}"),
        };
        let a = self
            .adressen
            .as_ref()
            .ok_or_else(|| falsch("keine Adresse".into()))?;
        let beta = self.beta.load(SeqCst);
        let daten = self
            .netz
            .klein(&a.modliste(beta), LISTE_HOECHSTENS, FRIST_LISTE)
            .await?;
        let h: Huelle = serde_json::from_slice(&daten).map_err(|e| falsch(e.to_string()))?;
        signatur::modliste(&h.payload, &h.signature, &a.mod_schluessel)?;
        let l: Liste = serde_json::from_str(&h.payload).map_err(|e| falsch(e.to_string()))?;
        if l.format != 1 {
            return Err(falsch(format!("Format {}", l.format)));
        }
        if !richtiger_kanal(beta, &l.channel) {
            return Err(falsch(format!("Kanal {}", l.channel)));
        }
        let mut offene = vec![];
        let mut braucht: Option<Version> = None;
        {
            let mut i = offen(&self.innen);
            let bisher = i.zustand.sequences.get(&l.channel).copied().unwrap_or(0);
            if l.sequence < bisher {
                return Err(falsch(format!("Nummer {} nach {bisher}", l.sequence)));
            }
            let mut neu = i.zustand.clone();
            neu.sequences.insert(l.channel.clone(), l.sequence);
            neu.beta = beta;
            neu.geprueft = Some(jetzt());
            // Was nicht mehr auf der Liste steht, ist zurückgezogen.
            neu.jars
                .retain(|n, j| j.channel != l.channel || l.jars.values().any(|x| x.file == *n));
            for j in l.jars.into_values() {
                if !self.namen.contains(&j.file) || !hex(&j.sha256) || j.size > JAR_HOECHSTENS {
                    continue;
                }
                let min_launcher = j.min_launcher.or_else(|| l.min_launcher.clone());
                let da = Jar {
                    mod_version: l.mod_version.clone().unwrap_or_default(),
                    sha256: j.sha256,
                    size: j.size,
                    min_launcher,
                    channel: l.channel.clone(),
                    sequence: l.sequence,
                    minecraft: j.minecraft,
                };
                if !self.neuer(&j.file, &da.mod_version) {
                    // Die mitgelieferte ist mindestens so neu; eine früher nachgeladene gilt nicht weiter.
                    neu.jars.remove(&j.file);
                } else if !self.launcher_reicht(&da.min_launcher) {
                    let v = da.min_launcher.as_deref().and_then(version);
                    braucht = braucht.max(v);
                } else {
                    offene.push((j.file, da, j.url));
                }
            }
            self.speichern(&neu)?;
            i.zustand = neu;
            i.braucht_launcher = braucht.map(|v| v.to_string());
        }
        if let Some(n) = offene
            .iter()
            .position(|(n, ..)| Some(n.as_str()) == vorrang)
        {
            let (name, jar, url) = offene.remove(n);
            self.holen(&name, jar, &url).await?;
        }
        Ok(offene)
    }

    fn speichern(&self, z: &Zustand) -> Ergebnis<()> {
        let text = serde_json::to_vec_pretty(z).unwrap_or_default();
        Ok(datei::schreiben(&self.ordner.join("state.json"), &text)?)
    }

    async fn stimmt(&self, jar: &Jar) -> bool {
        let (pfad, summe, groesse) = (
            self.jar(&jar.sha256),
            Pruefsumme::Sha256(jar.sha256.clone()),
            jar.size,
        );
        let da = blockierend(move || Ok(datei::stimmt(&pfad, Some(groesse), Some(&summe), true)));
        da.await.unwrap_or(false)
    }

    async fn holen(&self, name: &str, jar: Jar, url: &str) -> Ergebnis<()> {
        if !self.stimmt(&jar).await {
            static NUMMER: AtomicU64 = AtomicU64::new(0);
            let ziel = self.jar(&jar.sha256);
            let nummer = NUMMER.fetch_add(1, SeqCst);
            let teil = Teil(ziel.with_extension(format!("{nummer}.teil")));
            self.netz.datei(url, &teil, jar.size, |_, _| {}).await?;
            let (pfad, summe, groesse) = (
                teil.0.clone(),
                Pruefsumme::Sha256(jar.sha256.clone()),
                jar.size,
            );
            blockierend(
                move || match datei::stimmt(&pfad, Some(groesse), Some(&summe), true) {
                    true => Ok(()),
                    false => Err(Fehler::Signatur {
                        grund: format!("Prüfsumme von {}", pfad.display()),
                    }),
                },
            )
            .await?;
            teil.fertig(&ziel)?;
        }
        let mut i = offen(&self.innen);
        // Inzwischen kann eine neuere Liste gekommen oder der Kanal gewechselt sein.
        if richtiger_kanal(self.beta.load(SeqCst), &jar.channel)
            && i.zustand.sequences.get(&jar.channel) == Some(&jar.sequence)
            && i.zustand.jars.get(name) != Some(&jar)
        {
            let mut neu = i.zustand.clone();
            log::info!("Salami-Mod {} für {name}", jar.mod_version);
            neu.jars.insert(name.into(), jar);
            self.speichern(&neu)?;
            i.zustand = neu;
            drop(i);
            self.melden();
        }
        Ok(())
    }

    /// Entfernt Dateien, die kein Eintrag mehr nennt.
    fn aufraeumen(&self) {
        let i = offen(&self.innen);
        for d in std::fs::read_dir(self.ordner.join("jars"))
            .into_iter()
            .flatten()
            .flatten()
        {
            let name = d.file_name();
            let summe = name.to_str().and_then(|n| n.strip_suffix(".jar"));
            if summe.is_some_and(|s| !i.zustand.jars.values().any(|j| j.sha256 == s)) {
                let _ = std::fs::remove_file(d.path());
            }
        }
    }

    // ---- Benutzen

    fn eintrag(&self, name: &str) -> Option<Jar> {
        let beta = self.beta.load(SeqCst);
        let j = offen(&self.innen).zustand.jars.get(name)?.clone();
        let gilt = richtiger_kanal(beta, &j.channel)
            && hex(&j.sha256)
            && self.launcher_reicht(&j.min_launcher)
            && self.neuer(name, &j.mod_version);
        gilt.then_some(j)
    }

    /// Geprüfte Datei, die anstelle der mitgelieferten gilt. Fragt nach Neuem und wartet darauf höchstens
    /// [`FRIST_START`]; danach gilt der letzte geprüfte Stand. `None`: die mitgelieferte nehmen.
    pub async fn fuer_start(self: &Arc<Self>, name: &str, minecraft: &str) -> Option<PathBuf> {
        if !self.namen.iter().any(|n| n == name) {
            return None;
        }
        let versucht = offen(&self.innen).versucht;
        if self.adressen.is_some() && self.von_selbst.load(SeqCst) && !frisch(versucht, PAUSE_START)
        {
            let (s, n) = (self.clone(), name.to_owned());
            let (fertig, warten) = channel();
            // Läuft nach der Frist weiter, damit der nächste Start das Neue hat.
            tokio::spawn(async move {
                if let Err(f) = s.pruefen_mit(Some(&n), Some(fertig)).await {
                    log::warn!("Mod-Nachladen: {f:?}");
                }
            });
            let _ = tokio::time::timeout(FRIST_START, warten).await;
        }
        let j = self.eintrag(name)?;
        let passt = j.minecraft.is_empty() || j.minecraft.iter().any(|m| passt(m, minecraft));
        if !passt || !self.stimmt(&j).await {
            return None;
        }
        Some(self.jar(&j.sha256))
    }

    pub fn stand(&self) -> Modstand {
        let geladen = self.namen.iter().filter_map(|n| self.eintrag(n));
        let geladen = geladen
            .filter_map(|j| Modversion::lesen(&j.mod_version))
            .max();
        let mit = self.namen.iter().filter_map(|n| self.beilage(n)).max();
        let i = offen(&self.innen);
        Modstand {
            nachgeladen: geladen.is_some(),
            version: geladen.or(mit).map_or(String::new(), |v| v.to_string()),
            kanal: match self.beta.load(SeqCst) {
                true => Kanal::Beta,
                false => Kanal::Normal,
            },
            geprueft: i.zustand.geprueft,
            braucht_launcher: i.braucht_launcher.clone(),
            fehler: i.fehler.clone(),
        }
    }
}

/// Genaue Version oder ein Zweig wie im Pack: `26.4.x` passt auf 26.4 und 26.4.1.
fn passt(muster: &str, minecraft: &str) -> bool {
    match muster.strip_suffix(".x") {
        Some(zweig) => minecraft
            .strip_prefix(zweig)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with('.')),
        None => muster == minecraft,
    }
}

/// `2.1.7+1.21.11` nennt hinten die Minecraft-Version; die interessiert in der Anzeige nicht.
/// Mod-Versionen haben oft eine vierte Zahl (`2.0.7.2`: zweites Nachladen zu 2.0.7), semver kennt nur drei.
/// Was hinter `+` steht, zählt nicht.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
struct Modversion {
    /// Ohne Nullen am Ende, damit 2.0 und 2.0.0 gleich sind
    zahlen: Vec<u64>,
    /// Leer steht in der Ordnung über jeder Vorabfassung
    vorab: Prerelease,
}

impl Modversion {
    fn lesen(text: &str) -> Option<Self> {
        let t = text.trim().split('+').next()?;
        let (kern, vorab) = t.split_once('-').unwrap_or((t, ""));
        let zahlen: Result<Vec<u64>, _> = kern.split('.').map(str::parse).collect();
        let mut zahlen = zahlen.ok()?;
        while zahlen.last() == Some(&0) {
            zahlen.pop();
        }
        let vorab = Prerelease::new(vorab).ok()?;
        Some(Self { zahlen, vorab })
    }
}

impl fmt::Display for Modversion {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        for n in 0..self.zahlen.len().max(3) {
            let punkt = if n == 0 { "" } else { "." };
            write!(f, "{punkt}{}", self.zahlen.get(n).unwrap_or(&0))?;
        }
        if !self.vorab.is_empty() {
            write!(f, "-{}", self.vorab)?;
        }
        Ok(())
    }
}

fn modversion(jar: &Path) -> Option<Modversion> {
    let mut z = zip::ZipArchive::new(std::fs::File::open(jar).ok()?).ok()?;
    let mut text = String::new();
    let datei = z.by_name("fabric.mod.json").ok()?;
    datei.take(1 << 20).read_to_string(&mut text).ok()?;
    let j: Value = serde_json::from_str(&text).ok()?;
    Modversion::lesen(j["version"].as_str()?)
}

#[cfg(test)]
mod tests {
    #[test]
    fn mod_versionen() {
        let v = |t: &str| super::Modversion::lesen(t).unwrap();
        let reihe = [
            "1.9.4-beta.1",
            "1.9.4-beta.1.2",
            "1.9.4-beta.1.10",
            "1.9.4",
            "2.0.7",
            "2.0.7.2",
            "2.0.7.10",
            "2.0.8",
        ];
        for p in reihe.windows(2) {
            assert!(v(p[0]) < v(p[1]), "{p:?}");
        }
        for t in reihe {
            assert_eq!(v(t).to_string(), t);
        }
        assert_eq!(v("2.1.0+1.21.11"), v("2.1"));
        assert_eq!(v("2.1").to_string(), "2.1.0");
        for t in ["", "x", "1..2", "1.2.x", "-beta"] {
            assert!(super::Modversion::lesen(t).is_none(), "{t}");
        }
    }

    #[test]
    fn minecraft_zweige() {
        for (muster, mc, soll) in [
            ("1.21.11", "1.21.11", true),
            ("1.21.1", "1.21.11", false),
            ("26.4.x", "26.4", true),
            ("26.4.x", "26.4.1", true),
            ("26.4.x", "26.40", false),
        ] {
            assert_eq!(super::passt(muster, mc), soll, "{muster} {mc}");
        }
    }
}
