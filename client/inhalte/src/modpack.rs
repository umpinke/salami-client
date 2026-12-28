//! Modpacks lesen: `.mrpack`, CurseForge-ZIP, `.salamipack` (und altes `.noriskpack`).
//!
//! [`Paket`] hält eine eigene Kopie der Datei offen. Vorschau und Import sehen deshalb immer dasselbe.
//! Aus Packs kommen nie Befehle, Java-Pfade, Argumente oder andere Profil-Einstellungen.

use crate::archiv::{pfad_pruefen, Archiv, Eintrag, PACK};
use crate::beschaffen::Zwischen;
use crate::bestand::{ordner_fuer, AUS, EIGENE_MODS, VERWALTET};
use crate::plan::herkunft;
use crate::plattform::*;
use crate::skripte::{
    hebt_schranken_auf, im_skriptordner, inhalt_zaehlt, skriptmod, EINSTELLUNG_HOECHSTENS,
};
use crate::{Ergebnis, Fehler};
use reqwest::Url;
use salami_core::datei::{self, Pruefsumme};
use salami_core::pfade::name_pruefen;
use salami_core::{Fehler as Kern, Grund};
use salami_daten::modell::{Inhalt, InhaltArt, Lader, Quelle};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;
use std::sync::{Arc, Mutex};
use uuid::Uuid;

/// Beschreibungsdateien sind klein; Bilder als Base64 sprengen das nicht.
const INDEX_HOECHSTENS: u64 = 32 << 20;
/// Größere Jars gelten ohne Nachsehen als unbekannt.
const JAR_HOECHSTENS: u64 = 256 << 20;
/// Hier merkt sich der Launcher, welche Dateien aus dem Pack stammen.
pub(crate) const VERZEICHNIS: &str = ".salami-modpack.json";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Format {
    Mrpack,
    CurseForge,
    Salamipack,
    /// `.salamipack` aus einem Teilcode
    Geteilt,
}

/// Was der Spieler vor dem Import sieht.
#[derive(Clone, Debug, Serialize)]
pub struct Vorschau {
    pub format: Format,
    pub name: String,
    pub version: String,
    pub beschreibung: String,
    pub minecraft: String,
    pub lader: Lader,
    pub lader_version: Option<String>,
    pub inhalte: Vec<Inhalt>,
    /// Davon laut Pack abwählbar
    pub optional: Vec<Uuid>,
    /// Dateien, die im Archiv liegen oder einzeln dazugeladen werden
    pub dateien: Vec<String>,
    pub groesse_download: u64,
    pub groesse_entpackt: u64,
    /// Ausführbare Dateien und Skripte
    pub programme: Vec<String>,
    /// Mods, die keine Plattform kennt
    pub unbekannte_mods: Vec<String>,
    /// Bekannte Mods, die Skripte ohne Schranken oder Befehle des Systems ausführen
    pub skript_mods: Vec<String>,
    /// Rechner, von denen etwas kommt, das keine Plattform bestätigt. Auch `cdn.modrinth.com`: Dort liegt, was
    /// irgendwer hochgeladen hat, erst die Prüfsumme sagt, ob Modrinth die Datei kennt.
    pub fremde_quellen: Vec<String>,
    /// Aus Sicherheitsgründen weggelassen
    pub ignoriert: Vec<String>,
    /// Steht im Pack, ist aber nicht zu bekommen
    pub fehlt: Vec<String>,
    /// Jede einzelne Datei ist einer Plattform bekannt, auch die im Archiv
    pub alles_bekannt: bool,
}

impl Vorschau {
    pub fn braucht_zustimmung(&self) -> bool {
        !self.programme.is_empty()
            || !self.unbekannte_mods.is_empty()
            || !self.skript_mods.is_empty()
    }

    fn skriptmod_merken(&mut self, v: &Version) {
        if let Some(name) = skriptmod(v) {
            if !self.skript_mods.iter().any(|n| n == name) {
                self.skript_mods.push(name.into());
            }
        }
    }
}

/// Datei, die beim Import einzeln geladen wird und kein eigener Eintrag ist.
#[derive(Clone)]
pub(crate) struct Zusatz {
    pub pfad: String,
    pub adressen: Vec<String>,
    pub summe: Pruefsumme,
    pub groesse: u64,
    /// Einer Plattform bekannt oder in der Vorschau genannt
    pub geklaert: bool,
}

pub(crate) type Packarchiv = Archiv<BufReader<File>>;

/// Geöffnetes, geprüftes Pack.
pub struct Paket {
    pub(crate) archiv: Arc<Mutex<Packarchiv>>,
    pub(crate) summe: String,
    pub(crate) vorschau: Vorschau,
    /// Zielpfad → Eintrag im Archiv
    pub(crate) beilagen: BTreeMap<String, Eintrag>,
    pub(crate) zusaetze: Vec<Zusatz>,
    pub(crate) groessen: HashMap<Uuid, u64>,
    pub(crate) ausweich: HashMap<Uuid, Vec<String>>,
    /// Zuletzt, denn Windows löscht die Kopie erst, wenn das Archiv geschlossen ist.
    _kopie: Zwischen,
}

/// Der Spieler hat dem Inhalt genau dieses Packs zugestimmt.
#[derive(Debug)]
pub struct Zustimmung(pub(crate) String);

impl Paket {
    pub fn vorschau(&self) -> &Vorschau {
        &self.vorschau
    }

    /// Kam aus einem Teilcode; sonst gilt dasselbe wie für jedes Pack.
    pub fn als_geteilt(&mut self) {
        self.vorschau.format = Format::Geteilt;
    }

    /// `rueckfrage` muss ein natives Fenster zeigen, nie eines der Weboberfläche.
    pub fn zustimmen(&self, rueckfrage: impl FnOnce(&Vorschau) -> bool) -> Option<Zustimmung> {
        rueckfrage(&self.vorschau).then(|| Zustimmung(self.summe.clone()))
    }
}

fn kein_pack(grund: impl Into<Grund>) -> Fehler {
    Fehler::KeinPack {
        grund: grund.into(),
    }
}

fn unsicher(grund: impl Into<Grund>) -> Fehler {
    Fehler::PackUnsicher {
        grund: grund.into(),
    }
}

/// Ergebnis des Lesens ohne Netz.
struct Roh {
    archiv: Packarchiv,
    summe: String,
    vorschau: Vorschau,
    beilagen: BTreeMap<String, Eintrag>,
    eintraege: Eintraege,
    /// Mods in den Beilagen; ohne Spur sind sie zu groß zum Nachsehen.
    jars: Vec<(String, Option<Spur>)>,
}

enum Eintraege {
    Mrpack(Vec<Indexdatei>),
    CurseForge(Vec<Manifestdatei>),
    Salami(Vec<Value>),
}

struct Indexdatei {
    pfad: String,
    adressen: Vec<String>,
    sha1: String,
    sha512: String,
    groesse: u64,
    optional: bool,
}

#[derive(Deserialize)]
struct Manifestdatei {
    #[serde(rename = "projectID")]
    projekt: u64,
    #[serde(rename = "fileID")]
    datei: u64,
    #[serde(default = "ja")]
    required: bool,
}

fn ja() -> bool {
    true
}

impl Dienste {
    /// Prüft das Pack und löst seine Inhalte auf. Ändert nichts am Profil.
    pub async fn paket_oeffnen(&self, datei: &Path) -> Ergebnis<Paket> {
        let kopie = Zwischen::neben(&self.mods.join("pack"))?;
        let (quelle, pfad) = (datei.to_owned(), kopie.pfad.clone());
        let rechner = self.pack_rechner.clone();
        let roh = im_hintergrund(move || {
            datei::kopieren(&quelle, &pfad)?;
            lesen(&pfad, &rechner)
        })
        .await?;
        let mut p = Paket {
            _kopie: kopie,
            archiv: Arc::new(Mutex::new(roh.archiv)),
            summe: roh.summe,
            vorschau: roh.vorschau,
            beilagen: roh.beilagen,
            zusaetze: vec![],
            groessen: HashMap::new(),
            ausweich: HashMap::new(),
        };
        match roh.eintraege {
            Eintraege::Mrpack(l) => self.mrpack_aufloesen(&mut p, l).await?,
            Eintraege::CurseForge(l) => self.manifest_aufloesen(&mut p, l).await?,
            Eintraege::Salami(l) => self.salami_aufloesen(&mut p, l).await?,
        }
        let nur_mods = roh.jars.len() == p.beilagen.len();
        self.jars_pruefen(&mut p, roh.jars).await;
        let v = &mut p.vorschau;
        let mut quellen: Vec<(&String, bool)> = vec![];
        for i in &v.inhalte {
            if let Quelle::Url { url, .. } = &i.source {
                quellen.push((url, false));
            }
        }
        for z in &mut p.zusaetze {
            quellen.extend(z.adressen.first().map(|a| (a, z.geklaert)));
            v.dateien.push(z.pfad.clone());
            // Einstellungen, deren Inhalt zählt, sind vor dem Laden nicht zu beurteilen.
            if ist_programm(&z.pfad, None) || inhalt_zaehlt(&falten(&z.pfad)) {
                v.programme.push(z.pfad.clone());
                z.geklaert = true;
            } else if !z.geklaert && ist_mod(&z.pfad, None) {
                v.unbekannte_mods.push(z.pfad.clone());
                z.geklaert = true;
            }
        }
        for (q, bekannt) in quellen {
            let r = Url::parse(q)
                .ok()
                .and_then(|u| u.host_str().map(str::to_owned));
            let fremd = |r: &String| !(bekannt && r == "cdn.modrinth.com");
            if let Some(r) = r.filter(|r| fremd(r) && !v.fremde_quellen.contains(r)) {
                v.fremde_quellen.push(r);
            }
        }
        v.alles_bekannt = nur_mods && !v.braucht_zustimmung() && v.fremde_quellen.is_empty();
        v.groesse_download =
            p.groessen.values().sum::<u64>() + p.zusaetze.iter().map(|z| z.groesse).sum::<u64>();
        Ok(p)
    }

    async fn titel(&self, versionen: &[&Version]) -> HashMap<(Plattform, String), Kurzinfo> {
        let mut alle = HashMap::new();
        for p in [Plattform::Modrinth, Plattform::CurseForge] {
            let ids: HashSet<String> = versionen
                .iter()
                .filter(|v| v.plattform == p)
                .map(|v| v.projekt.clone())
                .collect();
            let ids: Vec<String> = ids.into_iter().collect();
            // Nur für die Anzeige; ohne Antwort steht dort der Dateiname.
            for i in self.projekte(p, &ids).await.unwrap_or_default() {
                alle.insert((p, i.projekt.clone()), i);
            }
        }
        alle
    }

    async fn mrpack_aufloesen(&self, p: &mut Paket, l: Vec<Indexdatei>) -> Ergebnis<()> {
        let spuren: Vec<Spur> = l
            .iter()
            .map(|d| Spur {
                sha1: d.sha1.clone(),
                fingerabdruck: 0,
            })
            .collect();
        // Nur Modrinth: Der Index enthält keinen Fingerabdruck für CurseForge.
        let erkannt = crate::modrinth::erkennen(&self.modrinth, &spuren)
            .await
            .unwrap_or_else(|_| vec![None; l.len()]);
        let titel = self
            .titel(&erkannt.iter().flatten().collect::<Vec<_>>())
            .await;
        for (d, v) in l.into_iter().zip(erkannt) {
            // Ein Treffer zählt nur, wenn auch die starke Prüfsumme stimmt.
            let v = v.filter(|v| v.datei.sha512.as_ref() == Some(&d.sha512));
            if let Some(v) = &v {
                p.vorschau.skriptmod_merken(v);
            }
            let Some((art, name, an)) = einordnen(&d.pfad) else {
                p.zusaetze.push(Zusatz {
                    pfad: d.pfad,
                    adressen: d.adressen,
                    summe: Pruefsumme::Sha512(d.sha512),
                    groesse: d.groesse,
                    geklaert: v.is_some(),
                });
                continue;
            };
            let mut i = match &v {
                Some(v) => {
                    let t = titel.get(&(v.plattform, v.projekt.clone()));
                    v.inhalt(art, t.map_or(&name, |t| &t.titel))?
                }
                None => {
                    if art == InhaltArt::Mod {
                        p.vorschau.unbekannte_mods.push(d.pfad.clone());
                    }
                    let mut weitere = Map::new();
                    weitere.insert("file_hash_sha1".into(), json!(d.sha1));
                    weitere.insert("file_hash_sha512".into(), json!(d.sha512));
                    let mut i = Inhalt::neu(
                        art,
                        Quelle::Url {
                            url: d.adressen[0].clone(),
                            file_name: name.clone(),
                            weitere,
                        },
                    );
                    i.display_name = Some(name.clone());
                    p.ausweich.insert(i.id, d.adressen);
                    i
                }
            };
            i.enabled = an;
            // Mods und Pakete können im Pack anders heißen, Einstellungen verweisen auf den Namen dort.
            i.file_name = (i.dateiname() != Some(&name)).then_some(name);
            p.groessen.insert(i.id, d.groesse);
            if d.optional {
                p.vorschau.optional.push(i.id);
            }
            p.vorschau.inhalte.push(i);
        }
        Ok(())
    }

    async fn manifest_aufloesen(&self, p: &mut Paket, l: Vec<Manifestdatei>) -> Ergebnis<()> {
        let ids: Vec<String> = l.iter().map(|d| d.datei.to_string()).collect();
        let versionen = self.versionen_nach_id(Plattform::CurseForge, &ids).await?;
        let titel = self.titel(&versionen.iter().collect::<Vec<_>>()).await;
        for d in l {
            let projekt = d.projekt.to_string();
            let v = versionen
                .iter()
                .find(|v| v.id == d.datei.to_string() && v.projekt == projekt);
            let info = titel.get(&(Plattform::CurseForge, projekt));
            let name = info.map(|i| i.titel.clone());
            let art = match info.map(|i| i.bereich) {
                Some(Some(Bereich::Mod)) => InhaltArt::Mod,
                Some(Some(Bereich::Ressourcenpaket)) => InhaltArt::Ressourcenpaket,
                Some(Some(Bereich::Shader)) => InhaltArt::Shader,
                Some(Some(Bereich::Datenpaket)) => InhaltArt::Datenpaket,
                // Ohne Auskunft entscheidet die Endung.
                None if v.is_some_and(|v| v.datei.name.ends_with(".jar")) => InhaltArt::Mod,
                _ => {
                    p.vorschau
                        .fehlt
                        .push(name.unwrap_or_else(|| format!("CurseForge {}", d.datei)));
                    continue;
                }
            };
            let Some(v) = v else {
                p.vorschau
                    .fehlt
                    .push(name.unwrap_or_else(|| format!("CurseForge {}", d.datei)));
                continue;
            };
            p.vorschau.skriptmod_merken(v);
            let i = v.inhalt(art, name.as_ref().unwrap_or(&v.datei.name))?;
            p.groessen.insert(i.id, v.datei.groesse.unwrap_or(0));
            if !d.required {
                p.vorschau.optional.push(i.id);
            }
            p.vorschau.inhalte.push(i);
        }
        // Größe 0 heißt unbekannt und darf die Prüfung beim Laden nicht stören.
        p.groessen.retain(|_, g| *g > 0);
        Ok(())
    }

    /// Angaben im Profil sind nur Behauptungen: Was eine Plattform kennt, wird dort neu geholt.
    async fn salami_aufloesen(&self, p: &mut Paket, l: Vec<Value>) -> Ergebnis<()> {
        let mut eintraege = vec![];
        for w in l {
            let name = |w: &Value| {
                let n = w["display_name"]
                    .as_str()
                    .or(w["source"]["file_name"].as_str());
                n.unwrap_or("?").to_owned()
            };
            match serde_json::from_value::<Inhalt>(w.clone()) {
                Ok(i) => eintraege.push(i),
                Err(_) => p.vorschau.fehlt.push(name(&w)),
            }
        }
        let mut versionen: Vec<Version> = vec![];
        for plattform in [Plattform::Modrinth, Plattform::CurseForge] {
            let ids: Vec<String> = eintraege
                .iter()
                .filter_map(herkunft)
                .filter(|(s, _)| s.0 == plattform)
                .map(|(_, v)| v)
                .collect();
            match self.versionen_nach_id(plattform, &ids).await {
                Ok(v) => versionen.extend(v),
                Err(Fehler::KeinSchluessel) => {}
                Err(e) => return Err(e),
            }
        }
        // Manche Versionen haben mehrere Dateien; die Prüfsumme sagt, welche gemeint ist.
        let spuren: Vec<Spur> = eintraege
            .iter()
            .filter_map(|i| match &i.source {
                Quelle::Modrinth {
                    file_hash_sha1: Some(s),
                    ..
                } => Some(Spur {
                    sha1: s.to_lowercase(),
                    fingerabdruck: 0,
                }),
                _ => None,
            })
            .collect();
        let genau: Vec<Version> = if spuren.is_empty() {
            vec![]
        } else {
            let e = crate::modrinth::erkennen(&self.modrinth, &spuren).await;
            e.unwrap_or_default().into_iter().flatten().collect()
        };
        for e in eintraege {
            let titel = e.display_name.as_deref().or(e.dateiname());
            let titel = titel.unwrap_or("?").to_owned();
            let mut i = match (&e.source, herkunft(&e)) {
                (q, Some(((plattform, projekt), id))) => {
                    let passt = |v: &&Version| {
                        v.plattform == plattform && v.projekt == projekt && v.id == id
                    };
                    let sha1 = match q {
                        Quelle::Modrinth { file_hash_sha1, .. }
                        | Quelle::CurseForge { file_hash_sha1, .. } => file_hash_sha1.clone(),
                        _ => None,
                    };
                    let v = genau
                        .iter()
                        .filter(|v| v.datei.sha1 == sha1)
                        .find(passt)
                        .or_else(|| versionen.iter().find(passt));
                    match (v, q) {
                        (Some(v), _) => {
                            p.vorschau.skriptmod_merken(v);
                            let i = v.inhalt(e.kind, &titel)?;
                            if let Some(g) = v.datei.groesse {
                                p.groessen.insert(i.id, g);
                            }
                            i
                        }
                        // Ohne CurseForge-Schlüssel bleibt der Weg von Hand, geprüft mit der Angabe im Pack.
                        (
                            None,
                            Quelle::CurseForge {
                                project_id,
                                file_id,
                                file_name,
                                ..
                            },
                        ) if self.cf().is_err() && sha1.is_some() => {
                            p.vorschau.unbekannte_mods.push(titel.clone());
                            Inhalt::neu(
                                e.kind,
                                Quelle::CurseForge {
                                    project_id: *project_id,
                                    file_id: *file_id,
                                    file_name: file_name.clone(),
                                    download_url: None,
                                    file_hash_sha1: sha1,
                                    file_fingerprint: None,
                                    weitere: Default::default(),
                                },
                            )
                        }
                        _ => {
                            p.vorschau.fehlt.push(titel);
                            continue;
                        }
                    }
                }
                (
                    Quelle::Url {
                        url,
                        file_name,
                        weitere,
                    },
                    _,
                ) => {
                    if !adresse_erlaubt(url, &self.pack_rechner) {
                        p.vorschau.ignoriert.push(url.clone());
                        continue;
                    }
                    p.vorschau.unbekannte_mods.push(titel.clone());
                    let mut weitere = weitere.clone();
                    weitere.retain(|k, _| k.starts_with("file_hash_sha"));
                    Inhalt::neu(
                        e.kind,
                        Quelle::Url {
                            url: url.clone(),
                            file_name: file_name.clone(),
                            weitere,
                        },
                    )
                }
                (Quelle::Local { file_name, .. }, _) => {
                    let da = |n: &String| {
                        let n = n.strip_suffix(AUS).unwrap_or(n);
                        n.rsplit('/').next() == Some(file_name.trim_end_matches(AUS))
                    };
                    if !p.beilagen.keys().any(da) {
                        p.vorschau.fehlt.push(titel);
                    }
                    continue;
                }
                _ => {
                    p.vorschau.fehlt.push(titel);
                    continue;
                }
            };
            if !i.dateiname().is_some_and(crate::archiv::name_erlaubt) {
                return Err(unsicher((
                    format!("Dateiname {:?}", i.dateiname()),
                    format!("file name {:?}", i.dateiname()),
                )));
            }
            i.enabled = e.enabled;
            i.updates_enabled = e.updates_enabled;
            i.display_name = Some(titel);
            i.version = i.version.or(e.version);
            p.vorschau.inhalte.push(i);
        }
        Ok(())
    }

    async fn jars_pruefen(&self, p: &mut Paket, jars: Vec<(String, Option<Spur>)>) {
        let (mit, ohne): (Vec<_>, Vec<_>) = jars.into_iter().partition(|(_, s)| s.is_some());
        let spuren: Vec<Spur> = mit.iter().filter_map(|(_, s)| s.clone()).collect();
        // Fällt eine Plattform aus, bleibt die Mod unbekannt und braucht die Zustimmung.
        let erkannt = self.erkennen(&spuren).await.versionen;
        for v in erkannt.iter().flatten() {
            p.vorschau.skriptmod_merken(v);
        }
        let fremd = mit
            .into_iter()
            .zip(erkannt)
            .filter(|(_, v)| v.is_none())
            .map(|(j, _)| j);
        let namen = fremd.chain(ohne).map(|(pfad, _)| pfad);
        p.vorschau.unbekannte_mods.extend(namen);
    }
}

/// `mods/x.jar` und direkt liegende Pakete werden Einträge, alles andere bleibt eine Datei.
fn einordnen(pfad: &str) -> Option<(InhaltArt, String, bool)> {
    let (ordner, name) = pfad.split_once('/')?;
    let sauber = name.strip_suffix(AUS).unwrap_or(name);
    let art = match ordner {
        "mods" => InhaltArt::Mod,
        "resourcepacks" => InhaltArt::Ressourcenpaket,
        "shaderpacks" => InhaltArt::Shader,
        "datapacks" => InhaltArt::Datenpaket,
        _ => return None,
    };
    let endung = if art == InhaltArt::Mod {
        ".jar"
    } else {
        ".zip"
    };
    (!name.contains('/') && sauber.ends_with(endung)).then(|| {
        debug_assert!(art == InhaltArt::Mod || ordner_fuer(art) == ordner);
        (art, sauber.to_owned(), sauber == name)
    })
}

/// Verschlüsselt und von einem Rechner der Liste. `127.0.0.1` steht dort nur in Tests.
fn adresse_erlaubt(url: &str, rechner: &[String]) -> bool {
    Url::parse(url).is_ok_and(|u| {
        let r = u.host_str().unwrap_or_default();
        let lokal = r == "127.0.0.1";
        rechner.iter().any(|x| x == r)
            && u.username().is_empty()
            && u.password().is_none()
            && (u.scheme() == "https" && u.port().is_none() || lokal && u.scheme() == "http")
    })
}

/// Dateien, mit denen der Launcher selbst arbeitet. Ein Pack darf sie nicht mitbringen.
pub(crate) fn launcherdatei(pfad: &str) -> bool {
    let klein = falten(pfad);
    let mut teile = klein.split('/');
    let (erster, zweiter) = (teile.next().unwrap_or_default(), teile.next());
    erster.starts_with(".salami")
        || erster == "mods"
            && zweiter.is_some_and(|z| {
                z == VERWALTET
                    || teile.next().is_some() && (z.starts_with("salami-") || z.starts_with("nrc-"))
            })
}

/// So vergleichen Windows und macOS Namen: ohne Groß und Klein, `ſ` gleich `s`, und macOS übergeht unsichtbare Zeichen.
fn falten(pfad: &str) -> String {
    let unsichtbar = |c: &char| matches!(c, '\u{200c}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{206a}'..='\u{206f}' | '\u{feff}');
    let sichtbar: String = pfad.chars().filter(|c| !unsichtbar(c)).collect();
    sichtbar.to_uppercase().to_lowercase()
}

pub(crate) fn endung(name: &str) -> &str {
    let name = name.rsplit('/').next().unwrap_or(name);
    name.rsplit_once('.').map_or("", |(_, e)| e)
}

/// Programm oder Skript; der Anfang fehlt, solange die Datei nicht geladen ist.
fn ist_programm(pfad: &str, anfang: Option<[u8; 4]>) -> bool {
    const ENDUNGEN: [&str; 54] = [
        "app",
        "appimage",
        "application",
        "bash",
        "bat",
        "chm",
        "class",
        "cmd",
        "com",
        "command",
        "cpl",
        "csh",
        "desktop",
        "dll",
        "dmg",
        "dylib",
        "exe",
        "fish",
        "hta",
        "jnlp",
        "jse",
        "ksh",
        "kts",
        "lnk",
        "msc",
        "msi",
        "msix",
        "msp",
        "pif",
        "pkg",
        "pl",
        "ps1",
        "psm1",
        "py",
        "pyj",
        "pyw",
        "pyz",
        "rb",
        "reg",
        "run",
        "scf",
        "scr",
        "sct",
        "sh",
        "so",
        "url",
        "vb",
        "vbe",
        "vbs",
        "ws",
        "wsc",
        "wsf",
        "wsh",
        "zsh",
    ];
    let name = falten(pfad);
    let name = name.trim_end_matches(AUS);
    ENDUNGEN.contains(&endung(name)) || im_skriptordner(name) || anfang.is_some_and(programmanfang)
}

/// Datei, aus der das Spiel oder der Launcher Code laden kann
fn ist_mod(pfad: &str, anfang: Option<[u8; 4]>) -> bool {
    /// Außer `mods` alte Forge-Ordner und Zwischenspeicher der Modlader, die ihnen ungeprüft glauben
    const ORDNER: [&str; 11] = [
        "mods",
        EIGENE_MODS,
        "coremods",
        "jarmods",
        "lib",
        "libraries",
        "versions",
        "natives",
        ".fabric",
        ".quilt",
        ".connector",
    ];
    /// Liegen in echten Packs zwischen den Mods und werden nie als Mod geladen.
    const BEIWERK: [&str; 22] = [
        "cfg",
        "conf",
        "csv",
        "dat",
        "gif",
        "html",
        "ini",
        "jpeg",
        "jpg",
        "json",
        "json5",
        "lang",
        "log",
        "md",
        "mcmeta",
        "ogg",
        "png",
        "properties",
        "toml",
        "txt",
        "yaml",
        "yml",
    ];
    let name = falten(pfad);
    let name = name.trim_end_matches(AUS);
    let Some((ordner, rest)) = name.split_once('/') else {
        return name.ends_with(".jar");
    };
    name.ends_with(".jar")
        || ORDNER.contains(&ordner)
            && (!BEIWERK.contains(&endung(rest))
                // Altes Forge lädt, was in dieser Liste steht, auch von außerhalb.
                || rest.ends_with("mod_list.json")
                || anfang.is_some_and(|a| a.starts_with(b"PK")))
}

fn programmanfang(a: [u8; 4]) -> bool {
    a.starts_with(b"MZ")
        || a.starts_with(b"#!")
        || matches!(
            &a,
            b"\x7fELF"
                | b"\xca\xfe\xba\xbe"
                | b"\xca\xfe\xba\xbf"
                | b"\xcf\xfa\xed\xfe"
                | b"\xce\xfa\xed\xfe"
                | b"\xfe\xed\xfa\xcf"
                | b"\xfe\xed\xfa\xce"
        )
}

/// Erst nach dem Laden zeigt sich, ob eine Datei hält, was ihr Name verspricht. Was in der Vorschau nicht als
/// Programm oder Mod stand, darf auch keines sein.
pub(crate) fn getarnt(pfad: &str, datei: &Path) -> Ergebnis<()> {
    let fehler = |e| Fehler::datei(datei, e);
    let mut anfang = vec![];
    let quelle = File::open(datei).map_err(fehler)?;
    quelle.take(4).read_to_end(&mut anfang).map_err(fehler)?;
    anfang.resize(4, 0);
    let anfang = anfang.try_into().ok();
    if ist_programm(pfad, anfang) || ist_mod(pfad, anfang) {
        return Err(unsicher((
            format!("{pfad:?} ist ein getarntes Programm"),
            format!("{pfad:?} is a program in disguise"),
        )));
    }
    Ok(())
}

fn lesen(pfad: &Path, rechner: &[String]) -> Ergebnis<Roh> {
    let summe = datei::sha512_datei(pfad)?;
    let mut archiv = Archiv::oeffnen(pfad, &PACK)?;
    let mut json = |name: &str| -> Ergebnis<Option<Value>> {
        let Some(e) = archiv.finden(name) else {
            return Ok(None);
        };
        let daten = archiv.lesen(&e, INDEX_HOECHSTENS)?;
        let text = daten.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&daten);
        serde_json::from_slice(text)
            .map(Some)
            .map_err(|e| kein_pack(format!("{name}: {e}")))
    };
    let (mut vorschau, eintraege, ebenen) = if let Some(j) = json("modrinth.index.json")? {
        mrpack(j, rechner)?
    } else if let Some(j) = json("manifest.json")? {
        manifest(j)?
    } else if let Some(j) = json("profile.json")? {
        salamipack(j)?
    } else {
        return Err(kein_pack((
            "keine Beschreibung gefunden",
            "no description found",
        )));
    };
    name_pruefen(&vorschau.minecraft)?;
    if let Some(v) = &vorschau.lader_version {
        name_pruefen(v)?;
    }

    let mut beilagen: BTreeMap<String, Eintrag> = BTreeMap::new();
    for ebene in ebenen {
        for e in &archiv.dateien {
            let Some(ziel) = e
                .pfad
                .strip_prefix(&ebene)
                .and_then(|r| r.strip_prefix('/'))
            else {
                continue;
            };
            if launcherdatei(ziel) {
                vorschau.ignoriert.push(ziel.into());
                continue;
            }
            // Spätere Ebenen ersetzen frühere, auch bei anderer Groß- und Kleinschreibung.
            let gefaltet = falten(ziel);
            beilagen.retain(|p, _| falten(p) != gefaltet);
            beilagen.insert(ziel.into(), e.clone());
        }
    }
    let mut jars = vec![];
    for (ziel, e) in &beilagen {
        let anfang = archiv.anfang(e)?;
        let gefaltet = falten(ziel);
        if ist_programm(ziel, Some(anfang))
            || inhalt_zaehlt(&gefaltet)
                && (e.groesse > EINSTELLUNG_HOECHSTENS
                    || hebt_schranken_auf(&gefaltet, &archiv.lesen(e, EINSTELLUNG_HOECHSTENS)?))
        {
            vorschau.programme.push(ziel.clone());
        }
        if ist_mod(ziel, Some(anfang)) {
            let spur = if e.groesse <= JAR_HOECHSTENS {
                Some(Spur::von_bytes(&archiv.lesen(e, JAR_HOECHSTENS)?))
            } else {
                None
            };
            jars.push((ziel.clone(), spur));
        }
        vorschau.groesse_entpackt += e.groesse;
        vorschau.dateien.push(ziel.clone());
    }
    Ok(Roh {
        archiv,
        summe,
        vorschau,
        beilagen,
        eintraege,
        jars,
    })
}

type Gelesen = (Vorschau, Eintraege, Vec<String>);

fn leer(format: Format, minecraft: String) -> Vorschau {
    Vorschau {
        format,
        name: String::new(),
        version: String::new(),
        beschreibung: String::new(),
        minecraft,
        lader: Lader::Vanilla,
        lader_version: None,
        inhalte: vec![],
        optional: vec![],
        dateien: vec![],
        groesse_download: 0,
        groesse_entpackt: 0,
        programme: vec![],
        unbekannte_mods: vec![],
        skript_mods: vec![],
        fremde_quellen: vec![],
        ignoriert: vec![],
        fehlt: vec![],
        alles_bekannt: false,
    }
}

/// Aufbau nach „Modrinth Modpack Format (.mrpack)“ in der Modrinth-Hilfe.
fn mrpack(j: Value, rechner: &[String]) -> Ergebnis<Gelesen> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Index {
        format_version: u32,
        game: String,
        #[serde(default)]
        version_id: String,
        name: String,
        summary: Option<String>,
        files: Vec<Datei>,
        dependencies: BTreeMap<String, String>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Datei {
        path: String,
        hashes: HashMap<String, String>,
        env: Option<Umgebung>,
        downloads: Vec<String>,
        file_size: u64,
    }
    #[derive(Deserialize)]
    struct Umgebung {
        client: Option<String>,
    }
    let i: Index = serde_json::from_value(j).map_err(|e| kein_pack(e.to_string()))?;
    if i.format_version != 1 || i.game != "minecraft" {
        return Err(kein_pack(("unbekannte Fassung", "unknown format version")));
    }
    let mut v = leer(
        Format::Mrpack,
        i.dependencies
            .get("minecraft")
            .cloned()
            .ok_or_else(|| kein_pack(("keine Minecraft-Version", "no Minecraft version")))?,
    );
    for (name, version) in i.dependencies {
        let lader = match name.as_str() {
            "minecraft" => continue,
            "fabric-loader" => Lader::Fabric,
            "quilt-loader" => Lader::Quilt,
            "forge" => Lader::Forge,
            "neoforge" => Lader::NeoForge,
            _ => {
                return Err(kein_pack((
                    format!("unbekannter Loader {name:?}"),
                    format!("unknown loader {name:?}"),
                )))
            }
        };
        if v.lader != Lader::Vanilla {
            return Err(kein_pack(("zwei Loader", "two loaders")));
        }
        v.lader = lader;
        v.lader_version = Some(version);
    }
    v.name = i.name;
    v.version = i.version_id;
    v.beschreibung = i.summary.unwrap_or_default();
    let mut dateien = vec![];
    let mut gesehen = HashSet::new();
    for d in i.files {
        let pfad = pfad_pruefen(&d.path)?;
        let client = d.env.and_then(|e| e.client);
        if client.as_deref() == Some("unsupported") {
            continue;
        }
        if launcherdatei(&pfad) {
            v.ignoriert.push(pfad);
            continue;
        }
        if !gesehen.insert(falten(&pfad)) {
            return Err(unsicher((
                format!("doppelter Pfad {pfad:?}"),
                format!("duplicate path {pfad:?}"),
            )));
        }
        let summe = |art: &str, laenge| {
            d.hashes
                .get(art)
                .filter(|s| s.len() == laenge && s.bytes().all(|b| b.is_ascii_hexdigit()))
                .map(|s| s.to_lowercase())
                .ok_or_else(|| {
                    unsicher((
                        format!("keine Prüfsumme für {pfad:?}"),
                        format!("no checksum for {pfad:?}"),
                    ))
                })
        };
        let (sha1, sha512) = (summe("sha1", 40)?, summe("sha512", 128)?);
        let adressen: Vec<String> = d
            .downloads
            .iter()
            .filter(|u| adresse_erlaubt(u, rechner))
            .cloned()
            .collect();
        if adressen.is_empty() {
            return Err(unsicher((
                format!("fremde Download-Adresse für {pfad:?}"),
                format!("unknown download address for {pfad:?}"),
            )));
        }
        dateien.push(Indexdatei {
            pfad,
            adressen,
            sha1,
            sha512,
            groesse: d.file_size,
            optional: client.as_deref() == Some("optional"),
        });
    }
    let ebenen = ["overrides", "client-overrides"].map(Into::into).to_vec();
    Ok((v, Eintraege::Mrpack(dateien), ebenen))
}

fn manifest(j: Value) -> Ergebnis<Gelesen> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Manifest {
        minecraft: Spiel,
        manifest_type: String,
        #[serde(default)]
        name: String,
        version: Option<String>,
        #[serde(default)]
        files: Vec<Manifestdatei>,
        overrides: Option<String>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Spiel {
        version: String,
        #[serde(default)]
        mod_loaders: Vec<Loader>,
    }
    #[derive(Deserialize)]
    struct Loader {
        id: String,
        #[serde(default)]
        primary: bool,
    }
    let m: Manifest = serde_json::from_value(j).map_err(|e| kein_pack(e.to_string()))?;
    if m.manifest_type != "minecraftModpack" {
        return Err(kein_pack((
            "kein Minecraft-Modpack",
            "not a Minecraft modpack",
        )));
    }
    let mut v = leer(Format::CurseForge, m.minecraft.version);
    let l = &m.minecraft.mod_loaders;
    if let Some(l) = l.iter().find(|l| l.primary).or(l.first()) {
        let (name, version) = l.id.split_once('-').unwrap_or((&l.id, ""));
        v.lader = name.parse().map_err(|e: String| kein_pack(e))?;
        v.lader_version = (!version.is_empty()).then(|| version.to_owned());
    }
    v.name = m.name;
    v.version = m.version.unwrap_or_default();
    let ebene = pfad_pruefen(m.overrides.as_deref().unwrap_or("overrides"))?;
    Ok((v, Eintraege::CurseForge(m.files), vec![ebene]))
}

fn salamipack(j: Value) -> Ergebnis<Gelesen> {
    #[derive(Deserialize)]
    struct Profil {
        name: String,
        game_version: String,
        loader: Lader,
        loader_version: Option<String>,
        description: Option<String>,
        #[serde(default)]
        mods: Vec<Value>,
        /// Ressourcenpakete, Shader und Datenpakete; alte Launcher kennen das Feld nicht.
        #[serde(default)]
        contents: Vec<Value>,
        #[serde(default)]
        settings: Value,
        #[serde(flatten)]
        weitere: Map<String, Value>,
    }
    let p: Profil = serde_json::from_value(j).map_err(|e| kein_pack(e.to_string()))?;
    let mut v = leer(Format::Salamipack, p.game_version);
    v.lader = p.loader;
    let s = &p.settings;
    let fest = s["overwrite_loader_versions"][p.loader.als_text()]
        .as_str()
        .or_else(|| s["overwrite_loader_version"].as_str())
        .filter(|_| s["use_overwrite_loader_version"] == true);
    v.lader_version = fest.map(str::to_owned).or(p.loader_version);
    v.name = p.name;
    v.beschreibung = p.description.unwrap_or_default();
    // Nichts davon kommt ins Profil; der Spieler soll aber wissen, dass es drinstand.
    let heikel = |k: &str| {
        [
            "java_path",
            "jvm_args",
            "game_args",
            "quick_play",
            "hook",
            "command",
            "wrapper",
            "launch",
            "exit",
        ]
        .iter()
        .any(|h| k.contains(h))
    };
    let gesetzt = |w: &Value| match w {
        Value::Null | Value::Bool(_) => false,
        Value::String(s) => !s.is_empty(),
        Value::Array(l) => !l.is_empty(),
        Value::Object(o) => o.values().any(|w| !w.is_null()),
        _ => true,
    };
    for (k, w) in p.weitere.iter().chain(s.as_object().into_iter().flatten()) {
        if heikel(k) && gesetzt(w) {
            v.ignoriert.push(k.clone());
        }
    }
    let alle = [p.mods, p.contents].concat();
    Ok((v, Eintraege::Salami(alle), vec!["overrides".into()]))
}

pub(crate) async fn im_hintergrund<T: Send + 'static>(
    arbeit: impl FnOnce() -> Ergebnis<T> + Send + 'static,
) -> Ergebnis<T> {
    tokio::task::spawn_blocking(arbeit)
        .await
        .map_err(|e| Kern::Start {
            grund: e.to_string().into(),
        })?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adressen() {
        let r = crate::Adressen::default().pack_rechner;
        for gut in [
            "https://cdn.modrinth.com/data/a/versions/b/c.jar",
            "https://github.com/a/b/releases/download/1/c.jar",
        ] {
            assert!(adresse_erlaubt(gut, &r), "{gut}");
        }
        for boese in [
            "http://cdn.modrinth.com/a",
            "https://cdn.modrinth.com.boese.de/a",
            "https://cdn.modrinth.com@boese.de/a",
            "https://x@cdn.modrinth.com/a",
            "https://cdn.modrinth.com:8443/a",
            "file:///etc/passwd",
            "http://127.0.0.1/a",
            "https://edge.forgecdn.net/a",
            "",
        ] {
            assert!(!adresse_erlaubt(boese, &r), "{boese}");
        }
    }

    #[test]
    fn einordnung() {
        assert_eq!(
            einordnen("mods/a.jar.disabled"),
            Some((InhaltArt::Mod, "a.jar".into(), false))
        );
        assert_eq!(
            einordnen("resourcepacks/b.zip"),
            Some((InhaltArt::Ressourcenpaket, "b.zip".into(), true))
        );
        for keine in ["mods/1.12/a.jar", "mods/a.zip", "config/a.jar", "a.jar"] {
            assert_eq!(einordnen(keine), None, "{keine}");
        }
        for p in [
            ".salami-modpack.json",
            "mods/salami-1.21/x.jar",
            "Mods/.salami-managed-mods.json",
        ] {
            assert!(launcherdatei(p), "{p}");
        }
        assert!(launcherdatei("modſ/Salami-1/x.jar"));
        assert!(!launcherdatei("mods/salami-extra.jar") && !launcherdatei("config/salami/x"));
    }

    #[test]
    fn code_erkennen() {
        for p in [
            "a.jar",
            "config/tief/a.JAR",
            "mods/1.12.2/a.jar",
            "Mods/a.zip",
            "mods/a.litemod",
            "mods/a.jar.disabled",
            "mods/a.JAR.Disabled.disabled",
            "custom_modſ/a.zip",
            "mo\u{200d}ds/a.zip",
            "mods/a.ja\u{200c}r",
            "coremods/a.zip",
            ".fabric/processedMods/a",
            "mods/1.7.10/mod_list.json",
        ] {
            assert!(ist_mod(p, None), "{p:?}");
        }
        for p in [
            "config/a.json",
            "config/pack.zip",
            "resourcepacks/a.zip",
            "mods/.index/sodium.pw.toml",
            "mods/LIESMICH.txt",
            "kubejs/startup_scripts/a.js",
            "config/fabric_loader_dependencies.json",
            "modsammlung/x.zip",
            "minescript.txt",
            "config/minescript-farben.json",
            "data/computercraft/lua/a.lua",
            "config/hollowengine/keymap.json",
        ] {
            assert!(!ist_mod(p, Some(*b"abcd")), "{p:?}");
            assert!(!ist_programm(p, Some(*b"abcd")), "{p:?}");
        }
        assert!(ist_mod("mods/liesmich.txt", Some(*b"PK\x03\x04")));
        assert!(!ist_mod("config/liesmich.txt", Some(*b"PK\x03\x04")));
        for p in [
            "start.BAT",
            "x/a.exe.disabled",
            "SDL3.dll",
            "config/jsMacros/Macros/a.js",
            "minescript/config.txt",
            "Mineſcript/tief/er/a.txt",
            "mine\u{200d}script/system/a.json",
            "skripte/start.PYJ",
            "minescript/a.txt.disabled",
            "config/ChatTriggers/modules/a/index.js",
            "hollowengine/scripts/a.kts",
            "saves/Neue Welt/customnpcs/scripts/ecmascript/a.js",
            "config/worldedit/craftscripts/a.js",
        ] {
            assert!(ist_programm(p, None), "{p:?}");
        }
        assert!(ist_programm("bild.png", Some(*b"\x7fELF")));
    }
}
