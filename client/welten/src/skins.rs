//! Eigene Skins (`minecraft_skins.json`) und der letzte bekannte Stand je Spieler (`active_skins.json`) im
//! bisherigen Format. Unbekannte Felder und nicht lesbare Einträge bleiben erhalten, kaputte Dateien als Sicherung.

use crate::bild::{als_adresse, aus_base64, masse};
use crate::mojang::Netz;
use crate::{datei, Ergebnis, Fehler};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use uuid::Uuid;

const SAMMLUNG: &str = "minecraft_skins.json";
const AKTIVE: &str = "active_skins.json";
const DATEI_HOECHSTENS: u64 = 256 << 20;
pub(crate) const SKIN_HOECHSTENS: usize = 2 << 20;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Arme {
    #[default]
    Classic,
    Slim,
}

impl Arme {
    pub(crate) fn wert(self) -> &'static str {
        match self {
            Self::Classic => "classic",
            Self::Slim => "slim",
        }
    }
    pub(crate) fn aus(text: &str) -> Self {
        if text.eq_ignore_ascii_case("slim") {
            Self::Slim
        } else {
            Self::Classic
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Skin {
    pub id: String,
    pub name: String,
    pub arme: Arme,
    /// `data:`-Adresse; fehlt, wenn das gespeicherte Bild kein Skin ist.
    pub bild: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Sammlung {
    pub skins: Vec<Skin>,
    /// Die Datei war kaputt und liegt jetzt hier; die Sammlung beginnt neu.
    pub gesichert: Option<PathBuf>,
}

/// Skins und Mojang-Capes. Klone teilen sich Sperren und Wartezeiten.
#[derive(Clone)]
pub struct Skins {
    ordner: PathBuf,
    dateien: Arc<Mutex<()>>,
    pub(crate) netz: Netz,
    pub(crate) fremde: Fremde,
}

/// Skins anderer Spieler und wann sie geladen wurden
pub(crate) type Fremde = Arc<tokio::sync::Mutex<HashMap<Uuid, (Instant, (Option<String>, Arme))>>>;

/// Echter Skin? Das Bild wird dafür ganz gelesen, die Maße stehen schon vorher fest.
pub(crate) fn skin_pruefen(png: &[u8]) -> Ergebnis<()> {
    let gut = png.len() <= SKIN_HOECHSTENS
        && matches!(masse(png), Some((64, 64 | 32)))
        && image::load_from_memory_with_format(png, image::ImageFormat::Png).is_ok();
    if gut {
        Ok(())
    } else {
        Err(Fehler::KeinSkin)
    }
}

/// Zeit in derselben Schreibweise wie ein vorhandener Wert, sonst als Text.
fn jetzt(vorbild: Option<&Value>) -> Value {
    let jetzt = chrono::Utc::now();
    match vorbild {
        Some(Value::Number(_)) => json!(jetzt.timestamp_millis()),
        _ => json!(jetzt.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)),
    }
}

/// Datei mit Feld `skins`; dessen Form prüft `passt`.
fn json_lesen(pfad: &Path, passt: fn(&Value) -> bool) -> Ergebnis<(Value, Option<PathBuf>)> {
    let daten = match datei::lesen(pfad, DATEI_HOECHSTENS) {
        Ok(d) => d,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok((json!({}), None)),
        Err(e) => return Err(Fehler::datei(pfad, e)),
    };
    let wert = daten
        .and_then(|d| serde_json::from_slice::<Value>(&d).ok())
        .filter(|w| w.is_object() && w.get("skins").is_none_or(passt));
    match wert {
        Some(w) => Ok((w, None)),
        None => Ok((json!({}), Some(datei::sichern(pfad)?))),
    }
}

fn json_schreiben(pfad: &Path, wert: &Value) -> Ergebnis<()> {
    Ok(salami_core::datei::schreiben(
        pfad,
        wert.to_string().as_bytes(),
    )?)
}

fn text<'a>(wert: &'a Value, feld: &str) -> &'a str {
    wert.get(feld).and_then(Value::as_str).unwrap_or_default()
}

/// Gespeichertes Bild als `data:`-Adresse
fn bild(eintrag: &Value) -> Option<String> {
    let png = aus_base64(text(eintrag, "base64_data"))?;
    matches!(masse(&png), Some((64, 64 | 32))).then(|| als_adresse(&png))
}

fn als_skin(eintrag: &Value) -> Option<Skin> {
    let id = text(eintrag, "id");
    (!id.is_empty()).then(|| Skin {
        id: id.into(),
        name: text(eintrag, "name").into(),
        arme: Arme::aus(text(eintrag, "variant")),
        bild: bild(eintrag),
    })
}

fn name_pruefen(name: &str) -> Ergebnis<&str> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 100 {
        return Err(Fehler::eingabe((
            "Der Skin braucht einen Namen mit höchstens 100 Zeichen.",
            "The skin needs a name of up to 100 characters.",
        )));
    }
    Ok(name)
}

fn uuid_schlicht(uuid: &str) -> String {
    uuid.replace('-', "").to_ascii_lowercase()
}

/// Eintrag eines Spielers; `skins` ist eine Liste oder nach UUID benannt.
fn aktiver<'a>(wurzel: &'a mut Value, uuid: &str) -> Option<&'a mut Value> {
    let uuid = uuid_schlicht(uuid);
    let passt = |e: &Value| uuid_schlicht(text(e, "uuid")) == uuid;
    match wurzel.get_mut("skins")? {
        Value::Array(l) => l.iter_mut().find(|e| passt(e)),
        Value::Object(o) => o
            .iter_mut()
            .find(|(k, e)| e.is_object() && (uuid_schlicht(k) == uuid || passt(e)))
            .map(|e| e.1),
        _ => None,
    }
}

impl Skins {
    /// `ordner` ist die Wurzel der Launcher-Daten.
    pub fn neu(ordner: impl Into<PathBuf>, adressen: crate::Adressen) -> Ergebnis<Self> {
        Ok(Self {
            ordner: ordner.into(),
            dateien: Default::default(),
            netz: Netz::neu(adressen)?,
            fremde: Default::default(),
        })
    }

    pub fn sammlung(&self) -> Ergebnis<Sammlung> {
        let _eins = self.sperren();
        let (wurzel, gesichert) = self.sammlung_lesen()?;
        let skins = wurzel.get("skins").and_then(Value::as_array);
        Ok(Sammlung {
            skins: skins.into_iter().flatten().filter_map(als_skin).collect(),
            gesichert,
        })
    }

    fn sperren(&self) -> std::sync::MutexGuard<'_, ()> {
        self.dateien.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn sammlung_lesen(&self) -> Ergebnis<(Value, Option<PathBuf>)> {
        json_lesen(&self.ordner.join(SAMMLUNG), Value::is_array)
    }

    fn sammlung_aendern<T>(&self, tun: impl FnOnce(&mut Vec<Value>) -> Ergebnis<T>) -> Ergebnis<T> {
        let _eins = self.sperren();
        let (mut wurzel, _) = self.sammlung_lesen()?;
        if wurzel.get("skins").is_none() {
            wurzel["skins"] = json!([]);
        }
        let liste = wurzel["skins"].as_array_mut().expect("beim Lesen geprüft");
        let ergebnis = tun(liste)?;
        json_schreiben(&self.ordner.join(SAMMLUNG), &wurzel)?;
        Ok(ergebnis)
    }

    /// Nimmt ein geprüftes Bild auf.
    pub(crate) fn aufnehmen(&self, name: &str, png: &[u8], arme: Arme) -> Ergebnis<Skin> {
        skin_pruefen(png)?;
        let name = name_pruefen(name)?;
        self.sammlung_aendern(|l| {
            let eintrag = json!({
                "id": uuid::Uuid::new_v4().to_string(),
                "name": name,
                "base64_data": STANDARD.encode(png),
                "variant": arme.wert(),
                "description": "",
                "added_at": jetzt(l.iter().find_map(|e| e.get("added_at"))),
            });
            let skin = als_skin(&eintrag).expect("eben gebaut");
            l.push(eintrag);
            Ok(skin)
        })
    }

    pub fn aendern(&self, id: &str, name: &str, arme: Arme) -> Ergebnis<()> {
        let name = name_pruefen(name)?;
        self.sammlung_aendern(|l| {
            let i = stelle(l, id)?;
            let e = &mut l[i];
            e["name"] = json!(name);
            e["variant"] = json!(arme.wert());
            Ok(())
        })
    }

    pub fn loeschen(&self, id: &str) -> Ergebnis<()> {
        self.sammlung_aendern(|l| {
            let i = stelle(l, id)?;
            l.remove(i);
            Ok(())
        })
    }

    /// Bild und Arme eines gesammelten Skins
    pub(crate) fn gesammelt(&self, id: &str) -> Ergebnis<(Vec<u8>, Arme)> {
        let _eins = self.sperren();
        let (wurzel, _) = self.sammlung_lesen()?;
        let leer = vec![];
        let l = wurzel.get("skins").and_then(Value::as_array);
        let l = l.unwrap_or(&leer);
        let e = &l[stelle(l, id)?];
        let png = aus_base64(text(e, "base64_data")).ok_or(Fehler::KeinSkin)?;
        Ok((png, Arme::aus(text(e, "variant"))))
    }

    /// Gespeicherter Stand eines Spielers, roh.
    pub(crate) fn aktiv_lesen(&self, uuid: &str) -> Ergebnis<Option<Value>> {
        let _eins = self.sperren();
        let (mut wurzel, _) = self.aktive_lesen()?;
        Ok(aktiver(&mut wurzel, uuid).cloned())
    }

    fn aktive_lesen(&self) -> Ergebnis<(Value, Option<PathBuf>)> {
        json_lesen(&self.ordner.join(AKTIVE), |s| s.is_array() || s.is_object())
    }

    /// Setzt nur die genannten Felder, alles andere am Eintrag bleibt.
    pub(crate) fn aktiv_merken(&self, uuid: &str, felder: Map<String, Value>) -> Ergebnis<()> {
        let _eins = self.sperren();
        let (mut wurzel, _) = self.aktive_lesen()?;
        if wurzel.get("skins").is_none() {
            wurzel["skins"] = json!({});
        }
        if aktiver(&mut wurzel, uuid).is_none() {
            let neu = json!({"uuid": uuid, "source": "mojang"});
            match &mut wurzel["skins"] {
                Value::Array(l) => l.push(neu),
                s => s[uuid] = neu,
            }
        }
        let e = aktiver(&mut wurzel, uuid).expect("eben angelegt");
        e["updated_at"] = jetzt(e.get("updated_at"));
        for (name, wert) in felder {
            e[name] = wert;
        }
        json_schreiben(&self.ordner.join(AKTIVE), &wurzel)
    }
}

fn stelle(l: &[Value], id: &str) -> Ergebnis<usize> {
    l.iter()
        .position(|e| text(e, "id") == id && !id.is_empty())
        .ok_or_else(|| Fehler::Verschwunden { name: id.into() })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bild::png;
    use std::fs;

    fn skins(o: &Path) -> Skins {
        Skins::neu(o, Default::default()).unwrap()
    }

    fn json(o: &Path, name: &str) -> Value {
        serde_json::from_slice(&fs::read(o.join(name)).unwrap()).unwrap()
    }

    #[test]
    fn sammlung_behaelt_fremdes() {
        let t = tempfile::tempdir().unwrap();
        let s = skins(t.path());
        assert_eq!(s.sammlung().unwrap().skins, []);
        let alt = json!({"version": 3, "skins": [
            {"id": "a", "name": "Alt", "base64_data": STANDARD.encode(png(64, 32)), "variant": "slim",
             "description": "d", "added_at": 17, "stern": true},
            {"kaputt": 1}, 5,
            {"id": "b", "name": "Kein Bild", "base64_data": "%%", "variant": "classic"}
        ]});
        fs::write(t.path().join(SAMMLUNG), alt.to_string()).unwrap();
        let l = s.sammlung().unwrap();
        assert_eq!(l.skins.len(), 2);
        assert!(l.skins[0].bild.is_some() && l.skins[1].bild.is_none());
        assert_eq!(l.skins[0].arme, Arme::Slim);
        let neu = s.aufnehmen(" Neu ", &png(64, 64), Arme::Classic).unwrap();
        s.aendern("a", "Um", Arme::Classic).unwrap();
        s.loeschen("b").unwrap();
        assert!(matches!(s.loeschen("b"), Err(Fehler::Verschwunden { .. })));
        assert!(s.aendern(&neu.id, " ", Arme::Slim).is_err());
        let j = json(t.path(), SAMMLUNG);
        assert_eq!(j["version"], 3);
        let mut soll = alt["skins"][0].clone();
        soll["name"] = json!("Um");
        soll["variant"] = json!("classic");
        assert_eq!(j["skins"][0], soll);
        assert_eq!(j["skins"][1], json!({"kaputt": 1}));
        assert_eq!(j["skins"][3]["name"], "Neu");
        assert!(
            j["skins"][3]["added_at"].is_i64(),
            "Schreibweise wie bisher"
        );
        assert_eq!(s.gesammelt(&neu.id).unwrap().0, png(64, 64));
    }

    #[test]
    fn kaputte_datei_wird_gesichert() {
        for kaputt in ["", "{\"skins\": [", "[]", "{\"skins\": 5}"] {
            let t = tempfile::tempdir().unwrap();
            fs::write(t.path().join(SAMMLUNG), kaputt).unwrap();
            let s = skins(t.path());
            let l = s.sammlung().unwrap();
            let gesichert = l.gesichert.expect("Sicherung");
            assert_eq!(fs::read_to_string(gesichert).unwrap(), kaputt);
            s.aufnehmen("x", &png(64, 64), Arme::Slim).unwrap();
            let l = s.sammlung().unwrap();
            assert!(l.skins.len() == 1 && l.gesichert.is_none());
        }
    }

    #[test]
    fn nur_echte_skins() {
        let mut halb = png(64, 64);
        halb.truncate(100);
        let mut dick = png(64, 64);
        dick.resize(SKIN_HOECHSTENS + 1, 0);
        for boese in [
            png(128, 128),
            png(64, 63),
            png(32, 64),
            halb,
            dick,
            vec![],
            b"GIF89a".into(),
        ] {
            assert!(matches!(skin_pruefen(&boese), Err(Fehler::KeinSkin)));
        }
        assert!(skin_pruefen(&png(64, 32)).is_ok());
    }

    #[test]
    fn aktive_als_liste_oder_nach_uuid() {
        let mit = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
        let ohne = uuid_schlicht(mit);
        let eintrag = json!({"uuid": mit, "variant": "slim", "source": "x", "mehr": 1});
        let fremd = json!({"uuid": "0", "source": "y"});
        for form in [
            json!([fremd, eintrag]),
            json!({"0": fremd, mit: eintrag}),
            json!({"0": fremd, &ohne: eintrag}),
        ] {
            let t = tempfile::tempdir().unwrap();
            fs::write(t.path().join(AKTIVE), json!({"skins": form}).to_string()).unwrap();
            let s = skins(t.path());
            let felder = json!({"variant": "classic"}).as_object().unwrap().clone();
            s.aktiv_merken(&ohne, felder.clone()).unwrap();
            let e = s.aktiv_lesen(mit).unwrap().unwrap();
            assert_eq!(
                (&e["variant"], &e["mehr"], &e["source"]),
                (&json!("classic"), &json!(1), &json!("x"))
            );
            s.aktiv_merken("neu", felder).unwrap();
            assert!(s.aktiv_lesen("neu").unwrap().is_some());
            let n = &json(t.path(), AKTIVE)["skins"];
            let n = n
                .as_array()
                .map_or_else(|| n.as_object().unwrap().len(), Vec::len);
            assert_eq!(n, 3);
        }
    }
}
