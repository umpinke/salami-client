//! Freigegebene Capes aller Spieler samt Bildern und bewegten Streifen.

use crate::bremse::Bremse;
use crate::capebild::{bild_id_erlaubt, masse, Capebild};
use crate::capes::{Bewegung, EigenesCape};
use crate::fehler::{Code, Ergebnis, Fehler};
use crate::katalog::Listenstand;
use crate::modell::{namen, Namen};
use crate::netz::{self, Anfrage, Dienst};
use crate::{datei, sauber, sperren, Ereignis, Innen, Salami};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::time::Instant;

const HALTBAR: Duration = Duration::from_secs(600);
const FRUEHESTENS: Duration = Duration::from_secs(5);
const HOECHSTENS: usize = 500;
/// Der Server erlaubt 120 Anfragen je Minute und Anschluss; der Rest bleibt für Kataloge und das Spiel.
const BILDER_JE_MINUTE: usize = 80;
const BILD: usize = 4 << 20;
const STREIFEN: usize = 8 << 20;
/// So viel Platz bekommen die Bilder auf der Platte.
const PLATZ: u64 = 200 << 20;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Galeriecape {
    pub bild: String,
    pub offiziell: bool,
    pub names: Option<Namen>,
    pub seit: i64,
    pub traeger: u32,
    pub bewegung: Option<Bewegung>,
    pub eigenes: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Galerie {
    pub stand: Listenstand,
    pub capes: Vec<Galeriecape>,
    /// Bewegung je Bild-ID, auch von Capes, die noch nicht in der Galerie stehen (z. B. gesperrt in einem Bundle)
    pub bewegungen: BTreeMap<String, Bewegung>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Meldegrund {
    Logo,
    Hate,
    Sexual,
    Person,
    Other,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Gemeldet {
    Gemeldet,
    SchonGemeldet,
}

/// Antworten des Servers, wie sie kamen
#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
struct Roh {
    #[serde(default)]
    galerie: Value,
    #[serde(default)]
    anims: BTreeMap<String, Anim>,
}

#[derive(Clone, PartialEq, Serialize, Deserialize)]
struct Anim {
    frames: u32,
    ms: u32,
    v: Value,
}

impl Anim {
    fn bewegung(&self) -> Option<Bewegung> {
        let fassung = match &self.v {
            Value::String(t) => t.clone(),
            Value::Number(n) => n.to_string(),
            _ => return None,
        };
        let gut = (2..=256).contains(&self.frames)
            && (10..=10_000).contains(&self.ms)
            && fassung_erlaubt(&fassung);
        gut.then_some(Bewegung {
            bilder: self.frames,
            ms: self.ms,
            fassung,
        })
    }
}

fn fassung_erlaubt(f: &str) -> bool {
    (1..=64).contains(&f.len()) && f.bytes().all(|b| b.is_ascii_alphanumeric())
}

pub(crate) struct Lager {
    datei: PathBuf,
    roh: Mutex<Option<Roh>>,
    geholt: Mutex<Option<Instant>>,
    laeuft: tokio::sync::Mutex<()>,
    bremse: Bremse,
    gleichzeitig: tokio::sync::Semaphore,
    /// Dasselbe Bild nur einmal gleichzeitig laden
    tore: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    /// Was gerade nicht zu laden war, nicht gleich wieder fragen
    fehlt: Mutex<HashMap<String, Instant>>,
}

impl Lager {
    pub fn oeffnen(ordner: &Path) -> Self {
        let datei = ordner.join("galerie.json");
        Self {
            roh: Mutex::new(datei::json_lesen(&datei).ok().flatten()),
            datei,
            geholt: Default::default(),
            laeuft: Default::default(),
            bremse: Bremse::neu(BILDER_JE_MINUTE),
            gleichzeitig: tokio::sync::Semaphore::new(4),
            tore: Default::default(),
            fehlt: Default::default(),
        }
    }

    /// Beim nächsten Lesen wieder den Server fragen
    pub fn veraltet(&self) {
        *sperren(&self.geholt) = None;
    }

    pub fn bewegung(&self, bild: &str) -> Option<Bewegung> {
        sperren(&self.roh).as_ref()?.anims.get(bild)?.bewegung()
    }
}

fn lesen(roh: &Roh, stand: Listenstand, eigene: &HashMap<String, String>) -> Galerie {
    #[derive(Deserialize)]
    struct Eintrag {
        id: String,
        #[serde(rename = "approvedAt")]
        seit: String,
        #[serde(default)]
        wearers: u32,
        #[serde(default)]
        official: bool,
        #[serde(default)]
        names: Option<Namen>,
    }
    let l = roh.galerie.get("capes").and_then(Value::as_array);
    let capes = l.into_iter().flatten().take(HOECHSTENS).filter_map(|c| {
        let e = Eintrag::deserialize(c).ok()?;
        bild_id_erlaubt(&e.id).then_some(())?;
        Some(Galeriecape {
            offiziell: e.official,
            names: e.names.filter(|n| e.official && namen(n, 24).is_ok()),
            seit: crate::zeit(&e.seit).unwrap_or(0),
            traeger: e.wearers,
            bewegung: roh.anims.get(&e.id).and_then(Anim::bewegung),
            eigenes: eigene.get(&e.id).cloned(),
            bild: e.id,
        })
    });
    let bewegungen = roh.anims.iter().take(HOECHSTENS);
    let bewegungen = bewegungen.filter(|(id, _)| bild_id_erlaubt(id));
    Galerie {
        stand,
        capes: capes.collect(),
        bewegungen: bewegungen
            .filter_map(|(id, a)| Some((id.clone(), a.bewegung()?)))
            .collect(),
    }
}

impl Salami {
    pub async fn galerie_lesen(&self, neu: bool) -> Ergebnis<Galerie> {
        let i = self.0.clone();
        let frist = if neu { FRUEHESTENS } else { HALTBAR };
        let geholt = i.galerie_holen(frist).await;
        let roh = sperren(&i.galerie.roh).clone();
        let (Some(roh), stand) = (roh, geholt.is_ok()) else {
            return Err(geholt.err().unwrap_or(Code::DienstWeg.into()));
        };
        let stand = match stand {
            true => Listenstand::Frisch,
            false => Listenstand::Gespeichert,
        };
        crate::blockierend(move || {
            // Ohne lesbare Sammlung fehlt nur der Vermerk „hast du schon“.
            let eigene = i.eigene_bilder().unwrap_or_default();
            Ok(lesen(&roh, stand, &eigene))
        })
        .await
    }

    /// Bild eines Galerie-Capes, bei Bedarf vom Server
    pub async fn galerie_bild(&self, bild: &str) -> Ergebnis<Vec<u8>> {
        if !bild_id_erlaubt(bild) {
            return Err(Code::GibtEsNicht.into());
        }
        self.0
            .bild_holen(
                &format!("{bild}.png"),
                &format!("/v1/capes/img/{bild}.png"),
                BILD,
                // Die ID hängt am Inhalt, also lässt sich das Bild prüfen.
                |png| Capebild::lesen(png).is_ok_and(|b| b.id() == bild),
            )
            .await
    }

    /// Einzelbilder eines bewegten Capes
    pub async fn capestreifen(&self, bild: &str, fassung: &str) -> Ergebnis<Vec<u8>> {
        let bekannt = self.0.galerie.bewegung(bild);
        let Some(b) = bekannt.filter(|b| b.fassung == fassung) else {
            return Err(Code::GibtEsNicht.into());
        };
        self.0
            .bild_holen(
                &format!("{bild}-{fassung}.png"),
                &format!("/v1/capes/anim/{bild}.png"),
                STREIFEN,
                |png| {
                    masse(png).is_some_and(|(breite, hoehe)| {
                        (1..=2048).contains(&breite)
                            && (1..=32_768).contains(&hoehe)
                            && hoehe % b.bilder == 0
                    })
                },
            )
            .await
    }

    pub async fn galerie_uebernehmen(&self, bild: String, waehlen: bool) -> Ergebnis<EigenesCape> {
        let png = self.galerie_bild(&bild).await?;
        let i = self.0.clone();
        let name = {
            let roh = sperren(&i.galerie.roh).clone().unwrap_or_default();
            let g = lesen(&roh, Listenstand::Gespeichert, &HashMap::new());
            let c = g.capes.into_iter().find(|c| c.bild == bild);
            // Der Name steht in der Datei, die auch das Spiel liest; dort gilt die Sprache des Spiels nicht.
            c.and_then(|c| c.names?.remove("en_us"))
        };
        let da = {
            let (i, bild) = (i.clone(), bild.clone());
            crate::blockierend(move || Ok(i.eigene_bilder()?.remove(&bild))).await?
        };
        if let Some(id) = da {
            if waehlen {
                self.salamicape_waehlen(Some(id.clone())).await?;
            }
            let s = self.salamicapes_liste().await?;
            let c = s.capes.into_iter().find(|c| c.id == id);
            return c.ok_or_else(|| Code::GibtEsNicht.into());
        }
        crate::blockierend(move || {
            let b = Capebild::lesen(&png)?;
            i.cape_anlegen(&b, name.as_deref().unwrap_or("Cape"), waehlen, None)
        })
        .await
    }

    pub async fn galerie_melden(
        &self,
        bild: String,
        grund: Meldegrund,
        notiz: Option<String>,
    ) -> Ergebnis<Gemeldet> {
        #[derive(Deserialize)]
        struct Antwort {
            status: String,
        }
        if !bild_id_erlaubt(&bild) {
            return Err(Code::GibtEsNicht.into());
        }
        let i = &self.0;
        let wer = i.wer()?;
        let notiz = notiz
            .map(|n| sauber(n.trim(), 200))
            .filter(|n| !n.is_empty());
        let arbeit = async {
            let a = i
                .bestaetigt(&wer, Dienst::Capes, |name, kennung| {
                    let mut v =
                        json!({ "name": name, "serverId": kennung, "id": bild, "reason": grund });
                    if let Some(n) = &notiz {
                        v["note"] = json!(n);
                    }
                    i.netz
                        .an(Method::POST, Dienst::Capes, "/v1/capes/report")
                        .header("X-Salami-Name", name)
                        .header("X-Salami-Server-Id", kennung)
                        .inhalt(&v)
                })
                .await?;
            netz::auslesen::<Antwort>(&netz::pruefen(a, None)?)
        };
        let a = i.fuer(&wer, arbeit).await.map_err(|f| {
            // Der einzige 409 auf diesem Weg
            match f.ist(Code::SchonErledigt) {
                true => Fehler::mit(
                    Code::NichtErlaubt,
                    [
                        "Offizielle Capes lassen sich nicht melden.",
                        "",
                        "Official capes cannot be reported.",
                        "",
                    ],
                ),
                false => f,
            }
        })?;
        Ok(match a.status.as_str() {
            "already_reported" => Gemeldet::SchonGemeldet,
            _ => Gemeldet::Gemeldet,
        })
    }
}

impl Innen {
    async fn galerie_holen(&self, frist: Duration) -> Ergebnis<()> {
        #[derive(Deserialize)]
        struct Capes {
            #[serde(default)]
            anims: BTreeMap<String, Value>,
        }
        let l = &self.galerie;
        let _eine = l.laeuft.lock().await;
        if sperren(&l.geholt).is_some_and(|t| t.elapsed() < frist) {
            return Ok(());
        }
        // Mit Spieler zeigt der Server auch die Capes, die nur ihm gehören.
        let weg = match self.aktiv() {
            Some(a) => format!("/v1/capes/gallery?uuid={}", a.uuid),
            None => "/v1/capes/gallery".into(),
        };
        let galerie = netz::holen::<Value>(self.netz.an(Method::GET, Dienst::Capes, &weg)).await?;
        if !galerie.get("capes").is_some_and(Value::is_array) {
            return Err(Fehler::from(Code::DienstWeg).technisch("Galerie unverständlich"));
        }
        let r = self
            .netz
            .an(Method::GET, Dienst::Capes, "/v1/capes/catalog");
        // Ohne diese Liste bleiben die Capes stehen; das ist kein Grund, gar keine zu zeigen.
        let anims = netz::holen::<Capes>(r).await.ok().map(|c| {
            let l = c.anims.into_iter().take(HOECHSTENS);
            l.filter_map(|(id, a)| {
                let a = Anim::deserialize(a).ok()?;
                (bild_id_erlaubt(&id) && a.bewegung().is_some()).then_some((id, a))
            })
            .collect()
        });
        let vorher = sperren(&l.roh).clone();
        let anims = anims.unwrap_or_else(|| vorher.clone().unwrap_or_default().anims);
        let bewegt = vorher.as_ref().is_none_or(|v| v.anims != anims);
        let neu = Roh { galerie, anims };
        if vorher.as_ref() != Some(&neu) {
            if let Err(f) = datei::json_schreiben(&l.datei, &neu) {
                log::warn!("Galerie nicht gespeichert: {}", f.code());
            }
        }
        *sperren(&l.roh) = Some(neu);
        *sperren(&l.geholt) = Some(Instant::now());
        if bewegt {
            // Auch eigene Capes können sich bewegen.
            self.senden(Ereignis::SalamicapesGeaendert);
        }
        Ok(())
    }

    async fn bild_holen(
        &self,
        name: &str,
        weg: &str,
        hoechstens: usize,
        stimmt: impl Fn(&[u8]) -> bool,
    ) -> Ergebnis<Vec<u8>> {
        let l = &self.galerie;
        let ordner = self.wurzel.join("salami_capes").join("gallery");
        let pfad = ordner.join(name);
        let da = |p: &Path| {
            let klein = fs::metadata(p).is_ok_and(|m| m.len() <= hoechstens as u64);
            fs::read(p).ok().filter(|b| klein && stimmt(b))
        };
        if let Some(b) = da(&pfad) {
            return Ok(b);
        }
        let tor = sperren(&l.tore).entry(name.into()).or_default().clone();
        let _eines = tor.lock().await;
        if let Some(b) = da(&pfad) {
            return Ok(b);
        }
        let neulich = |t: &Instant| t.elapsed() < Duration::from_secs(30);
        if sperren(&l.fehlt).get(name).is_some_and(neulich) {
            return Err(Code::DienstWeg.into());
        }
        let _platz = l.gleichzeitig.acquire().await;
        l.bremse.warten().await;
        let r = self.netz.an(Method::GET, Dienst::Capes, weg);
        let r = r.timeout(Duration::from_secs(30));
        let geholt = match netz::schicken(r, hoechstens).await {
            Ok(a) => netz::pruefen(a, None).map(|a| a.inhalt),
            Err(f) => Err(f),
        };
        let geholt = geholt.and_then(|b| match stimmt(&b) {
            true => Ok(b),
            false => Err(Fehler::from(Code::DienstWeg).technisch("Bild passt nicht zu seiner ID")),
        });
        sperren(&l.tore).remove(name);
        match geholt {
            Ok(b) => {
                // Ohne Platz auf der Platte wird es eben jedes Mal geladen.
                if datei::schreiben(&pfad, &b).is_ok() {
                    crate::medien::aufraeumen(&ordner, PLATZ, |n| n.ends_with(".png"));
                }
                Ok(b)
            }
            Err(f) => {
                sperren(&l.fehlt).insert(name.into(), Instant::now());
                Err(f)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bewegung_auch_fuer_capes_ausserhalb_der_galerie() {
        let a = "a".repeat(64);
        let gesperrt = "b".repeat(64);
        let anim = |v: &str| Anim {
            frames: 48,
            ms: 70,
            v: Value::String(v.into()),
        };
        let roh = Roh {
            galerie: json!({ "capes": [{ "id": a, "approvedAt": "2026-12-28T11:36:42.872Z", "official": true }] }),
            anims: BTreeMap::from([
                (a.clone(), anim("eins")),
                (gesperrt.clone(), anim("zwei")),
                ("kaputt".into(), anim("drei")),
            ]),
        };
        let g = lesen(&roh, Listenstand::Frisch, &HashMap::new());
        assert_eq!(g.capes.len(), 1);
        assert_eq!(
            g.capes[0].bewegung.as_ref().map(|b| b.fassung.as_str()),
            Some("eins")
        );
        assert_eq!(
            g.bewegungen.get(&gesperrt).map(|b| (b.bilder, b.ms)),
            Some((48, 70))
        );
        assert!(!g.bewegungen.contains_key("kaputt"));
    }
}
