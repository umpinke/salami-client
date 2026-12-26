//! Die kleine Datei neben jedem Clip, `clip-meta/<name>.salami.json`. Unbekannte Felder bleiben erhalten.

use crate::fehler::{Ergebnis, Fehler};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::fs;
use std::path::{Path, PathBuf};

pub const PEGELSCHRITT_MS: u32 = 100;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Angaben {
    #[serde(deserialize_with = "nachsichtig")]
    pub duration_seconds: f64,
    #[serde(deserialize_with = "nachsichtig")]
    pub width: u32,
    #[serde(deserialize_with = "nachsichtig")]
    pub height: u32,
    #[serde(deserialize_with = "nachsichtig")]
    pub fps: f64,
    #[serde(deserialize_with = "nachsichtig")]
    pub peak_step_ms: u32,
    #[serde(deserialize_with = "nachsichtig")]
    pub audio_tracks: Vec<Tonangabe>,
    #[serde(deserialize_with = "nachsichtig")]
    pub game: Option<String>,
    #[serde(deserialize_with = "nachsichtig")]
    pub favourite: bool,
    /// Bilderstreifen in `<name>.streifen.jpg`
    #[serde(
        deserialize_with = "nachsichtig",
        skip_serializing_if = "Option::is_none"
    )]
    pub strip: Option<Streifen>,
    /// Zu welchem Video die Angaben gehören. Fehlt bei älteren.
    #[serde(
        deserialize_with = "nachsichtig",
        skip_serializing_if = "Option::is_none"
    )]
    pub file: Option<Video>,
    /// UUID des Minecraft-Kontos, das gespielt hat
    #[serde(
        deserialize_with = "nachsichtig",
        skip_serializing_if = "Option::is_none"
    )]
    pub player: Option<String>,
    #[serde(flatten)]
    pub weitere: Map<String, Value>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Tonangabe {
    #[serde(deserialize_with = "nachsichtig")]
    pub label: String,
    #[serde(deserialize_with = "nachsichtig")]
    pub stream: u32,
    #[serde(deserialize_with = "nachsichtig")]
    pub adjustable: bool,
    #[serde(deserialize_with = "nachsichtig")]
    pub peaks: Vec<f32>,
    #[serde(flatten)]
    pub weitere: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Video {
    pub name: String,
    /// Im Datenordner des Launchers von dort aus, sonst ganz: So überlebt er dessen Umzug und den Stick.
    pub folder: String,
    pub size: u64,
}

impl Video {
    /// `angaben`: der Ordner mit den Angaben; er liegt direkt im Datenordner.
    pub fn neu(pfad: &Path, groesse: u64, angaben: &Path) -> Self {
        let ordner = pfad.parent().unwrap_or(Path::new(""));
        let innen = angaben.parent().and_then(|w| ordner.strip_prefix(w).ok());
        Self {
            name: text(pfad.file_name().unwrap_or_default().as_ref()),
            folder: text(innen.unwrap_or(ordner)),
            size: groesse,
        }
    }

    pub fn ist(&self, pfad: &Path, groesse: u64, angaben: &Path) -> bool {
        let dies = Self::neu(pfad, groesse, angaben);
        let echt = |p: &Path| p.canonicalize().ok();
        let gemerkt = || echt(&angaben.parent()?.join(&self.folder));
        (&self.name, self.size) == (&dies.name, groesse)
            && (self.folder == dies.folder
                || gemerkt().is_some_and(|o| pfad.parent().and_then(echt) == Some(o)))
    }
}

fn text(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

/// Bilder nebeneinander, gleichmäßig über den Clip verteilt
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Streifen {
    pub count: u32,
    pub width: u32,
    pub height: u32,
}

/// Ein Feld, das wir nicht verstehen, soll nicht die ganze Datei entwerten.
fn nachsichtig<'de, D, T>(d: D) -> Result<T, D::Error>
where
    D: serde::Deserializer<'de>,
    T: serde::de::DeserializeOwned + Default,
{
    let v = Value::deserialize(d)?;
    Ok(serde_json::from_value(v).unwrap_or_default())
}

pub fn schreiben(pfad: &Path, a: &Angaben) -> Ergebnis<()> {
    let b = serde_json::to_vec(a).expect("Angaben sind immer JSON");
    datei_schreiben(pfad, &b)
}

/// Über eine Zwischendatei, damit nie eine halbe dasteht.
pub fn datei_schreiben(pfad: &Path, inhalt: &[u8]) -> Ergebnis<()> {
    let ordner = pfad.parent().unwrap_or(Path::new("."));
    fs::create_dir_all(ordner).map_err(|e| Fehler::datei(ordner, e))?;
    let mut halb = pfad.as_os_str().to_owned();
    halb.push(TEIL);
    let halb = PathBuf::from(halb);
    let r = fs::write(&halb, inhalt).and_then(|()| fs::rename(&halb, pfad));
    r.map_err(|e| {
        let _ = fs::remove_file(&halb);
        Fehler::datei(pfad, e)
    })
}

/// Endung angefangener Dateien
pub const TEIL: &str = ".teil";

const GROESSTE: u64 = 4 << 20;

/// Kleine Dateien ganz lesen; alles andere gilt als nicht da.
pub fn klein_lesen(pfad: &Path) -> Option<Vec<u8>> {
    let m = fs::metadata(pfad).ok()?;
    (m.is_file() && m.len() <= GROESSTE).then(|| fs::read(pfad).ok())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn liest_nachsichtig_und_behaelt_fremdes() {
        let alt = r#"{"durationSeconds":30.02,"width":"breit","height":720,"fps":60,"peakStepMs":50,
            "audioTracks":[{"label":"Spiel","stream":0,"adjustable":true,"peaks":[0.1,0.5],"x":1}],
            "game":"Minecraft","favourite":true,"spaeter":{"a":1}}"#;
        let a: Angaben = serde_json::from_str(alt).unwrap();
        assert!((a.duration_seconds - 30.02).abs() < 1e-9 && a.favourite);
        assert_eq!((a.width, a.height), (0, 720));
        assert_eq!(a.audio_tracks[0].peaks, [0.1, 0.5]);
        let neu: Value = serde_json::to_value(&a).unwrap();
        assert_eq!(neu["spaeter"]["a"], 1);
        assert_eq!(neu["audioTracks"][0]["x"], 1);
        assert!(neu.get("strip").is_none());
        let leer: Angaben = serde_json::from_str("{}").unwrap();
        assert_eq!(leer, Angaben::default());
    }
}
