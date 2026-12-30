//! Was der Spieler trägt: `salami_capes/cosmetics.json`. Spiel und Launcher schreiben sie beide, deshalb wird hier
//! nie eine ganze Liste aus der Oberfläche gespeichert, sondern immer auf den neuesten Stand der Datei
//! angewandt. Gegenstück im Spiel: `LauncherCosmetics.java`.

use crate::datei;
use crate::fehler::{Code, Ergebnis, Fehler};
use crate::katalog::{Belohnungen, Katalog};
use crate::modell::{kennung, Teilmodell, HUTPLAETZE};
use crate::{sperren, Ereignis, Innen, Salami};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

const HUETE: usize = 3;
const GUERTEL: usize = 4;
const BUDDYS: usize = 3;
/// So lange nach dem Schreiben gilt eine andere Fassung als gleichzeitig entstanden.
const NACHSEHEN: Duration = Duration::from_millis(300);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Platz {
    Hand,
    #[default]
    Shoulder,
    Head,
    Follow,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Buddy {
    pub id: String,
    pub place: Platz,
}

/// `None`: Die Datei sagt nichts dazu.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Angelegtes {
    pub hats: Option<Vec<String>>,
    pub belts: Option<Vec<String>>,
    pub wings: Option<String>,
    pub buddies: Option<Vec<Buddy>>,
    pub place: Platz,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Tragbar {
    Hat,
    Belt,
    Wings,
    Buddy,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Schritt {
    Anlegen {
        teil: Tragbar,
        id: String,
        #[serde(default)]
        platz: Option<Platz>,
    },
    Ablegen {
        teil: Tragbar,
        id: String,
    },
    AllesAblegen {
        teil: Tragbar,
    },
}

type Objekt = Map<String, Value>;

/// Kennungen aus `liste` oder, wenn sie fehlt, aus dem einzelnen Feld älterer Launcher
fn ids(o: &Objekt, liste: &str, einzeln: &str, hoechstens: usize) -> Option<Vec<String>> {
    let roh: Vec<&str> = match (o.get(liste), o.get(einzeln)) {
        (Some(Value::Array(l)), _) => l.iter().filter_map(Value::as_str).collect(),
        (_, Some(Value::String(t))) => vec![t],
        _ => return None,
    };
    let mut raus: Vec<String> = vec![];
    for id in roh {
        if kennung(id) && !raus.iter().any(|r| r == id) && raus.len() < hoechstens {
            raus.push(id.into());
        }
    }
    Some(raus)
}

impl Angelegtes {
    fn aus(o: &Objekt) -> Self {
        let platz = |v: Option<&Value>| v.and_then(|v| Platz::deserialize(v).ok());
        let place = platz(o.get("place")).unwrap_or_default();
        let einzeln = o.get("buddy").and_then(Value::as_str);
        let roh: Option<Vec<Buddy>> = match o.get("buddies") {
            Some(Value::Array(l)) => Some(
                l.iter()
                    .filter_map(|b| Buddy::deserialize(b).ok())
                    .collect(),
            ),
            _ => einzeln.map(|id| {
                vec![Buddy {
                    id: id.into(),
                    place,
                }]
            }),
        };
        let buddies = roh.map(|l| {
            let mut raus: Vec<Buddy> = vec![];
            for b in l {
                let doppelt = raus.iter().any(|r| r.id == b.id || r.place == b.place);
                if kennung(&b.id) && !doppelt && raus.len() < BUDDYS {
                    raus.push(b);
                }
            }
            raus
        });
        Self {
            hats: ids(o, "hats", "hat", HUETE),
            belts: ids(o, "belts", "belt", GUERTEL),
            wings: o
                .get("wings")
                .and_then(Value::as_str)
                .filter(|w| w.is_empty() || kennung(w))
                .map(Into::into),
            buddies,
            place,
        }
    }

    /// Schreibt nur, was sich gegenüber `vorher` geändert hat; alles andere im Objekt bleibt, wie es ist.
    fn eintragen(&self, vorher: &Self, o: &mut Objekt) {
        let erstes = |l: &Vec<String>| json!(l.first().map_or("", String::as_str));
        if let Some(l) = self.hats.as_ref().filter(|_| self.hats != vorher.hats) {
            o.insert("hat".into(), erstes(l));
            o.insert("hats".into(), json!(l));
        }
        if let Some(l) = self.belts.as_ref().filter(|_| self.belts != vorher.belts) {
            o.insert("belt".into(), erstes(l));
            o.insert("belts".into(), json!(l));
        }
        if let Some(w) = self.wings.as_ref().filter(|_| self.wings != vorher.wings) {
            o.insert("wings".into(), json!(w));
        }
        let buddies = self.buddies.as_ref();
        if let Some(l) =
            buddies.filter(|_| self.buddies != vorher.buddies || self.place != vorher.place)
        {
            o.insert(
                "buddy".into(),
                json!(l.first().map_or("", |b| b.id.as_str())),
            );
            o.insert("buddies".into(), json!(l));
            o.insert("place".into(), json!(self.place));
        }
    }

    fn anwenden(&mut self, s: &Schritt, k: &Katalog, hat: impl Fn(&str) -> bool) -> Ergebnis<()> {
        match s {
            Schritt::AllesAblegen { teil } => match teil {
                Tragbar::Hat => self.hats = Some(vec![]),
                Tragbar::Belt => self.belts = Some(vec![]),
                Tragbar::Wings => self.wings = Some(String::new()),
                Tragbar::Buddy => self.buddies = Some(vec![]),
            },
            Schritt::Ablegen { teil, id } => match teil {
                Tragbar::Hat => self.hats.get_or_insert_default().retain(|h| h != id),
                Tragbar::Belt => self.belts.get_or_insert_default().retain(|h| h != id),
                Tragbar::Wings => {
                    if self.wings.as_ref().is_none_or(|w| w == id) {
                        self.wings = Some(String::new());
                    }
                }
                Tragbar::Buddy => self.buddies.get_or_insert_default().retain(|b| b.id != *id),
            },
            Schritt::Anlegen { teil, id, platz } => {
                let liste = match teil {
                    Tragbar::Hat => &k.hats,
                    Tragbar::Belt => &k.belts,
                    Tragbar::Wings => &k.wings,
                    Tragbar::Buddy => &k.buddies,
                };
                let modell = |id: &str| liste.iter().find(|m| m.id == id);
                let neu = modell(id).ok_or_else(|| {
                    Fehler::mit(
                        Code::GibtEsNicht,
                        [
                            "Dieses Teil gibt es nicht mehr.",
                            "Lade den Shop neu.",
                            "This item no longer exists.",
                            "Reload the shop.",
                        ],
                    )
                })?;
                if neu.reward.as_ref().is_some_and(|r| !hat(r)) {
                    return Err(Fehler::mit(
                        Code::NichtErlaubt,
                        [
                            "Dieses Teil hast du noch nicht freigeschaltet.",
                            "Du bekommst es über die Quests.",
                            "You have not unlocked this item yet.",
                            "You get it from quests.",
                        ],
                    ));
                }
                match teil {
                    Tragbar::Wings => self.wings = Some(id.clone()),
                    Tragbar::Hat => {
                        let l = self.hats.get_or_insert_default();
                        l.retain(|h| h != id && !modell(h).is_some_and(|h| huete_stossen(h, neu)));
                        voll(l.len(), HUETE)?;
                        l.push(id.clone());
                    }
                    Tragbar::Belt => {
                        let platz = |m: &Teilmodell| m.slot.clone().unwrap_or_else(|| "hip".into());
                        let l = self.belts.get_or_insert_default();
                        l.retain(|h| h != id && !modell(h).is_some_and(|h| platz(h) == platz(neu)));
                        voll(l.len(), GUERTEL)?;
                        l.push(id.clone());
                    }
                    Tragbar::Buddy => {
                        let place = platz.unwrap_or(self.place);
                        let l = self.buddies.get_or_insert_default();
                        let an = l.iter().position(|b| b.id == *id);
                        l.retain(|b| b.id != *id && b.place != place);
                        voll(l.len(), BUDDYS)?;
                        // Beim Umziehen behält er seine Stelle in der Liste.
                        let buddy = Buddy {
                            id: id.clone(),
                            place,
                        };
                        l.insert(an.unwrap_or(l.len()).min(l.len()), buddy);
                    }
                }
            }
        }
        // Wie im Spiel: Der Platz ist der des ersten Buddys.
        if let Some(b) = self.buddies.iter().flatten().next() {
            self.place = b.place;
        }
        Ok(())
    }
}

fn voll(n: usize, grenze: usize) -> Ergebnis<()> {
    if n < grenze {
        return Ok(());
    }
    Err(Fehler::mit(
        Code::Voll,
        [
            "Mehr kannst du davon nicht gleichzeitig tragen.",
            "Lege zuerst eins ab.",
            "You cannot wear more of these at once.",
            "Take one off first.",
        ],
    ))
}

/// Am selben Platz, oder einer füllt den Platz des anderen mit aus. Schulter-Hüte stören niemanden.
fn huete_stossen(a: &Teilmodell, b: &Teilmodell) -> bool {
    let platz = |h: &Teilmodell| match h.anchor.as_deref() {
        Some("shoulder") => "shoulder".to_owned(),
        _ => h.slot.clone().unwrap_or_else(|| HUTPLAETZE[0].into()),
    };
    platz(a) == platz(b) || a.covers.contains(&platz(b)) || b.covers.contains(&platz(a))
}

#[derive(Default)]
pub(crate) struct Beobachtet {
    zuletzt: Option<Angelegtes>,
}

/// Eine Änderung zur Zeit, auch wenn die Oberfläche mehrere schickt
static SCHREIBEN: Mutex<()> = Mutex::new(());

fn pfad(i: &Innen) -> PathBuf {
    i.wurzel.join("salami_capes").join("cosmetics.json")
}

/// Bytes der Datei und ihr Inhalt. Kaputtes ist `None` neben den Bytes.
fn lesen(pfad: &std::path::Path) -> Ergebnis<(Option<Vec<u8>>, Option<Objekt>)> {
    let Some(b) = datei::bytes(pfad)? else {
        return Ok((None, Some(Objekt::new())));
    };
    let o = serde_json::from_slice(&b).ok();
    Ok((Some(b), o))
}

/// Wendet `aenderung` auf den neuesten Stand an. Schreibt das Spiel dazwischen, wird noch einmal gelesen.
fn aendern(
    pfad: &std::path::Path,
    mut aenderung: impl FnMut(&mut Angelegtes) -> Ergebnis<()>,
) -> Ergebnis<(Angelegtes, Vec<u8>)> {
    for _ in 0..20 {
        let (bytes, inhalt) = lesen(pfad)?;
        let mut o = inhalt.unwrap_or_default();
        let vorher = Angelegtes::aus(&o);
        let mut neu = vorher.clone();
        aenderung(&mut neu)?;
        neu.eintragen(&vorher, &mut o);
        let text = serde_json::to_vec(&o).expect("Objekt ist JSON");
        if neu == vorher && bytes.is_some() {
            return Ok((neu, bytes.unwrap_or_default()));
        }
        let kaputt = bytes
            .as_ref()
            .is_some_and(|b| serde_json::from_slice::<Objekt>(b).is_err());
        if kaputt {
            if datei::bytes(pfad)? != bytes {
                continue;
            }
            datei::beiseite(pfad)?;
        }
        let erwartet = bytes.filter(|_| !kaputt);
        if datei::schreiben_wenn(pfad, &text, erwartet)? {
            return Ok((neu, text));
        }
    }
    Err(Fehler::Kern(salami_core::Fehler::datei(
        pfad,
        "wird ständig von einem anderen Programm geändert",
    )))
}

impl Salami {
    pub fn angelegtes_lesen(&self) -> Ergebnis<Angelegtes> {
        let (_, o) = lesen(&pfad(&self.0))?;
        Ok(Angelegtes::aus(&o.unwrap_or_default()))
    }

    /// Alle Schritte oder keiner
    pub async fn angelegtes_aendern(&self, schritte: Vec<Schritt>) -> Ergebnis<Angelegtes> {
        let i = self.0.clone();
        let wer = i.wer()?;
        let katalog = i.katalog.katalog();
        let mut belohnungen = i.katalog.belohnungen(Some(wer.uuid));
        if fehlt_belohnung(&schritte, &katalog, &belohnungen) {
            // Vielleicht gerade erst verdient, z. B. am Handy.
            let _ = i.belohnungen_holen(&wer, Duration::from_secs(5)).await;
            belohnungen = i.katalog.belohnungen(Some(wer.uuid));
        }
        let arbeit = move || {
            let pfad = pfad(&i);
            let anwenden = |a: &mut Angelegtes| {
                schritte
                    .iter()
                    .try_for_each(|s| a.anwenden(s, &katalog, |r| belohnungen.hat(r)))
            };
            let _eine = sperren(&SCHREIBEN);
            let (mut neu, geschrieben) = aendern(&pfad, anwenden)?;
            // Hat das Spiel seinen Stand im selben Augenblick gespeichert, wäre der Klick hier verloren.
            std::thread::sleep(NACHSEHEN);
            if datei::bytes(&pfad)?.is_some_and(|b| b != geschrieben) {
                neu = aendern(&pfad, anwenden)?.0;
            }
            sperren(&i.angelegtes).zuletzt = Some(neu.clone());
            i.senden(Ereignis::AngelegtesGeaendert);
            Ok(neu)
        };
        crate::blockierend(arbeit).await
    }
}

fn fehlt_belohnung(schritte: &[Schritt], k: &Katalog, b: &Belohnungen) -> bool {
    let alle = [&k.hats, &k.belts, &k.wings, &k.buddies];
    schritte.iter().any(|s| match s {
        Schritt::Anlegen { id, .. } => alle
            .iter()
            .flat_map(|l| l.iter())
            .any(|m| m.id == *id && m.reward.as_ref().is_some_and(|r| !b.hat(r))),
        _ => false,
    })
}

/// Merkt, wenn das Spiel etwas geändert hat, und sieht nach neuen Capes aus dem Spiel.
pub(crate) async fn beobachten(i: Arc<Innen>) {
    let marke = |p: PathBuf| {
        let m = std::fs::metadata(p).ok()?;
        Some((m.modified().ok()?, m.len()))
    };
    let capes = i.wurzel.join("salami_capes").join("capes.json");
    let mut davor = (None, None);
    let mut erstes = true;
    loop {
        let jetzt = (marke(pfad(&i)), marke(capes.clone()));
        if jetzt.0 != davor.0 {
            if let Ok((_, Some(o))) = lesen(&pfad(&i)) {
                let neu = Angelegtes::aus(&o);
                let vorher = sperren(&i.angelegtes).zuletzt.replace(neu.clone());
                if !erstes && vorher.as_ref() != Some(&neu) {
                    i.senden(Ereignis::AngelegtesGeaendert);
                }
            }
        }
        if jetzt.1 != davor.1 && !erstes && i.capes.fremd_geaendert(jetzt.1) {
            i.senden(Ereignis::SalamicapesGeaendert);
        }
        davor = jetzt;
        erstes = false;
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::katalog::Listenstand;

    fn teil(id: &str, weiter: Value) -> Teilmodell {
        let mut v = json!({ "id": id, "names": { "en_us": id }, "parts": [] });
        v.as_object_mut()
            .unwrap()
            .extend(weiter.as_object().unwrap().clone());
        serde_json::from_value(v).unwrap()
    }

    fn katalog() -> Katalog {
        let t = |id, w| teil(id, w);
        Katalog {
            stand: Listenstand::Frisch,
            hats: vec![
                t("muetze", json!({})),
                t("helm", json!({ "slot": "head" })),
                t("brille", json!({ "slot": "face" })),
                t("kapuze", json!({ "covers": ["face"] })),
                t("ring", json!({ "slot": "top" })),
                t("krone", json!({ "slot": "top", "reward": "gold" })),
            ],
            buddies: ["a", "b", "c", "d"].map(|b| t(b, json!({}))).into(),
            belts: vec![
                t("schwert", json!({})),
                t("tasche", json!({ "slot": "hip" })),
                t("schal", json!({ "slot": "neck" })),
            ],
            wings: vec![t("eis", json!({}))],
            emotes: vec![],
            bundles: vec![],
            shop: vec![],
        }
    }

    fn schritt(v: Value) -> Schritt {
        serde_json::from_value(v).unwrap()
    }

    fn an(teil: &str, id: &str) -> Schritt {
        schritt(json!({ "art": "anlegen", "teil": teil, "id": id }))
    }

    fn mach(a: &mut Angelegtes, s: Schritt) -> Result<(), &'static str> {
        a.anwenden(&s, &katalog(), |r| r == "silber")
            .map_err(|f| f.code())
    }

    #[test]
    fn plaetze() {
        let mut a = Angelegtes::default();
        for id in ["muetze", "brille", "ring"] {
            mach(&mut a, an("hat", id)).unwrap();
        }
        assert_eq!(a.hats.as_ref().unwrap().len(), 3);
        mach(&mut a, an("hat", "helm")).unwrap();
        assert_eq!(a.hats.as_ref().unwrap(), &["brille", "ring", "helm"]);
        // Die Kapuze füllt auch das Gesicht aus, und umgekehrt.
        mach(&mut a, an("hat", "kapuze")).unwrap();
        assert_eq!(a.hats.as_ref().unwrap(), &["ring", "kapuze"]);
        mach(&mut a, an("hat", "brille")).unwrap();
        assert_eq!(a.hats.as_ref().unwrap(), &["ring", "brille"]);
        assert_eq!(mach(&mut a, an("hat", "krone")), Err("nicht_erlaubt"));
        assert_eq!(mach(&mut a, an("hat", "weg")), Err("gibt_es_nicht"));
        mach(&mut a, an("belt", "schwert")).unwrap();
        mach(&mut a, an("belt", "schal")).unwrap();
        mach(&mut a, an("belt", "tasche")).unwrap();
        assert_eq!(a.belts.as_ref().unwrap(), &["schal", "tasche"]);
    }

    #[test]
    fn buddys() {
        let mut a = Angelegtes::default();
        let mit = |id: &str, platz: &str| {
            schritt(json!({ "art": "anlegen", "teil": "buddy", "id": id, "platz": platz }))
        };
        mach(&mut a, an("buddy", "a")).unwrap();
        mach(&mut a, mit("b", "hand")).unwrap();
        mach(&mut a, mit("c", "head")).unwrap();
        assert_eq!(mach(&mut a, mit("d", "follow")), Err("voll"));
        // Am besetzten Platz wird getauscht.
        mach(&mut a, mit("d", "hand")).unwrap();
        // Umziehen auf einen freien Platz ändert die Reihenfolge nicht.
        mach(&mut a, mit("a", "follow")).unwrap();
        let l: Vec<_> = a
            .buddies
            .iter()
            .flatten()
            .map(|b| (b.id.as_str(), b.place))
            .collect();
        assert_eq!(
            l,
            [("a", Platz::Follow), ("c", Platz::Head), ("d", Platz::Hand)]
        );
        assert_eq!(a.place, Platz::Follow);
        mach(
            &mut a,
            schritt(json!({ "art": "alles_ablegen", "teil": "buddy" })),
        )
        .unwrap();
        assert_eq!(a.place, Platz::Follow);
    }

    #[test]
    fn unbekanntes_und_ungesagtes_bleibt() {
        let o = tempfile::tempdir().unwrap();
        let p = o.path().join("cosmetics.json");
        std::fs::write(
            &p,
            r#"{"hat":"muetze","buddy":"","place":"hand","mini":{"an":true}}"#,
        )
        .unwrap();
        let (neu, _) = aendern(&p, |a| {
            a.anwenden(&an("wings", "eis"), &katalog(), |_| false)
        })
        .unwrap();
        assert_eq!(neu.hats, Some(vec!["muetze".into()]));
        assert_eq!(neu.belts, None);
        let v: Value = serde_json::from_slice(&std::fs::read(&p).unwrap()).unwrap();
        assert_eq!(
            v,
            json!({ "hat": "muetze", "buddy": "", "place": "hand", "mini": { "an": true }, "wings": "eis" })
        );
    }

    #[test]
    fn spiel_schreibt_dazwischen() {
        let o = tempfile::tempdir().unwrap();
        let p = o.path().join("cosmetics.json");
        std::fs::write(
            &p,
            r#"{"hats":[],"belts":[],"wings":"","buddies":[],"place":"head"}"#,
        )
        .unwrap();
        let mut runde = 0;
        let (neu, _) = aendern(&p, |a| {
            runde += 1;
            if runde == 1 {
                std::fs::write(&p, r#"{"hats":["muetze"],"belts":["schal"],"wings":""}"#).unwrap();
            }
            a.anwenden(&an("wings", "eis"), &katalog(), |_| false)
        })
        .unwrap();
        assert_eq!(runde, 2);
        assert_eq!(neu.hats, Some(vec!["muetze".into()]));
        assert_eq!(neu.belts, Some(vec!["schal".into()]));
        assert_eq!(neu.wings.as_deref(), Some("eis"));
    }

    #[test]
    fn kaputte_datei_bleibt_als_kopie() {
        let o = tempfile::tempdir().unwrap();
        let p = o.path().join("cosmetics.json");
        std::fs::write(&p, "{\"hats\":[\"mue").unwrap();
        aendern(&p, |a| {
            a.anwenden(&an("wings", "eis"), &katalog(), |_| false)
        })
        .unwrap();
        let namen: Vec<_> = std::fs::read_dir(o.path())
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        assert!(
            namen
                .iter()
                .any(|n| n.starts_with("cosmetics.json.kaputt-")),
            "{namen:?}"
        );
    }

    #[test]
    fn unerlaubtes_in_der_datei() {
        let o = json!({ "hats": ["../x", "a", "a", "b", "c", "d"], "wings": "A B",
            "buddies": [{ "id": "a", "place": "hand" }, { "id": "b", "place": "hand" }, { "id": "c", "place": "mond" }] });
        let a = Angelegtes::aus(o.as_object().unwrap());
        assert_eq!(a.hats.unwrap(), ["a", "b", "c"]);
        assert_eq!(a.wings, None);
        assert_eq!(a.buddies.unwrap().len(), 1);
    }

    /// Alles oder nichts, auch in der Datei
    #[test]
    fn scheitert_ein_schritt_bleibt_die_datei() {
        let o = tempfile::tempdir().unwrap();
        let p = o.path().join("cosmetics.json");
        std::fs::write(&p, r#"{"wings":""}"#).unwrap();
        let r = aendern(&p, |a| {
            a.anwenden(&an("wings", "eis"), &katalog(), |_| false)?;
            a.anwenden(&an("hat", "krone"), &katalog(), |_| false)
        });
        assert!(r.is_err());
        assert_eq!(std::fs::read(&p).unwrap(), br#"{"wings":""}"#);
    }
}
