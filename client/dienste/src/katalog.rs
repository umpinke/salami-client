//! Cosmetics, Emotes und Bundles für den Shop, dazu die Belohnungen des Spielers. Immer lesbar: frisch vom
//! Server, sonst der letzte Stand von der Platte, sonst die mitgelieferte Kopie.

use crate::fehler::Ergebnis;
use crate::modell::{farbe, kennung, namen, Emote, Modellart, Namen, Pruefung, Teilmodell};
use crate::netz::{self, Dienst};
use crate::{datei, sperren, Ereignis, Innen, Salami, Wer};
use reqwest::Method;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::time::Instant;
use uuid::Uuid;

const HALTBAR: Duration = Duration::from_secs(600);
/// Öfter fragt auch der Knopf „Neu laden“ nicht nach.
const FRUEHESTENS: Duration = Duration::from_secs(5);
const LISTEN: [&str; 7] = [
    "hats", "buddies", "belts", "wings", "emotes", "bundles", "shop",
];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Listenstand {
    Frisch,
    Gespeichert,
    Mitgeliefert,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Bundleteil {
    #[serde(rename = "type")]
    pub art: String,
    pub id: String,
    pub minutes: u32,
    pub points: u32,
    pub quest: String,
    pub reward: String,
    pub names: Namen,
    /// Nur bei Capes: Bild-ID; fehlt in der mitgelieferten Kopie.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cape: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Bundle {
    pub id: String,
    pub names: Namen,
    pub texts: Namen,
    pub colors: [String; 2],
    pub beginn: i64,
    pub ende: Option<i64>,
    pub abholbar_bis: Option<i64>,
    pub items: Vec<Bundleteil>,
}

/// Gibt es für Salami-Punkte
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Shopteil {
    #[serde(rename = "type")]
    pub art: String,
    pub id: String,
    pub price: u32,
    pub reward: String,
    pub names: Namen,
    /// Wie bei [`Bundleteil`]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cape: Option<String>,
}

/// So schickt es der Server.
#[derive(Deserialize)]
struct Rohbundle {
    id: String,
    names: Namen,
    texts: Namen,
    colors: [String; 2],
    #[serde(default)]
    always: bool,
    #[serde(rename = "startsAt")]
    beginn: String,
    #[serde(rename = "endsAt")]
    ende: String,
    #[serde(rename = "claimEndsAt")]
    abholbar_bis: String,
    items: Vec<Value>,
    /// Weitere Teile großer Bundles. Stehen für sich, weil Launcher bis 2.1.11 mehr als 12 `items` ablehnen.
    #[serde(default)]
    more: Vec<Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Katalog {
    pub stand: Listenstand,
    pub hats: Vec<Teilmodell>,
    pub buddies: Vec<Teilmodell>,
    pub belts: Vec<Teilmodell>,
    pub wings: Vec<Teilmodell>,
    pub emotes: Vec<Emote>,
    pub bundles: Vec<Bundle>,
    pub shop: Vec<Shopteil>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Belohnungsstand {
    Frisch,
    Gespeichert,
    Unbekannt,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Belohnungen {
    pub stand: Belohnungsstand,
    pub rewards: Vec<String>,
    pub capes: BTreeMap<String, String>,
}

impl Belohnungen {
    fn unbekannt() -> Self {
        Self {
            stand: Belohnungsstand::Unbekannt,
            rewards: vec![],
            capes: Default::default(),
        }
    }

    /// Unbekanntes zählt als nicht verdient.
    pub(crate) fn hat(&self, reward: &str) -> bool {
        self.rewards.iter().any(|r| r == reward)
    }
}

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
struct Rohbelohnungen {
    #[serde(default)]
    rewards: Vec<String>,
    #[serde(default)]
    capes: BTreeMap<String, String>,
}

pub(crate) struct Lager {
    katalogdatei: PathBuf,
    belohnungsdatei: PathBuf,
    katalog: Mutex<Arc<Katalog>>,
    /// Antworten der Server, damit ein einzelner fehlender Katalog die anderen nicht mitnimmt
    roh: Mutex<BTreeMap<String, Value>>,
    belohnungen: Mutex<BTreeMap<Uuid, Rohbelohnungen>>,
    /// In diesem Lauf bestätigt
    belohnt: Mutex<BTreeMap<Uuid, Instant>>,
    gefragt: Mutex<Option<Instant>>,
    laeuft: tokio::sync::Mutex<()>,
    belohnung_laeuft: tokio::sync::Mutex<()>,
}

impl Lager {
    pub fn oeffnen(ordner: &Path) -> Self {
        let katalogdatei = ordner.join("katalog.json");
        let belohnungsdatei = ordner.join("belohnungen.json");
        let gespeichert = datei::json_lesen::<BTreeMap<String, Value>>(&katalogdatei)
            .ok()
            .flatten()
            .filter(|r| LISTEN.iter().all(|n| r.contains_key(*n)));
        let (roh, stand) = match gespeichert {
            Some(r) => (r, Listenstand::Gespeichert),
            None => (mitgeliefert(), Listenstand::Mitgeliefert),
        };
        let katalog = zusammensetzen(&roh, stand);
        Self {
            katalog: Mutex::new(Arc::new(katalog)),
            roh: Mutex::new(roh),
            belohnungen: Mutex::new(
                datei::json_lesen(&belohnungsdatei)
                    .ok()
                    .flatten()
                    .unwrap_or_default(),
            ),
            belohnt: Default::default(),
            gefragt: Default::default(),
            laeuft: Default::default(),
            belohnung_laeuft: Default::default(),
            katalogdatei,
            belohnungsdatei,
        }
    }

    pub fn katalog(&self) -> Arc<Katalog> {
        sperren(&self.katalog).clone()
    }

    pub fn belohnungen(&self, spieler: Option<Uuid>) -> Belohnungen {
        let Some(id) = spieler else {
            return Belohnungen::unbekannt();
        };
        let Some(r) = sperren(&self.belohnungen).get(&id).cloned() else {
            return Belohnungen::unbekannt();
        };
        Belohnungen {
            stand: match sperren(&self.belohnt).contains_key(&id) {
                true => Belohnungsstand::Frisch,
                false => Belohnungsstand::Gespeichert,
            },
            rewards: r.rewards,
            capes: r.capes,
        }
    }
}

/// Liest eine Liste; fehlerhafte und doppelte Einträge fallen weg.
fn liste<T: DeserializeOwned>(
    roh: &Value,
    name: &str,
    hoechstens: usize,
    id: impl Fn(&T) -> String,
    pruefen: impl Fn(&mut T) -> Pruefung,
) -> Vec<T> {
    let mut da = HashSet::new();
    let eintraege = roh.get(name).and_then(Value::as_array);
    let mut raus = vec![];
    for e in eintraege.into_iter().flatten() {
        if raus.len() == hoechstens {
            break;
        }
        match serde_json::from_value::<T>(e.clone()) {
            Ok(mut t) => match pruefen(&mut t) {
                Ok(()) if da.insert(id(&t)) => raus.push(t),
                Ok(()) => log::warn!("Katalog {name}: Eintrag doppelt"),
                Err(grund) => log::warn!("Katalog {name}: Eintrag übersprungen ({grund})"),
            },
            Err(_) => log::warn!("Katalog {name}: Eintrag nicht lesbar"),
        }
    }
    raus
}

/// So viele Einträge je Liste erlaubt auch der Server.
const HOECHSTENS_EINTRAEGE: usize = 128;
/// So viele und so lange Etappen erlaubt auch der Server (`items` und `more` zusammen).
const HOECHSTENS_TEILE: usize = 64;
const HOECHSTENS_MINUTEN: u32 = 60_000;
const TEILARTEN: [&str; 6] = ["hat", "belt", "wings", "buddy", "emote", "cape"];

fn bild_passt(art: &str, bild: Option<&str>) -> bool {
    bild.is_none_or(|b| art == "cape" && crate::capebild::bild_id_erlaubt(b))
}

fn shopteil(t: &mut Shopteil) -> Pruefung {
    namen(&t.names, 24)?;
    let gut = TEILARTEN.contains(&t.art.as_str())
        && kennung(&t.id)
        && kennung(&t.reward)
        && (1..=1_000_000).contains(&t.price)
        && bild_passt(&t.art, t.cape.as_deref());
    gut.then_some(()).ok_or("Teil im Punkte-Shop")
}

fn bundle(b: Rohbundle) -> Pruefung<Bundle> {
    // Arten, die erst ein neuerer Launcher kennt, fehlen einfach; der Rest des Bundles bleibt.
    let items = b.items.into_iter().chain(b.more);
    let items = items.filter(|t| t["type"].as_str().is_none_or(|a| TEILARTEN.contains(&a)));
    let mut items: Vec<Bundleteil> = items
        .map(|t| serde_json::from_value(t).map_err(|_| "Teil nicht lesbar"))
        .collect::<Result<_, _>>()?;
    items.sort_by_key(|t| t.minutes);
    namen(&b.names, 24)?;
    namen(&b.texts, 160)?;
    if !kennung(&b.id)
        || !b.colors.iter().all(|f| farbe(f))
        || !(1..=HOECHSTENS_TEILE).contains(&items.len())
    {
        return Err("Bundle");
    }
    for t in &items {
        let quest = t.quest.len() <= 40
            && !t.quest.is_empty()
            && t.quest
                .bytes()
                .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_'));
        if !quest
            || !bild_passt(&t.art, t.cape.as_deref())
            || !kennung(&t.id)
            || !kennung(&t.reward)
            || t.minutes > HOECHSTENS_MINUTEN
        {
            return Err("Teil des Bundles");
        }
        namen(&t.names, 24)?;
    }
    let zeit = |t: &str| crate::zeit(t).ok_or("Zeit");
    let (beginn, ende, bis) = (zeit(&b.beginn)?, zeit(&b.ende)?, zeit(&b.abholbar_bis)?);
    if !(beginn < ende && ende <= bis) {
        return Err("Zeiten");
    }
    Ok(Bundle {
        id: b.id,
        names: b.names,
        texts: b.texts,
        colors: b.colors,
        beginn,
        ende: (!b.always).then_some(ende),
        abholbar_bis: (!b.always).then_some(bis),
        items,
    })
}

fn zusammensetzen(roh: &BTreeMap<String, Value>, stand: Listenstand) -> Katalog {
    let leer = Value::Null;
    let r = |n: &str| roh.get(n).unwrap_or(&leer);
    let teile = |n: &str, art| {
        liste(
            r(n),
            n,
            HOECHSTENS_EINTRAEGE,
            |t: &Teilmodell| t.id.clone(),
            move |t| t.pruefen(art),
        )
    };
    let buddies = teile("buddies", Modellart::Buddy);
    let mut hats = teile("hats", Modellart::Hut);
    // Alte Spiele kennen Buddys nur als Hut über der Schulter.
    hats.retain(|h| {
        h.anchor.as_deref() != Some("shoulder") || buddies.iter().all(|b| b.id != h.id)
    });
    let bundles = liste(
        r("bundles"),
        "bundles",
        32,
        |b: &Rohbundle| b.id.clone(),
        |_| Ok(()),
    );
    Katalog {
        stand,
        hats,
        buddies,
        belts: teile("belts", Modellart::Guertel),
        wings: teile("wings", Modellart::Fluegel),
        emotes: liste(
            r("emotes"),
            "emotes",
            HOECHSTENS_EINTRAEGE,
            |e: &Emote| e.id.clone(),
            Emote::pruefen,
        ),
        bundles: bundles
            .into_iter()
            .filter_map(|b| {
                bundle(b)
                    .inspect_err(|g| log::warn!("Katalog bundles: Eintrag übersprungen ({g})"))
                    .ok()
            })
            .collect(),
        shop: liste(
            r("shop"),
            "shop",
            HOECHSTENS_EINTRAEGE,
            |t: &Shopteil| format!("{}/{}", t.art, t.id),
            shopteil,
        ),
    }
}

/// Die Dateien, aus denen auch der Server seine Kataloge macht
fn mitgeliefert() -> BTreeMap<String, Value> {
    const DATEIEN: [(&str, &str); 8] = [
        ("hats", include_str!("../../../server/capes/hats.json")),
        (
            "buddies",
            include_str!("../../../server/capes/buddies.json"),
        ),
        ("belts", include_str!("../../../server/capes/belts.json")),
        ("wings", include_str!("../../../server/capes/wings.json")),
        ("emotes", include_str!("../../../server/capes/emotes.json")),
        (
            "bundles",
            include_str!("../../../server/capes/bundles.json"),
        ),
        ("shop", include_str!("../../../server/capes/shop.json")),
        (
            "capes",
            include_str!("../../../server/capes/official-capes.json"),
        ),
    ];
    let mut raus: BTreeMap<String, Value> = DATEIEN
        .into_iter()
        .map(|(n, t)| (n.into(), serde_json::from_str(t).unwrap_or_default()))
        .collect();
    let bundles = veroeffentlichen(&raus);
    let shop = shop_veroeffentlichen(&raus);
    raus.insert("bundles".into(), bundles);
    raus.insert("shop".into(), shop);
    raus
}

/// Ergänzt Belohnung und Namen aus dem Katalog der Teilart. `None`: gibt es dort nicht
fn ergaenzen(roh: &BTreeMap<String, Value>, mut t: Value) -> Option<Value> {
    let name = match t["type"].as_str()? {
        "hat" => "hats",
        "buddy" => "buddies",
        "belt" => "belts",
        "wings" => "wings",
        "cape" => "capes",
        _ => "emotes",
    };
    let l = roh.get(name)?.get(name)?.as_array()?;
    let e = l.iter().find(|e| e["id"] == t["id"])?;
    t["reward"] = e.get("reward")?.clone();
    t["names"] = e.get("names")?.clone();
    Some(t)
}

/// Wie `publishShop` auf dem Server
fn shop_veroeffentlichen(roh: &BTreeMap<String, Value>) -> Value {
    let quelle = roh.get("shop").and_then(|s| s["shop"].as_array());
    let teile = quelle.into_iter().flatten().cloned();
    let teile: Vec<Value> = teile.filter_map(|t| ergaenzen(roh, t)).collect();
    json!({ "shop": teile })
}

/// Ergänzt Bundles so, wie es der Server vor dem Ausliefern tut (`publishBundles`).
fn veroeffentlichen(roh: &BTreeMap<String, Value>) -> Value {
    let mut raus = vec![];
    let quelle = roh.get("bundles").and_then(|b| b.get("bundles"));
    for b in quelle.and_then(Value::as_array).into_iter().flatten() {
        let mut b = b.clone();
        let immer = b["always"] == true;
        let tag = |n: &str, plus| {
            let t = b[n].as_str().filter(|_| !immer || n == "from");
            t.unwrap_or("2099-12-31")
                .parse()
                .ok()
                .map(|t| crate::als_zeit(mitternacht(t, plus)))
        };
        let zeiten = [
            ("startsAt", tag("from", 0)),
            ("endsAt", tag("to", 1)),
            ("claimEndsAt", tag("claimUntil", 1)),
        ];
        let bundle_id = b["id"].as_str().unwrap_or("").to_owned();
        let teile = |liste: &Value| -> Vec<Value> {
            let liste = liste.as_array().cloned().unwrap_or_default();
            liste
                .into_iter()
                .filter_map(|t| {
                    let mut t = ergaenzen(roh, t)?;
                    let id = t["id"].as_str()?.to_owned();
                    t["quest"] = format!("b-{bundle_id}-{id}").replace('_', "-").into();
                    if t.get("points").is_none() {
                        t["points"] = 0.into();
                    }
                    Some(t)
                })
                .collect()
        };
        let (items, more) = (teile(&b["items"]), teile(&b["more"]));
        for (n, z) in zeiten {
            b[n] = z.into();
        }
        if !items.is_empty() {
            b["items"] = items.into();
            b["more"] = more.into();
            raus.push(b);
        }
    }
    Value::Object(Map::from_iter([("bundles".into(), raus.into())]))
}

/// Mitternacht in Berlin zu Beginn des Tages, `plus` Tage später
fn mitternacht(tag: chrono::NaiveDate, plus: u64) -> i64 {
    use chrono::{Datelike, Days, NaiveDate, Weekday};
    let tag = tag + Days::new(plus);
    let letzter_sonntag = |monat| {
        let letzter = NaiveDate::from_ymd_opt(tag.year(), monat, 31).unwrap_or(tag);
        letzter - Days::new(letzter.weekday().days_since(Weekday::Sun).into())
    };
    // Umgestellt wird nachts um zwei oder drei: Am Tag selbst gilt um Mitternacht noch die alte Zeit.
    let sommer = tag > letzter_sonntag(3) && tag <= letzter_sonntag(10);
    let utc = tag.and_hms_opt(0, 0, 0).unwrap_or_default().and_utc();
    utc.timestamp_millis() - if sommer { 7_200_000 } else { 3_600_000 }
}

impl Salami {
    pub fn katalog_lesen(&self, neu: bool) -> Arc<Katalog> {
        let l = &self.0.katalog;
        let frist = if neu { FRUEHESTENS } else { HALTBAR };
        let faellig = sperren(&l.gefragt).is_none_or(|t| t.elapsed() >= frist);
        if faellig {
            let i = self.0.clone();
            tokio::spawn(async move { i.katalog_holen(frist).await });
        }
        l.katalog()
    }

    pub fn belohnungen_lesen(&self, neu: bool) -> Belohnungen {
        let i = &self.0;
        if let Ok(wer) = i.wer() {
            let frist = if neu { FRUEHESTENS } else { HALTBAR };
            if !i.belohnung_frisch(wer.uuid, frist) {
                let i = i.clone();
                tokio::spawn(async move { i.belohnungen_holen(&wer, frist).await });
            }
        }
        i.katalog.belohnungen(i.aktiv().map(|a| a.uuid))
    }
}

/// Fragt alle zehn Minuten nach, solange der Launcher offen ist.
pub(crate) async fn dauernd(i: Arc<Innen>) {
    let mut versuch = 0;
    loop {
        let gut = i.katalog_holen(HALTBAR).await;
        if let Ok(wer) = i.wer() {
            let _ = i.belohnungen_holen(&wer, HALTBAR).await;
        }
        let zufall = Duration::from_millis(u64::from(crate::zufall() % 30_000));
        versuch = if gut { 0 } else { versuch + 1 };
        tokio::time::sleep(match gut {
            true => HALTBAR + zufall,
            false => crate::pause(versuch + 3, HALTBAR),
        })
        .await;
    }
}

impl Innen {
    /// `true`, wenn jetzt alles vom Server bestätigt ist
    async fn katalog_holen(&self, frist: Duration) -> bool {
        let l = &self.katalog;
        let _eine = l.laeuft.lock().await;
        let frisch = l.katalog().stand == Listenstand::Frisch;
        if sperren(&l.gefragt).is_some_and(|t| t.elapsed() < frist) && (frisch || frist < HALTBAR) {
            return frisch;
        }
        let mut alle = true;
        let mut roh = sperren(&l.roh).clone();
        for n in LISTEN {
            let r = self
                .netz
                .an(Method::GET, Dienst::Capes, &format!("/v1/{n}/catalog"));
            match netz::holen::<Value>(r).await {
                Ok(v) if v.get(n).is_some_and(Value::is_array) => {
                    roh.insert(n.into(), v);
                }
                Ok(_) => alle = false,
                Err(f) => {
                    alle = false;
                    // Ist der Server weg, müssen die übrigen nicht auch noch warten.
                    if f.ist(crate::Code::DienstWeg) {
                        break;
                    }
                }
            }
        }
        *sperren(&l.gefragt) = Some(Instant::now());
        let vorher = l.katalog();
        let geaendert = roh != *sperren(&l.roh);
        let stand = match (alle, vorher.stand) {
            (true, _) => Listenstand::Frisch,
            // Zum Teil neu: nicht mehr nur die Kopie aus dem Programm
            (false, Listenstand::Mitgeliefert) if geaendert => Listenstand::Gespeichert,
            (false, s) => s,
        };
        if !geaendert && stand == vorher.stand {
            return alle;
        }
        let neu = zusammensetzen(&roh, stand);
        if geaendert || vorher.stand == Listenstand::Mitgeliefert {
            if let Err(f) = datei::json_schreiben(&l.katalogdatei, &roh) {
                log::warn!("Katalog nicht gespeichert: {}", f.code());
            }
        }
        *sperren(&l.roh) = roh;
        let anders = neu != *vorher;
        *sperren(&l.katalog) = Arc::new(neu);
        if anders {
            self.senden(Ereignis::KatalogGeaendert);
        }
        alle
    }

    pub(crate) async fn katalog_auffrischen(&self) {
        self.katalog_holen(FRUEHESTENS).await;
    }

    fn belohnung_frisch(&self, id: Uuid, frist: Duration) -> bool {
        sperren(&self.katalog.belohnt)
            .get(&id)
            .is_some_and(|t| t.elapsed() < frist)
    }

    pub(crate) async fn belohnungen_holen(&self, wer: &Wer, frist: Duration) -> Ergebnis<()> {
        let l = &self.katalog;
        let _eine = l.belohnung_laeuft.lock().await;
        if self.belohnung_frisch(wer.uuid, frist) {
            return Ok(());
        }
        let weg = format!("/v1/rewards?uuid={}", wer.uuid);
        let r = netz::holen::<Rohbelohnungen>(self.netz.an(Method::GET, Dienst::Capes, &weg));
        let mut neu = self.fuer(wer, r).await?;
        neu.rewards.retain(|r| kennung(r));
        neu.rewards.truncate(500);
        neu.capes.retain(|c, r| kennung(c) && kennung(r));
        let vorher = l.belohnungen(Some(wer.uuid));
        sperren(&l.belohnt).insert(wer.uuid, Instant::now());
        let alle = {
            let mut b = sperren(&l.belohnungen);
            let anders = b.get(&wer.uuid) != Some(&neu);
            b.insert(wer.uuid, neu);
            anders.then(|| b.clone())
        };
        if let Some(alle) = alle {
            if let Err(f) = datei::json_schreiben(&l.belohnungsdatei, &alle) {
                log::warn!("Belohnungen nicht gespeichert: {}", f.code());
            }
        }
        if l.belohnungen(Some(wer.uuid)) != vorher {
            self.senden(Ereignis::BelohnungenGeaendert);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mitgelieferte_kopie_ist_vollstaendig() {
        let roh = mitgeliefert();
        let k = zusammensetzen(&roh, Listenstand::Mitgeliefert);
        let zahl = |n: &str| roh[n][n].as_array().unwrap().len();
        let schulter = roh["hats"]["hats"].as_array().unwrap().iter();
        let schulter = schulter.filter(|h| h["anchor"] == "shoulder");
        assert_eq!(k.hats.len() + schulter.count(), zahl("hats"));
        assert_eq!(k.buddies.len(), zahl("buddies"));
        assert_eq!(k.belts.len(), zahl("belts"));
        assert_eq!(k.wings.len(), zahl("wings"));
        assert_eq!(k.emotes.len(), zahl("emotes"));
        assert_eq!(k.bundles.len(), zahl("bundles"));
        assert_eq!(k.shop.len(), zahl("shop"));
        assert!(k.hats.len() > 10 && !k.bundles.is_empty());
    }

    #[test]
    fn emotes_mit_gelenken() {
        let emote = |bild: Value, mehr: Value| {
            let mut bild_ganz = json!({ "t": 0.0, "rot": [0.0, 0.0, 0.0] });
            let mut e = json!({ "id": "knick", "names": { "en_us": "Knick" }, "duration": 1.0 });
            for (ziel, neu) in [(&mut bild_ganz, bild), (&mut e, mehr)] {
                let neu = neu.as_object().unwrap().clone();
                ziel.as_object_mut().unwrap().extend(neu);
            }
            if e.get("tracks").is_none() {
                e["tracks"] = json!({ "right_arm": { "keys": [bild_ganz] } });
            }
            let roh = BTreeMap::from([("emotes".to_owned(), json!({ "emotes": [e] }))]);
            let k = zusammensetzen(&roh, Listenstand::Frisch);
            k.emotes.first().map(|e| serde_json::to_value(e).unwrap())
        };
        let requisite = |on: &str, half: &str| {
            json!({ "props": [{ "on": on, "half": half,
                "parts": [{ "color": "#ffffff", "boxes": [[0.0, 0.0, 0.0, 1.0, 1.0, 1.0]] }] }] })
        };
        let taille = |rot: Value| json!({ "waist": { "keys": [{ "t": 0.0, "rot": rot }] } });

        let mut alles = requisite("right_arm", "upper");
        alles["waist"] = taille(json!([90.0, -45.0, 60.0]))["waist"].clone();
        alles["particles"] = json!([{ "kind": "note", "half": "lower" }]);
        let e = emote(json!({ "bend": [90.0, 30.0] }), alles).unwrap();
        let beugung = |e: &Value| e["tracks"]["right_arm"]["keys"][0].get("bend").cloned();
        assert_eq!(beugung(&e), Some(json!([90.0, 30.0])));
        assert_eq!(e["waist"]["keys"][0]["rot"], json!([90.0, -45.0, 60.0]));
        assert_eq!(e["props"][0]["half"], "upper");
        assert_eq!(e["particles"][0]["half"], "lower");

        let kurz = |b: Value| beugung(&emote(json!({ "bend": b }), json!({})).unwrap());
        assert_eq!(kurz(json!([40, 0])), Some(json!(40.0)));
        assert_eq!(kurz(json!(130)), Some(json!(130.0)));
        assert_eq!(kurz(json!(0)), None);
        for falsch in [
            json!(131),
            json!(-5),
            json!("90"),
            json!([90, 200]),
            json!([90]),
        ] {
            assert_eq!(emote(json!({ "bend": falsch }), json!({})), None);
        }
        let kopf =
            json!({ "head": { "keys": [{ "t": 0.0, "rot": [0.0, 0.0, 0.0], "bend": 20 }] } });
        for falsch in [
            taille(json!([0.0, 50.0, 0.0])),
            json!({ "waist": { "keys": [{ "t": 0.0 }] } }),
            requisite("right_arm", "middle"),
            requisite("head", "upper"),
            json!({ "particles": [{ "kind": "note", "on": "head", "half": "lower" }] }),
            json!({ "tracks": kopf }),
        ] {
            assert_eq!(emote(json!({}), falsch), None);
        }
    }

    #[test]
    fn neue_teilarten_kosten_nicht_das_ganze_bundle() {
        let roh = mitgeliefert();
        let alle = roh["bundles"]["bundles"].as_array().unwrap();
        let mut b = alle.iter().find(|b| b["id"] == "salami").unwrap().clone();
        b.as_object_mut().unwrap().remove("more"); // hier zählen nur die ersten zwölf
        let vorher = b["items"].as_array().unwrap().len();
        assert!(vorher > 8, "auch große Bundles");
        let teile = |b: &Value| {
            let roh = BTreeMap::from([("bundles".to_owned(), json!({ "bundles": [b] }))]);
            let k = zusammensetzen(&roh, Listenstand::Frisch);
            k.bundles.first().map(|b| b.items.clone())
        };
        let i = b["items"].as_array().unwrap().iter();
        let i = i.clone().position(|t| t["type"] == "cape").unwrap();
        b["items"][i]["cape"] = json!("a".repeat(64));
        assert_eq!(teile(&b).unwrap()[i].cape, Some("a".repeat(64)));
        b["items"][i]["cape"] = json!("../x");
        assert_eq!(teile(&b), None);
        b["items"][i] = json!({ "type": "rakete", "id": "x" });
        assert_eq!(teile(&b).unwrap().len(), vorher - 1);
    }

    #[test]
    fn grosse_bundles_haben_mehr_als_zwoelf_teile() {
        let teil = |id: &str, minuten: u32| {
            json!({ "type": "hat", "id": id, "minutes": minuten, "points": 0, "quest": format!("b-x-{id}"),
                "reward": format!("x_{id}"), "names": { "en_us": "X" } })
        };
        let bundle = |more: Value| {
            let items: Vec<Value> = (1..=12).map(|n| teil(&format!("a{n}"), n * 60)).collect();
            let b = json!({ "id": "x", "names": { "en_us": "X" }, "texts": { "en_us": "X" },
                "colors": ["#000000", "#ffffff"], "always": true, "startsAt": "2026-01-01T00:00:00Z",
                "endsAt": "2099-12-31T00:00:00Z", "claimEndsAt": "2099-12-31T00:00:00Z",
                "items": items, "more": more });
            let roh = BTreeMap::from([("bundles".to_owned(), json!({ "bundles": [b] }))]);
            let k = zusammensetzen(&roh, Listenstand::Frisch);
            k.bundles.first().map(|b| b.items.clone())
        };
        let alle = bundle(json!([teil("b", 90), teil("c", 18_000)])).unwrap();
        assert_eq!(alle.len(), 14);
        assert_eq!((alle[1].id.as_str(), alle[13].minutes), ("b", 18_000));
        assert_eq!(bundle(json!([])).unwrap().len(), 12);
        assert_eq!(bundle(json!([teil("c", 60_001)])), None);
        let zuviel: Vec<Value> = (0..53).map(|n| teil(&format!("m{n}"), 60)).collect();
        assert_eq!(bundle(zuviel.into()), None);
        // Die mitgelieferte Kopie ergänzt auch dort Belohnung, Namen und Quest.
        let mut roh = mitgeliefert();
        let mut salami = json!({ "id": "x", "always": true, "from": "2026-01-01" });
        salami["items"] = json!([{ "type": "hat", "id": "salami_cap", "minutes": 60 }]);
        salami["more"] = json!([{ "type": "hat", "id": "pizza_hat", "minutes": 90 }]);
        roh.insert("bundles".into(), json!({ "bundles": [salami] }));
        let b = &veroeffentlichen(&roh)["bundles"][0];
        assert_eq!(b["more"][0]["quest"], "b-x-pizza-hat");
        assert_eq!(b["more"][0]["reward"], "salami_pizza_hat");
    }

    #[test]
    fn punkte_shop() {
        let roh = mitgeliefert();
        let k = zusammensetzen(&roh, Listenstand::Mitgeliefert);
        // Was Punkte kostet, darf ohne Kauf niemand tragen können, und in einem Bundle gäbe es das umsonst.
        for t in &k.shop {
            assert!(t.reward.starts_with("shop_"), "{}", t.id);
            let mut b = k.bundles.iter().flat_map(|b| &b.items);
            assert!(!b.any(|b| b.reward == t.reward), "{}", t.id);
        }
        let teil = |art: &str, preis: Value, cape: Value| {
            let mut t = json!({ "type": art, "id": "x", "price": preis, "reward": "shop_x",
                "names": { "en_us": "X" } });
            if !cape.is_null() {
                t["cape"] = cape;
            }
            let roh = BTreeMap::from([("shop".to_owned(), json!({ "shop": [t] }))]);
            zusammensetzen(&roh, Listenstand::Frisch).shop.len()
        };
        let (bild, ohne) = (json!("a".repeat(64)), Value::Null);
        assert_eq!(teil("hat", json!(5), ohne.clone()), 1);
        assert_eq!(teil("cape", json!(5), bild.clone()), 1);
        assert_eq!(teil("hat", json!(5), bild), 0);
        assert_eq!(teil("cape", json!(5), json!("../x")), 0);
        assert_eq!(teil("rakete", json!(5), ohne.clone()), 0);
        for preis in [json!(0), json!(-5), json!(1.5), json!(2_000_000)] {
            assert_eq!(teil("hat", preis, ohne.clone()), 0);
        }
    }

    #[test]
    fn kaputte_eintraege_nehmen_die_anderen_nicht_mit() {
        let hut = |id: &str| {
            json!({ "id": id, "names": { "en_us": "Hat" }, "neu": 1,
                "parts": [{ "color": "#112233", "boxes": [[0, 0, 0, 1, 1, 1]] }] })
        };
        let mut viele = hut("viele");
        viele["parts"][0]["boxes"] = json!(vec![[0, 0, 0, 1, 1, 1]; 65]);
        let mut riesig = hut("riesig");
        riesig["parts"][0]["boxes"] = json!([[0, 0, 0, 1e9, 1, 1]]);
        let mut fremd = hut("fremd");
        fremd["parts"][0]["color"] = json!("url(javascript:1)");
        let mut tief = hut("tief");
        for _ in 0..4 {
            let teile = tief["parts"].take();
            tief["parts"] = json!([{ "parts": teile }]);
        }
        let mut textur = hut("textur");
        textur["textures"] = json!({ "a": { "palette": { "x": "#000000" }, "rows": ["x"] } });
        textur["parts"][0]["texture"] = json!("b");
        let huete = json!([
            hut("gut"),
            viele,
            riesig,
            fremd,
            tief,
            textur,
            hut("../x"),
            hut("gut"),
            7,
            hut("auch")
        ]);
        let roh = BTreeMap::from([("hats".to_owned(), json!({ "hats": huete }))]);
        let k = zusammensetzen(&roh, Listenstand::Frisch);
        let ids: Vec<_> = k.hats.iter().map(|h| h.id.as_str()).collect();
        assert_eq!(ids, ["gut", "auch"]);
        assert!(!json!(k).to_string().contains("neu"));
    }

    #[test]
    fn mitternacht_in_berlin() {
        let m = |t: &str, plus| crate::als_zeit(mitternacht(t.parse().unwrap(), plus));
        assert_eq!(m("2026-12-23", 0), "2026-12-22T23:00:00.000Z");
        assert_eq!(m("2026-07-01", 1), "2026-07-01T22:00:00.000Z");
        // Tage der Umstellung 2026: 29. März und 25. Oktober
        assert_eq!(m("2026-03-29", 0), "2026-03-28T23:00:00.000Z");
        assert_eq!(m("2026-03-30", 0), "2026-03-29T22:00:00.000Z");
        assert_eq!(m("2026-10-25", 0), "2026-10-24T22:00:00.000Z");
        assert_eq!(m("2026-10-26", 0), "2026-10-25T23:00:00.000Z");
    }
}
