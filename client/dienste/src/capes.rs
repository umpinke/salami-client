//! Eigene Capes: `salami_capes/capes.json` und je Cape ein PNG. Auch das Spiel schreibt hier
//! (`CapeLibrary.java`), deshalb gilt wie bei `cosmetics.json`: jede Änderung auf den neuesten Stand anwenden.

use crate::capebild::Capebild;
use crate::fehler::{Code, Ergebnis, Fehler};
use crate::netz::{self, Anfrage, Dienst};
use crate::{datei, sauber, sperren, Ereignis, Innen, Salami};
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};
use tokio::time::Instant;
use uuid::Uuid;

const VORGABE: &str = "builtin:neon";
const MITGELIEFERT: [&str; 2] = [VORGABE, "builtin:prism"];
const NAME: usize = 64;
const PRUEFSTAND_ALLE: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Pruefung {
    NichtEingereicht,
    WirdGeprueft,
    Angenommen,
    Abgelehnt,
    Unbekannt,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pruefstand {
    pub stand: Pruefung,
    pub grund: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Bewegung {
    pub bilder: u32,
    pub ms: u32,
    pub fassung: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct EigenesCape {
    pub id: String,
    pub name: String,
    pub created: i64,
    pub breite: u32,
    pub hoehe: u32,
    pub bild: Option<String>,
    pub bewegung: Option<Bewegung>,
    pub pruefung: Pruefstand,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Capesammlung {
    pub selected: Option<String>,
    pub capes: Vec<EigenesCape>,
}

type Dateimarke = Option<(SystemTime, u64)>;

pub(crate) struct Lager {
    pruefdatei: PathBuf,
    /// Bild-ID → was der Server zuletzt gesagt hat
    pruefung: Mutex<BTreeMap<String, Pruefstand>>,
    gefragt: Mutex<Option<Instant>>,
    laeuft: tokio::sync::Mutex<()>,
    /// Cape → Änderungszeit, Maße und Bild-ID; erspart das Entpacken bei jedem Lesen
    bilder: Mutex<HashMap<String, (Dateimarke, Option<Bildangaben>)>>,
    /// Stand der Datei nach dem letzten eigenen Schreiben
    eigene: Mutex<Dateimarke>,
}

type Bildangaben = (u32, u32, String);

impl Lager {
    pub fn oeffnen(ordner: &Path) -> Self {
        let pruefdatei = ordner.join("pruefung.json");
        Self {
            pruefung: Mutex::new(
                datei::json_lesen(&pruefdatei)
                    .ok()
                    .flatten()
                    .unwrap_or_default(),
            ),
            pruefdatei,
            gefragt: Default::default(),
            laeuft: Default::default(),
            bilder: Default::default(),
            eigene: Default::default(),
        }
    }

    /// Kam die Änderung der Datei vom Spiel?
    pub fn fremd_geaendert(&self, marke: Dateimarke) -> bool {
        *sperren(&self.eigene) != marke
    }
}

fn marke(pfad: &Path) -> Dateimarke {
    let m = fs::metadata(pfad).ok()?;
    Some((m.modified().ok()?, m.len()))
}

pub(crate) fn id_erlaubt(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

fn gibt_es_nicht() -> Fehler {
    Fehler::mit(
        Code::GibtEsNicht,
        [
            "Dieses Cape gibt es nicht mehr.",
            "",
            "This cape no longer exists.",
            "",
        ],
    )
}

/// Inhalt von `capes.json`; Unbekanntes darin bleibt beim Speichern erhalten.
struct Sammlung(Map<String, Value>);

impl Sammlung {
    fn eintraege(&self) -> impl Iterator<Item = (&str, &Value)> {
        let l = self.0.get("capes").and_then(Value::as_array);
        let l = l.into_iter().flatten();
        l.filter_map(|c| Some((c.get("id")?.as_str().filter(|i| id_erlaubt(i))?, c)))
    }

    fn hat(&self, id: &str) -> bool {
        self.eintraege().any(|(i, _)| i == id)
    }

    fn liste(&mut self) -> &mut Vec<Value> {
        let l = self.0.entry("capes").or_insert_with(|| json!([]));
        if !l.is_array() {
            *l = json!([]);
        }
        l.as_array_mut().expect("gerade gesetzt")
    }

    /// Wie das Spiel: Ohne Datei oder mit unbekannter Auswahl gilt Neon.
    fn auswahl(&self) -> Option<String> {
        match self.0.get("selected") {
            None if !self.0.contains_key("capes") => Some(VORGABE.into()),
            None | Some(Value::Null) => None,
            Some(w) => {
                let w = w.as_str().unwrap_or("");
                match w {
                    "" => None,
                    w if MITGELIEFERT.contains(&w) || self.hat(w) => Some(w.into()),
                    _ => Some(VORGABE.into()),
                }
            }
        }
    }

    fn dazu(&mut self, id: &str, name: &str) {
        // Zeit wie im Spiel als Text
        let neu = json!({ "id": id, "name": name, "created": crate::als_zeit(crate::jetzt()) });
        self.liste().push(neu);
        if !self.0.contains_key("selected") {
            self.0.insert("selected".into(), json!(VORGABE));
        }
    }
}

struct Regal {
    ordner: PathBuf,
}

impl Regal {
    fn datei(&self) -> PathBuf {
        self.ordner.join("capes.json")
    }

    fn png(&self, id: &str) -> PathBuf {
        self.ordner.join(format!("{id}.png"))
    }

    fn aus(&self, bytes: Option<&[u8]>) -> Sammlung {
        match bytes.map(serde_json::from_slice) {
            None => Sammlung(Map::new()),
            Some(Ok(o)) => Sammlung(o),
            // Beschädigt: Die Bilder sind noch da, nur Namen und Auswahl fehlen.
            Some(Err(_)) => self.aus_bildern(),
        }
    }

    fn aus_bildern(&self) -> Sammlung {
        let mut s = Sammlung(Map::from_iter([("selected".into(), json!(VORGABE))]));
        let mut ids: Vec<String> = fs::read_dir(&self.ordner)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| Some(e.file_name().to_str()?.strip_suffix(".png")?.to_owned()))
            .filter(|i| id_erlaubt(i))
            .collect();
        ids.sort();
        for id in ids {
            s.dazu(&id, "Cape");
        }
        s
    }

    fn lesen(&self) -> Ergebnis<Sammlung> {
        Ok(self.aus(datei::bytes(&self.datei())?.as_deref()))
    }

    fn aendern<T>(
        &self,
        l: &Lager,
        mut aenderung: impl FnMut(&mut Sammlung) -> Ergebnis<T>,
    ) -> Ergebnis<T> {
        static SCHREIBEN: Mutex<()> = Mutex::new(());
        let _eine = sperren(&SCHREIBEN);
        let pfad = self.datei();
        for _ in 0..20 {
            let bytes = datei::bytes(&pfad)?;
            let mut s = self.aus(bytes.as_deref());
            let raus = aenderung(&mut s)?;
            let kaputt = bytes
                .as_ref()
                .is_some_and(|b| serde_json::from_slice::<Map<String, Value>>(b).is_err());
            if kaputt {
                if datei::bytes(&pfad)? != bytes {
                    continue;
                }
                datei::beiseite(&pfad)?;
            }
            let erwartet = bytes.filter(|_| !kaputt);
            if datei::json_schreiben_wenn(&pfad, &s.0, erwartet)? {
                *sperren(&l.eigene) = marke(&pfad);
                return Ok(raus);
            }
        }
        Err(Fehler::Kern(salami_core::Fehler::datei(
            &pfad,
            "wird ständig von einem anderen Programm geändert",
        )))
    }

    /// Maße und Bild-ID, zwischengespeichert nach Änderungszeit
    fn angaben(&self, l: &Lager, id: &str) -> Option<Bildangaben> {
        let pfad = self.png(id);
        let m = marke(&pfad);
        if let Some((alt, a)) = sperren(&l.bilder).get(id) {
            if *alt == m {
                return a.clone();
            }
        }
        let bild = m.and_then(|(_, n)| {
            let klein = n <= crate::capebild::HOECHSTENS as u64;
            Capebild::lesen(&fs::read(&pfad).ok().filter(|_| klein)?).ok()
        });
        let a = bild.map(|b| (b.breite, b.hoehe, b.id()));
        sperren(&l.bilder).insert(id.into(), (m, a.clone()));
        a
    }
}

fn name_sauber(name: &str) -> Option<String> {
    let n = sauber(name.trim(), NAME);
    let n = n.trim();
    (!n.is_empty()).then(|| n.to_owned())
}

/// Woher ein neues Cape kommt. Der Dateiname dient als Vorschlag für den Namen.
pub enum Quelle {
    Datei(PathBuf),
    Png(Vec<u8>),
}

impl Innen {
    fn regal(&self) -> Regal {
        Regal {
            ordner: self.wurzel.join("salami_capes"),
        }
    }

    fn eigenes(&self, r: &Regal, id: &str, eintrag: &Value) -> EigenesCape {
        let a = r.angaben(&self.capes, id);
        let bild = a.as_ref().map(|a| a.2.clone());
        let created = match eintrag.get("created") {
            Some(Value::String(t)) => crate::zeit(t).unwrap_or(0),
            Some(Value::Number(n)) => match n.as_i64().unwrap_or(0) {
                s if s < 100_000_000_000 => s * 1000,
                ms => ms,
            },
            _ => 0,
        };
        let pruefung = bild
            .as_ref()
            .and_then(|b| sperren(&self.capes.pruefung).get(b).cloned());
        EigenesCape {
            id: id.into(),
            name: name_sauber(eintrag["name"].as_str().unwrap_or("")).unwrap_or("Cape".into()),
            created,
            breite: a.as_ref().map_or(0, |a| a.0),
            hoehe: a.as_ref().map_or(0, |a| a.1),
            bewegung: bild.as_ref().and_then(|b| self.galerie.bewegung(b)),
            bild,
            pruefung: pruefung.unwrap_or(Pruefstand {
                stand: Pruefung::Unbekannt,
                grund: None,
            }),
        }
    }

    /// Bild-ID → ID des eigenen Capes
    pub(crate) fn eigene_bilder(&self) -> Ergebnis<HashMap<String, String>> {
        let r = self.regal();
        let s = r.lesen()?;
        Ok(s.eintraege()
            .filter_map(|(id, _)| Some((r.angaben(&self.capes, id)?.2, id.to_owned())))
            .collect())
    }

    /// Legt ein geprüftes Bild an. Erst das Bild, dann der Eintrag: Geht dazwischen etwas schief, fehlt
    /// höchstens das Neue.
    pub(crate) fn cape_anlegen(
        &self,
        bild: &Capebild,
        name: &str,
        waehlen: bool,
        ersetzt: Option<&str>,
    ) -> Ergebnis<EigenesCape> {
        let r = self.regal();
        let id = Uuid::new_v4().to_string();
        let pfad = r.png(&id);
        datei::schreiben(&pfad, &bild.png())?;
        let angelegt = r.aendern(&self.capes, |s| {
            if let Some(alt) = ersetzt {
                if !s.hat(alt) {
                    return Err(gibt_es_nicht());
                }
            }
            s.dazu(&id, name);
            if let Some(alt) = ersetzt {
                let l = s.liste();
                let neu = l.pop().expect("gerade angelegt");
                if let Some(stelle) = l.iter().position(|c| c["id"] == alt) {
                    l[stelle] = neu;
                }
            }
            if waehlen || ersetzt.is_some_and(|alt| s.0.get("selected") == Some(&json!(alt))) {
                s.0.insert("selected".into(), json!(id));
            }
            Ok(())
        });
        if let Err(f) = angelegt {
            let _ = fs::remove_file(&pfad);
            return Err(f);
        }
        if let Some(alt) = ersetzt {
            let _ = fs::remove_file(r.png(alt));
        }
        let s = r.lesen()?;
        let eintrag = s.eintraege().find(|(i, _)| *i == id).map(|(_, e)| e);
        let cape = self.eigenes(&r, &id, eintrag.unwrap_or(&Value::Null));
        self.senden(Ereignis::SalamicapesGeaendert);
        Ok(cape)
    }

    fn pruefstand_merken(&self, neu: Vec<(String, Pruefstand)>) -> bool {
        let alle = {
            let mut p = sperren(&self.capes.pruefung);
            let vorher = p.clone();
            p.extend(neu);
            if *p != vorher {
                // Angenommenes soll gleich in der Galerie stehen.
                self.galerie.veraltet();
            }
            (*p != vorher).then(|| p.clone())
        };
        let Some(alle) = alle else {
            return false;
        };
        if let Err(f) = datei::json_schreiben(&self.capes.pruefdatei, &alle) {
            log::warn!("Prüfstand nicht gespeichert: {}", f.code());
        }
        true
    }

    /// Fragt den Prüfstand aller eigenen Capes ab, höchstens einmal je Minute.
    async fn pruefstand_holen(&self, bilder: Vec<String>) {
        #[derive(Deserialize)]
        struct Antwort {
            status: BTreeMap<String, Stand>,
        }
        #[derive(Deserialize)]
        struct Stand {
            status: String,
            #[serde(default)]
            reason: Option<String>,
        }
        let Ok(_eine) = self.capes.laeuft.try_lock() else {
            return;
        };
        {
            let mut g = sperren(&self.capes.gefragt);
            if g.is_some_and(|t| t.elapsed() < PRUEFSTAND_ALLE) {
                return;
            }
            *g = Some(Instant::now());
        }
        for teil in bilder.chunks(100) {
            let r = self
                .netz
                .an(Method::POST, Dienst::Capes, "/v1/capes/status");
            let r = r.inhalt(&json!({ "ids": teil }));
            let Ok(a) = netz::holen::<Antwort>(r).await else {
                return;
            };
            let neu = teil.iter().map(|b| {
                let stand = match a.status.get(b) {
                    None => Pruefstand {
                        stand: Pruefung::NichtEingereicht,
                        grund: None,
                    },
                    Some(s) => pruefstand(&s.status, s.reason.as_deref()),
                };
                (b.clone(), stand)
            });
            if self.pruefstand_merken(neu.collect()) {
                self.senden(Ereignis::SalamicapesGeaendert);
            }
        }
    }
}

fn pruefstand(status: &str, grund: Option<&str>) -> Pruefstand {
    let stand = match status {
        "approved" => Pruefung::Angenommen,
        "pending" => Pruefung::WirdGeprueft,
        "rejected" => Pruefung::Abgelehnt,
        _ => Pruefung::Unbekannt,
    };
    Pruefstand {
        stand,
        grund: grund
            .filter(|_| stand == Pruefung::Abgelehnt)
            .map(|g| sauber(g, 300))
            .filter(|g| !g.trim().is_empty()),
    }
}

impl Salami {
    pub async fn salamicapes_liste(&self) -> Ergebnis<Capesammlung> {
        let i = self.0.clone();
        let sammlung = crate::blockierend(move || {
            let r = i.regal();
            let s = r.lesen()?;
            Ok(Capesammlung {
                selected: s.auswahl(),
                capes: s.eintraege().map(|(id, e)| i.eigenes(&r, id, e)).collect(),
            })
        })
        .await?;
        let bilder: Vec<_> = sammlung
            .capes
            .iter()
            .filter_map(|c| c.bild.clone())
            .collect();
        if !bilder.is_empty() {
            let i = self.0.clone();
            tokio::spawn(async move { i.pruefstand_holen(bilder).await });
        }
        Ok(sammlung)
    }

    pub async fn salamicape_hinzufuegen(
        &self,
        quelle: Quelle,
        name: Option<String>,
        ersetzt: Option<String>,
    ) -> Ergebnis<EigenesCape> {
        let i = self.0.clone();
        crate::blockierend(move || {
            let (png, vorschlag) = match quelle {
                Quelle::Png(b) => (b, None),
                Quelle::Datei(p) => {
                    let gross = fs::metadata(&p).is_ok_and(|m| m.len() > 4 << 20);
                    let b = match gross {
                        // Nur die Größe zählt; der Inhalt muss dafür nicht gelesen werden.
                        true => vec![0; crate::capebild::HOECHSTENS + 1],
                        false => fs::read(&p).map_err(|e| salami_core::Fehler::datei(&p, e))?,
                    };
                    let stamm = p.file_stem().map(|s| s.to_string_lossy().into_owned());
                    (b, stamm)
                }
            };
            let bild = Capebild::lesen(&png)?;
            let alter_name = match &ersetzt {
                None => None,
                Some(alt) => {
                    let s = i.regal().lesen()?;
                    let e = s.eintraege().find(|(id, _)| id == alt);
                    let (_, e) = e.ok_or_else(gibt_es_nicht)?;
                    e["name"].as_str().map(Into::into)
                }
            };
            let name = [name, alter_name, vorschlag]
                .into_iter()
                .flatten()
                .find_map(|n| name_sauber(&n))
                .unwrap_or("Mein Cape".into());
            i.cape_anlegen(&bild, &name, false, ersetzt.as_deref())
        })
        .await
    }

    pub async fn salamicape_umbenennen(&self, cape: String, name: String) -> Ergebnis<()> {
        let name = name_sauber(&name).ok_or_else(|| {
            Fehler::mit(
                Code::PasstNicht,
                [
                    "Der Name ist leer.",
                    "Gib deinem Cape einen Namen.",
                    "The name is empty.",
                    "Give your cape a name.",
                ],
            )
        })?;
        self.cape_aendern(move |s| {
            let e = s.liste().iter_mut().find(|c| c["id"] == *cape);
            e.ok_or_else(gibt_es_nicht)?["name"] = json!(name);
            Ok(())
        })
        .await
    }

    pub async fn salamicape_loeschen(&self, cape: String) -> Ergebnis<()> {
        let id = cape.clone();
        self.cape_aendern(move |s| {
            if !s.hat(&id) {
                return Err(gibt_es_nicht());
            }
            s.liste().retain(|c| c["id"] != *id);
            if s.0.get("selected") == Some(&json!(id)) {
                s.0.insert("selected".into(), Value::Null);
            }
            Ok(())
        })
        .await?;
        // `cape` stand in der Liste, ist also als Dateiname geprüft.
        let _ = fs::remove_file(self.0.regal().png(&cape));
        Ok(())
    }

    pub async fn salamicape_waehlen(&self, cape: Option<String>) -> Ergebnis<()> {
        self.cape_aendern(move |s| {
            if let Some(c) = &cape {
                if !MITGELIEFERT.contains(&c.as_str()) && !s.hat(c) {
                    return Err(gibt_es_nicht());
                }
            }
            s.0.insert("selected".into(), json!(cape));
            s.liste();
            Ok(())
        })
        .await
    }

    async fn cape_aendern(
        &self,
        aenderung: impl FnMut(&mut Sammlung) -> Ergebnis<()> + Send + 'static,
    ) -> Ergebnis<()> {
        let i = self.0.clone();
        crate::blockierend(move || {
            i.regal().aendern(&i.capes, aenderung)?;
            i.senden(Ereignis::SalamicapesGeaendert);
            Ok(())
        })
        .await
    }

    /// PNG eines eigenen Capes fürs Bildprotokoll
    pub fn cape_png(&self, id: &str) -> Option<Vec<u8>> {
        let r = self.0.regal();
        if !id_erlaubt(id) || !r.lesen().ok()?.hat(id) {
            return None;
        }
        let pfad = r.png(id);
        let klein = fs::metadata(&pfad).is_ok_and(|m| m.len() <= 4 << 20);
        fs::read(pfad).ok().filter(|_| klein)
    }

    pub async fn salamicape_einreichen(&self, cape: String) -> Ergebnis<Pruefstand> {
        #[derive(Deserialize)]
        struct Antwort {
            status: String,
            id: String,
            #[serde(default)]
            reason: Option<String>,
        }
        let i = &self.0;
        let wer = i.wer()?;
        let bild = self.cape_png(&cape).ok_or_else(gibt_es_nicht)?;
        let bild = Capebild::lesen(&bild)?;
        let png = STANDARD.encode(bild.png());
        let arbeit = async {
            let a = i
                .bestaetigt(&wer, Dienst::Capes, |name, kennung| {
                    i.netz
                        .an(Method::POST, Dienst::Capes, "/v1/capes/submit")
                        .timeout(Duration::from_secs(60))
                        .header("X-Salami-Name", name)
                        .header("X-Salami-Server-Id", kennung)
                        .inhalt(&json!({ "name": name, "serverId": kennung, "png": png }))
                })
                .await?;
            netz::auslesen::<Antwort>(&netz::pruefen(a, Some(503))?)
        };
        let a = i.fuer(&wer, arbeit).await.map_err(|f| {
            f.genauer(
                Code::NichtErlaubt,
                [
                    "Dieses Cape gehört anderen Spielern.",
                    "Du kannst nur eigene Bilder einreichen.",
                    "This cape belongs to other players.",
                    "You can only submit your own images.",
                ],
            )
            .genauer(
                Code::Voll,
                [
                    "Gerade warten zu viele Capes auf die Prüfung.",
                    "Versuche es später noch einmal.",
                    "Too many capes are waiting for review right now.",
                    "Try again later.",
                ],
            )
            .genauer(
                Code::ZuVieleAnfragen,
                [
                    "Du hast heute schon viele Capes eingereicht.",
                    "Versuche es morgen wieder.",
                    "You have already submitted many capes today.",
                    "Try again tomorrow.",
                ],
            )
        })?;
        let stand = pruefstand(&a.status, a.reason.as_deref());
        if a.id != bild.id() {
            log::warn!("Der Server kennt das eingereichte Cape unter einer anderen Bild-ID.");
        }
        if i.pruefstand_merken(vec![(bild.id(), stand.clone())]) {
            i.senden(Ereignis::SalamicapesGeaendert);
        }
        Ok(stand)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn regal(inhalt: Option<&str>) -> (tempfile::TempDir, Regal, Lager) {
        let o = tempfile::tempdir().unwrap();
        let r = Regal {
            ordner: o.path().join("salami_capes"),
        };
        fs::create_dir(&r.ordner).unwrap();
        if let Some(t) = inhalt {
            fs::write(r.datei(), t).unwrap();
        }
        let l = Lager::oeffnen(o.path());
        (o, r, l)
    }

    #[test]
    fn auswahl_wie_im_spiel() {
        let a = |t: Option<&str>| regal(t).1.lesen().unwrap().auswahl();
        let neon = Some(VORGABE.to_owned());
        assert_eq!(a(None), neon);
        assert_eq!(a(Some(r#"{"selected":null,"capes":[]}"#)), None);
        assert_eq!(a(Some(r#"{"selected":"","capes":[]}"#)), None);
        assert_eq!(a(Some(r#"{"selected":"builtin:gibtesnichtmehr"}"#)), neon);
        assert_eq!(a(Some(r#"{"selected":"../../x"}"#)), neon);
        assert_eq!(
            a(Some(r#"{"selected":"a-1","capes":[{"id":"a-1"}]}"#)),
            Some("a-1".into())
        );
    }

    #[test]
    fn unbekanntes_bleibt_und_gleichzeitiges_geht_nicht_verloren() {
        let (_o, r, l) = regal(Some(r#"{"capes":[{"id":"a","name":"A","x":1}],"neu":[1]}"#));
        let mut runde = 0;
        r.aendern(&l, |s| {
            runde += 1;
            if runde == 1 {
                // Das Spiel legt gerade selbst eins an.
                let t = r#"{"capes":[{"id":"a","name":"A","x":1},{"id":"spiel"}],"neu":[1]}"#;
                fs::write(r.datei(), t).unwrap();
            }
            s.dazu("b", "B");
            Ok(())
        })
        .unwrap();
        let v: Value = serde_json::from_slice(&fs::read(r.datei()).unwrap()).unwrap();
        assert_eq!(v["neu"], json!([1]));
        assert_eq!(v["capes"][0]["x"], 1);
        let ids: Vec<_> = v["capes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| &c["id"])
            .collect();
        assert_eq!(ids, ["a", "spiel", "b"]);
    }

    #[test]
    fn kaputte_liste_verliert_kein_bild() {
        let (_o, r, l) = regal(Some("{\"capes\":[{\"id\""));
        fs::write(r.png("mein-cape"), "x").unwrap();
        assert!(r.lesen().unwrap().hat("mein-cape"));
        // Nur Lesen ändert nichts.
        assert!(fs::read_to_string(r.datei())
            .unwrap()
            .starts_with("{\"capes\":[{"));
        r.aendern(&l, |s| {
            s.dazu("neu", "Neu");
            Ok(())
        })
        .unwrap();
        let s = r.lesen().unwrap();
        assert!(s.hat("mein-cape") && s.hat("neu"));
        let kopie = fs::read_dir(&r.ordner).unwrap().any(|e| {
            e.unwrap()
                .file_name()
                .to_string_lossy()
                .contains(".kaputt-")
        });
        assert!(kopie);
    }
}
