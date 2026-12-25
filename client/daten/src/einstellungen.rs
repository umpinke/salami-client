//! Launcher-Einstellungen in `launcher_config.json`, in der Form des alten Launchers.

use crate::modell::{Speicher, Weitere};
use crate::ordner::{anlegen, umbenennen};
use crate::sicherheit::{self, java_risiken, risiko, Risiko, RisikoArt};
use crate::{zeitstempel, Bestaetigung, Ergebnis, Fehler};
use salami_core::argumente::zerlegen;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Einstellungen {
    pub version: u32,
    /// Testserver statt der echten
    pub is_experimental: bool,
    pub auto_check_updates: bool,
    pub check_beta_channel: bool,
    pub concurrent_downloads: u32,
    pub concurrent_io_limit: u32,
    pub enable_discord_presence: bool,
    pub profile_grouping_criterion: String,
    pub open_logs_after_starting: bool,
    pub hide_on_process_start: bool,
    pub last_played_profile: Option<String>,
    pub hooks: Befehle,
    pub global_memory_settings: Speicher,
    pub global_custom_jvm_args: Option<String>,
    pub custom_game_directory: Option<PathBuf>,
    pub use_browser_based_login: bool,
    pub log_level: String,
    /// Aussehen des Spiels; fehlt die Angabe, entscheidet die Mod.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub salami_theme: Option<bool>,
    pub salami_look: Option<String>,
    pub salami_app_sync: bool,
    pub salami_app_clips: bool,
    pub prefer_high_performance_gpu: bool,
    /// Auch alles, was nur der alte Launcher oder die Clips kennen.
    #[serde(flatten)]
    pub weitere: Weitere,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Befehle {
    pub pre_launch: Option<String>,
    pub wrapper: Option<String>,
    pub post_exit: Option<String>,
    #[serde(flatten)]
    pub weitere: Weitere,
}

impl Default for Einstellungen {
    fn default() -> Self {
        Self {
            version: 1,
            is_experimental: false,
            auto_check_updates: true,
            check_beta_channel: false,
            concurrent_downloads: 5,
            concurrent_io_limit: 10,
            enable_discord_presence: true,
            profile_grouping_criterion: "group".into(),
            open_logs_after_starting: true,
            hide_on_process_start: false,
            last_played_profile: None,
            hooks: Default::default(),
            global_memory_settings: Speicher {
                min: 1024,
                max: 4096,
            },
            global_custom_jvm_args: None,
            custom_game_directory: None,
            use_browser_based_login: false,
            log_level: "debug".into(),
            salami_theme: None,
            salami_look: None,
            salami_app_sync: true,
            salami_app_clips: true,
            prefer_high_performance_gpu: true,
            weitere: Default::default(),
        }
    }
}

impl Einstellungen {
    fn begrenzen(&mut self, ram: Option<u32>) {
        self.concurrent_downloads = self.concurrent_downloads.clamp(1, 10);
        self.concurrent_io_limit = self.concurrent_io_limit.clamp(1, 64);
        self.global_memory_settings = self.global_memory_settings.begrenzt(ram);
        if !["error", "warn", "info", "debug", "trace"].contains(&self.log_level.as_str()) {
            self.log_level = Self::default().log_level;
        }
    }

    /// Alles, was eine Bestätigung braucht.
    pub fn risiken(&self) -> Vec<Risiko> {
        let h = &self.hooks;
        let mut raus: Vec<_> = [&h.pre_launch, &h.wrapper, &h.post_exit]
            .into_iter()
            .flatten()
            .filter(|b| !b.trim().is_empty())
            .map(|b| risiko(RisikoArt::Befehl, b))
            .collect();
        let args = self.global_custom_jvm_args.as_deref().unwrap_or("");
        raus.extend(java_risiken(&zerlegen(args)));
        if let Some(o) = &self.custom_game_directory {
            raus.push(risiko(RisikoArt::Ordner, o.to_string_lossy()));
        }
        raus
    }
}

/// Zugang zur Einstellungsdatei.
#[derive(Clone, Debug)]
pub struct Einstellungsdatei {
    wurzel: PathBuf,
    /// MiB; begrenzt die Speicherwerte.
    ram: Option<u32>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Geladen {
    pub werte: Einstellungen,
    /// Beiseitegelegte kaputte Datei.
    pub kaputt: Option<PathBuf>,
}

impl Einstellungsdatei {
    pub fn neu(wurzel: impl Into<PathBuf>, ram: Option<u32>) -> Self {
        Self {
            wurzel: wurzel.into(),
            ram,
        }
    }

    fn pfad(&self) -> PathBuf {
        self.wurzel.join("launcher_config.json")
    }

    /// Fehlt die Datei, gelten die Vorgaben. Eine kaputte wird beiseitegelegt; einzelne unpassende Werte
    /// ersetzt die Vorgabe, in der Datei bleiben sie stehen.
    pub fn laden(&self) -> Ergebnis<Geladen> {
        let _sperre = self.sperren()?;
        self.lesen().map(|(g, _)| g)
    }

    fn sperren(&self) -> Ergebnis<File> {
        let ort = self.wurzel.join("meta");
        anlegen(&ort)?;
        let pfad = ort.join("einstellungen.lock");
        let datei = File::create(&pfad).map_err(|e| Fehler::datei(&pfad, e))?;
        datei.lock().map_err(|e| Fehler::datei(&pfad, e))?;
        Ok(datei)
    }

    fn lesen(&self) -> Ergebnis<(Geladen, Option<Map<String, Value>>)> {
        let pfad = self.pfad();
        let vorgabe = |kaputt| {
            let mut werte = Einstellungen::default();
            werte.begrenzen(self.ram);
            Ok((Geladen { werte, kaputt }, None))
        };
        let bytes = match fs::read(&pfad) {
            Ok(b) => b,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return vorgabe(None),
            Err(e) => return Err(Fehler::datei(&pfad, e)),
        };
        let bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&bytes);
        let Ok(datei) = serde_json::from_slice::<Map<String, Value>>(bytes) else {
            let weg = pfad.with_file_name(format!("launcher_config.json.kaputt-{}", zeitstempel()));
            umbenennen(&pfad, &weg)?;
            return vorgabe(Some(weg));
        };
        let passt =
            |v: &Map<String, Value>| Einstellungen::deserialize(Value::Object(v.clone())).is_ok();
        let sauber = passendes(&datei, &passt);
        let mut werte: Einstellungen = serde_json::from_value(Value::Object(sauber))
            .map_err(|e| Fehler::eingabe(e.to_string()))?;
        werte.begrenzen(self.ram);
        let geladen = Geladen {
            werte,
            kaputt: None,
        };
        Ok((geladen, Some(datei)))
    }

    /// Ändert und speichert in einem Schritt. Neue heikle Werte verlangen eine Bestätigung.
    pub fn aendern(
        &self,
        bestaetigung: Option<&Bestaetigung>,
        aenderung: impl FnOnce(&mut Einstellungen),
    ) -> Ergebnis<Einstellungen> {
        let _sperre = self.sperren()?;
        let (alt, roh) = self.lesen()?;
        let alt = alt.werte;
        let mut neu = alt.clone();
        aenderung(&mut neu);
        neu.begrenzen(self.ram);
        if let Some(o) = neu
            .custom_game_directory
            .as_ref()
            .filter(|o| alt.custom_game_directory.as_ref() != Some(o))
        {
            let text = o.to_string_lossy();
            let netz = text.starts_with("\\\\") || text.starts_with("//");
            if !o.is_absolute() || !o.is_dir() || netz {
                return Err(Fehler::eingabe((
                    format!("Den Ordner „{}“ gibt es hier nicht.", o.display()),
                    format!("The folder “{}” does not exist here.", o.display()),
                )));
            }
            beschreibbar(o)?;
        }
        sicherheit::pruefen(&alt.risiken(), neu.risiken(), bestaetigung)?;
        let werte = als_objekt(&neu);
        let datei = match roh {
            None => werte,
            Some(datei) => zusammenlegen(datei, &als_objekt(&alt), &werte),
        };
        let text = serde_json::to_vec_pretty(&datei).map_err(|e| Fehler::eingabe(e.to_string()))?;
        salami_core::datei::schreiben(&self.pfad(), &text)?;
        Ok(neu)
    }
}

/// Lieber jetzt fragen als erst beim nächsten Profil merken, dass der Ordner gesperrt oder voll ist.
fn beschreibbar(ordner: &Path) -> Ergebnis<()> {
    tempfile::tempfile_in(ordner)
        .and_then(|mut f| f.write_all(&[0; 1 << 20]))
        .map_err(|e| Fehler::datei(ordner, e))
}

fn als_objekt(e: &Einstellungen) -> Map<String, Value> {
    match serde_json::to_value(e) {
        Ok(Value::Object(o)) => o,
        _ => Map::new(),
    }
}

/// Ändert in der Datei nur, was sich wirklich geändert hat. So bleiben Werte stehen, die diese Fassung
/// anders sieht als der alte Launcher.
fn zusammenlegen(
    mut datei: Map<String, Value>,
    alt: &Map<String, Value>,
    neu: &Map<String, Value>,
) -> Map<String, Value> {
    let namen: Vec<_> = alt.keys().chain(neu.keys()).cloned().collect();
    for k in namen {
        if alt.get(&k) == neu.get(&k) {
            continue;
        }
        match neu.get(&k) {
            Some(v) => datei.insert(k, v.clone()),
            None => datei.remove(&k),
        };
    }
    datei
}

/// Lässt Felder weg, die einzeln nicht passen. In Objekten wird weitergesucht.
pub(crate) fn passendes(
    felder: &Map<String, Value>,
    passt: &dyn Fn(&Map<String, Value>) -> bool,
) -> Map<String, Value> {
    if passt(felder) {
        return felder.clone();
    }
    let einzeln = |k: &str, v: Value| Map::from_iter([(k.to_owned(), v)]);
    let mut raus = Map::new();
    for (k, v) in felder {
        if passt(&einzeln(k, v.clone())) {
            raus.insert(k.clone(), v.clone());
        } else if let Value::Object(innen) = v {
            let innen = passendes(innen, &|i| passt(&einzeln(k, json!(i))));
            if passt(&einzeln(k, json!(innen))) {
                raus.insert(k.clone(), json!(innen));
            }
        }
    }
    raus
}
