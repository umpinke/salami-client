//! Das Mini Me lebt allein in den Einstellungen der Mod. Der Launcher merkt sich die Wahl und trägt sie vor dem
//! nächsten Spielstart dort ein; was der Spieler im Spiel ändert, gilt danach auch hier.

use crate::{im_hintergrund, App, Ergebnis};
use salami_dienste::angelegtes::Platz;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

const HOECHSTENS: u64 = 4 << 20;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
struct Wahl {
    platz: Option<Platz>,
    /// Wessen Skin; `None`: der Spieler selbst
    #[serde(default)]
    name: Option<String>,
    /// Unix-Millisekunden
    geaendert: i64,
    /// Je Spielordner der Stand, der dort zuletzt eingetragen wurde
    #[serde(default)]
    eingetragen: BTreeMap<String, String>,
}

impl Wahl {
    fn marke(&self, spieler: &str) -> String {
        let name = self.name.as_deref().unwrap_or(spieler);
        format!("{}/{name}", self.geaendert)
    }
}

/// Was die Mod an dieser Stelle speichert
#[derive(Debug, PartialEq)]
struct Eintrag {
    platz: Option<Platz>,
    name: String,
}

fn config(spielordner: &Path) -> PathBuf {
    spielordner.join("config/salami/config.json")
}

fn schluessel(spielordner: &Path) -> String {
    let echt = spielordner.canonicalize();
    let pfad = echt.as_deref().unwrap_or(spielordner);
    pfad.to_string_lossy().into_owned()
}

type Werte = Map<String, Value>;

/// Die Datei, wie sie dasteht, und ihr Inhalt. `Ok(None)`: gibt es nicht. Unlesbares ist ein Fehler, damit es niemand überschreibt.
fn lesen(pfad: &Path) -> std::io::Result<Option<(Vec<u8>, Werte)>> {
    match fs::metadata(pfad) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e),
        Ok(m) if m.len() > HOECHSTENS => return Err(ErrorKind::InvalidData.into()),
        Ok(_) => {}
    }
    let roh = fs::read(pfad)?;
    let werte = serde_json::from_slice(&roh)?;
    Ok(Some((roh, werte)))
}

fn eintrag(config: &Map<String, Value>) -> Option<Eintrag> {
    let m = config.get("modules")?.get("minime")?;
    let s = m.get("settings")?;
    let an = m.get("enabled").and_then(Value::as_bool).unwrap_or(true);
    let platz = s.get("place")?.as_str()?.to_ascii_lowercase();
    Some(Eintrag {
        platz: serde_json::from_value(platz.into()).ok().filter(|_| an),
        name: s.get("name")?.as_str()?.into(),
    })
}

/// Lässt alles andere stehen. `false`: Die Datei sieht anders aus als erwartet.
fn eintragen(config: &mut Map<String, Value>, platz: Option<Platz>, name: &str) -> bool {
    let leer = || json!({});
    let module = config.entry("modules").or_insert_with(leer);
    let Some(module) = module.as_object_mut() else {
        return false;
    };
    let mini = module.entry("minime").or_insert_with(leer);
    let Some(mini) = mini.as_object_mut() else {
        return false;
    };
    // Das Modul bleibt an, sonst sieht man auch die Mini Mes der anderen nicht mehr.
    if platz.is_some() || !mini.contains_key("enabled") {
        mini.insert("enabled".into(), true.into());
    }
    let s = mini.entry("settings").or_insert_with(leer);
    let Some(s) = s.as_object_mut() else {
        return false;
    };
    let platz = platz.map_or("NONE".into(), |p| {
        let p = serde_json::to_value(p).expect("nur ein Name");
        p.as_str().unwrap_or_default().to_ascii_uppercase()
    });
    s.insert("place".into(), platz.into());
    s.insert("name".into(), name.into());
    true
}

/// Schreibt nur, wenn die Datei noch so aussieht wie beim Lesen.
fn datei_aendern(
    pfad: &Path,
    anlegen: bool,
    aendern: impl FnOnce(&mut Map<String, Value>) -> bool,
) -> std::io::Result<bool> {
    let (vorher, mut werte) = match lesen(pfad)? {
        Some((roh, werte)) => (Some(roh), werte),
        None if anlegen => (None, Map::new()),
        None => return Ok(false),
    };
    if !aendern(&mut werte) {
        return Ok(false);
    }
    if let Some(o) = pfad.parent() {
        fs::create_dir_all(o)?;
    }
    let gleich = || fs::read(pfad).ok() == vorher;
    salami_core::datei::schreiben_wenn(pfad, &serde_json::to_vec_pretty(&werte)?, gleich)
        .map_err(|f| std::io::Error::other(f.code()))
}

/// Das Einstellungsprofil, das in jedem Spiel gilt; es gewinnt beim Start gegen die Datei des Spielordners.
fn ueberall(profile: &Path) -> Option<PathBuf> {
    let (_, geteilt) = lesen(&profile.join("shared.json")).ok()??;
    let id = geteilt.get("active")?.as_str()?;
    let gut = (8..=32).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    gut.then(|| profile.join(format!("{id}.json")))
}

fn wahl_lesen(pfad: &Path) -> Option<Wahl> {
    let (_, werte) = lesen(pfad).ok()??;
    serde_json::from_value(werte.into()).ok()
}

fn vor_dem_spiel(wurzel: &Path, spielordner: &Path, spieler: &str) -> std::io::Result<()> {
    let pfad = datei(wurzel);
    let Some(mut w) = wahl_lesen(&pfad) else {
        return Ok(());
    };
    let (wo, marke) = (schluessel(spielordner), w.marke(spieler));
    if w.eingetragen.get(&wo) == Some(&marke) {
        return Ok(());
    }
    let name = w.name.clone().unwrap_or_else(|| spieler.into());
    if !datei_aendern(&config(spielordner), true, |c| eintragen(c, w.platz, &name))? {
        return Ok(());
    }
    if let Some(p) = ueberall(&wurzel.join("salami_profiles")) {
        datei_aendern(&p, false, |c| {
            // Neuer als jeder Abgleich: Sonst nähme das Spiel den alten Stand.
            c.insert("savedAt".into(), jetzt().into());
            c.contains_key("modules") && eintragen(c, w.platz, &name)
        })?;
    }
    w.eingetragen.insert(wo, marke);
    speichern(&pfad, &w)
}

/// Hat der Spieler das Mini Me im Spiel geändert, gilt das ab jetzt überall.
fn nach_dem_spiel(wurzel: &Path, spielordner: &Path, spieler: &str) -> std::io::Result<bool> {
    let pfad = datei(wurzel);
    let Some(mut w) = wahl_lesen(&pfad) else {
        return Ok(false);
    };
    let wo = schluessel(spielordner);
    // Wurde inzwischen hier etwas gewählt, ist das neuer.
    if w.eingetragen.get(&wo) != Some(&w.marke(spieler)) {
        return Ok(false);
    }
    let Some(e) = lesen(&config(spielordner))?.and_then(|c| eintrag(&c.1)) else {
        return Ok(false);
    };
    let name = Some(e.name).filter(|n| !n.is_empty() && !n.eq_ignore_ascii_case(spieler));
    if (e.platz, &name) == (w.platz, &w.name) {
        return Ok(false);
    }
    w.platz = e.platz;
    w.name = name;
    w.geaendert = jetzt().max(w.geaendert + 1);
    let marke = w.marke(spieler);
    w.eingetragen.insert(wo, marke);
    speichern(&pfad, &w)?;
    Ok(true)
}

fn datei(wurzel: &Path) -> PathBuf {
    wurzel.join("salami_dienste/mini_me.json")
}

fn jetzt() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn speichern(pfad: &Path, w: &Wahl) -> std::io::Result<()> {
    if let Some(o) = pfad.parent() {
        fs::create_dir_all(o)?;
    }
    salami_core::datei::schreiben(pfad, &serde_json::to_vec_pretty(w)?)
        .map_err(|f| std::io::Error::other(f.code()))
}

impl App {
    /// Wo das Mini Me sitzt; `None`: aus. Ohne eigene Wahl zählt, was im zuletzt gespielten Profil gilt.
    pub async fn mini_me(&self) -> Ergebnis<Option<Platz>> {
        let app = self.clone();
        im_hintergrund(move || {
            if let Some(w) = wahl_lesen(&datei(&app.daten.ordner.wurzel)) {
                return Ok(w.platz);
            }
            let zuletzt = app.einstellungen()?.last_played_profile;
            let Some(id) = zuletzt.and_then(|p| p.parse().ok()) else {
                return Ok(None);
            };
            let Ok(p) = app.daten.profil(id) else {
                return Ok(None);
            };
            let ordner = app.daten.ordner.spielordner(&p)?;
            let da = lesen(&config(&ordner)).ok().flatten();
            Ok(da.and_then(|c| eintrag(&c.1)).and_then(|e| e.platz))
        })
        .await
    }

    /// Gilt ab dem nächsten Spielstart.
    pub async fn mini_me_setzen(&self, platz: Option<Platz>) -> Ergebnis<()> {
        let pfad = datei(&self.daten.ordner.wurzel);
        im_hintergrund(move || {
            let mut w = wahl_lesen(&pfad).unwrap_or_default();
            w.platz = platz;
            // Hier wählt man immer sich selbst.
            w.name = None;
            w.geaendert = jetzt().max(w.geaendert + 1);
            Ok(speichern(&pfad, &w).map_err(|e| salami_core::Fehler::datei(&pfad, e))?)
        })
        .await
    }

    /// Hält keinen Start auf. Spielt in dem Ordner schon jemand, überschriebe das Spiel es ohnehin.
    pub(crate) fn mini_me_eintragen(&self, spielordner: &Path, spieler: &str) {
        let wo = schluessel(spielordner);
        let belegt = |l: &salami_core::lauf::Lauf| schluessel(&l.spielordner) == wo;
        if self.kern.laufende().iter().any(belegt) {
            return;
        }
        if let Err(e) = vor_dem_spiel(&self.daten.ordner.wurzel, spielordner, spieler) {
            log::warn!("Mini Me nicht eingetragen: {:?}", e.kind());
        }
    }

    pub(crate) fn mini_me_abholen(&self, spielordner: &Path, spieler: &str) {
        if let Err(e) = nach_dem_spiel(&self.daten.ordner.wurzel, spielordner, spieler) {
            log::warn!("Mini Me nicht gelesen: {:?}", e.kind());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testfeld::Feld;

    fn json(pfad: &Path) -> Value {
        serde_json::from_slice(&fs::read(pfad).unwrap()).unwrap()
    }

    #[tokio::test]
    async fn wahl_kommt_ins_spiel_und_zurueck() {
        let f = Feld::neu().await;
        let (_, ordner) = f.profil("Meins");
        let wurzel = f.app.daten.ordner.wurzel.clone();
        // Ohne Wahl fasst der Launcher nichts an.
        f.app.mini_me_eintragen(&ordner, "Anna");
        assert!(!config(&ordner).exists());

        fs::create_dir_all(config(&ordner).parent().unwrap()).unwrap();
        let alt = json!({ "gui": { "x": 1 }, "modules": { "zoom": { "enabled": false },
            "minime": { "enabled": false, "settings": { "place": "NONE", "name": "", "others": false } } } });
        fs::write(config(&ordner), alt.to_string()).unwrap();
        let profile = wurzel.join("salami_profiles");
        fs::create_dir_all(&profile).unwrap();
        fs::write(profile.join("shared.json"), r#"{"active":"0123abcd"}"#).unwrap();
        let ueberall = profile.join("0123abcd.json");
        fs::write(
            &ueberall,
            r#"{"name":"P","savedAt":5,"modules":{"zoom":{"enabled":true}}}"#,
        )
        .unwrap();

        f.app.mini_me_setzen(Some(Platz::Head)).await.unwrap();
        f.app.mini_me_eintragen(&ordner, "Anna");
        let c = json(&config(&ordner));
        let mut soll = alt.clone();
        soll["modules"]["minime"] = json!({ "enabled": true, "settings": { "place": "HEAD", "name": "Anna", "others": false } });
        assert_eq!(c, soll);
        let u = json(&ueberall);
        assert_eq!(u["modules"]["minime"]["settings"]["place"], "HEAD");
        assert_eq!(u["modules"]["zoom"]["enabled"], true);
        assert!(u["savedAt"].as_i64().unwrap() > 5);

        // Im Spiel geändert: gilt danach auch hier und im nächsten Profil.
        let mut c = c;
        c["modules"]["minime"]["settings"]["place"] = "FOLLOW".into();
        fs::write(config(&ordner), c.to_string()).unwrap();
        f.app.mini_me_eintragen(&ordner, "Anna");
        assert_eq!(json(&config(&ordner)), c, "nur einmal je Wahl");
        f.app.mini_me_abholen(&ordner, "Anna");
        assert_eq!(f.app.mini_me().await.unwrap(), Some(Platz::Follow));
        let (_, zweiter) = f.profil("Zweites");
        f.app.mini_me_eintragen(&zweiter, "Anna");
        let z = json(&config(&zweiter));
        assert_eq!(z["modules"]["minime"]["settings"]["place"], "FOLLOW");
        // Ein anderes Konto trägt sich selbst.
        f.app.mini_me_eintragen(&zweiter, "Ben");
        let z = json(&config(&zweiter));
        assert_eq!(z["modules"]["minime"]["settings"]["name"], "Ben");

        // Während des Spiels hier gewählt: Das Spiel nimmt es beim Ende nicht zurück.
        f.app.mini_me_setzen(None).await.unwrap();
        f.app.mini_me_abholen(&zweiter, "Ben");
        assert_eq!(f.app.mini_me().await.unwrap(), None);
    }

    #[tokio::test]
    async fn kaputte_einstellungen_bleiben() {
        let f = Feld::neu().await;
        let (_, ordner) = f.profil("Meins");
        fs::create_dir_all(config(&ordner).parent().unwrap()).unwrap();
        for text in ["{kaputt", r#"{"modules":[]}"#, "[]"] {
            fs::write(config(&ordner), text).unwrap();
            f.app.mini_me_setzen(Some(Platz::Hand)).await.unwrap();
            f.app.mini_me_eintragen(&ordner, "Anna");
            assert_eq!(fs::read_to_string(config(&ordner)).unwrap(), text);
        }
    }
}
