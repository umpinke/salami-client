//! Der Abschnitt `clips` der Einstellungsdatei. Unbekanntes und Kaputtes darin bleibt stehen, gelesen wird es mit den
//! üblichen Werten.

use crate::tasten::Kuerzel;
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::path::PathBuf;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Qualitaet {
    Low,
    Standard,
    High,
    Custom,
}

/// Wie kodiert wird
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, serde::Deserialize)]
pub struct Bildwerte {
    pub breite: u32,
    pub hoehe: u32,
    pub bilder: u32,
    pub kbits: u32,
}

impl Bildwerte {
    /// Für Rechner, auf denen der Prozessor kodieren muss: höchstens 720p mit 30 Bildern, das Verhältnis bleibt.
    pub fn sparsam(self) -> Self {
        let (b, h) = (u64::from(self.breite.max(1)), u64::from(self.hoehe.max(1)));
        // Als Bruch, damit nichts größer wird als verlangt.
        let (z, n) = [(1, 1), (1280, b), (720, h)]
            .into_iter()
            .min_by(|x, y| (x.0 * y.1).cmp(&(y.0 * x.1)))
            .unwrap_or((1, 1));
        let gerade = |wert: u64| ((wert * z / n) as u32 / 2 * 2).max(2);
        Self {
            breite: gerade(b),
            hoehe: gerade(h),
            bilder: self.bilder.min(30),
            kbits: self.kbits.min(5_000),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Einstellungen {
    pub enabled: bool,
    pub quality: Qualitaet,
    pub eigene: Bildwerte,
    /// `auto`, `software` oder ein Hersteller
    pub encoder: String,
    pub capture_audio: bool,
    /// 1 = unverändert
    pub game_volume: f32,
    pub capture_microphone: bool,
    pub microphone_device_id: Option<String>,
    pub microphone_volume: f32,
    pub output_dir: Option<PathBuf>,
    pub max_storage_gb: u32,
    pub pre_roll_seconds: u32,
    pub post_roll_seconds: u32,
    pub hotkey_save: Option<Kuerzel>,
    pub hotkey_toggle: Option<Kuerzel>,
}

const ENCODER: [&str; 6] = [
    "auto",
    "nvenc",
    "amf",
    "quick_sync",
    "video_toolbox",
    "software",
];

impl Qualitaet {
    fn werte(self) -> Option<Bildwerte> {
        let (breite, hoehe, bilder, kbits) = match self {
            Self::Low => (640, 360, 24, 1_500),
            Self::Standard => (1280, 720, 60, 8_000),
            Self::High => (1920, 1080, 60, 14_000),
            Self::Custom => return None,
        };
        Some(Bildwerte {
            breite,
            hoehe,
            bilder,
            kbits,
        })
    }
}

fn zahl(v: Option<&Value>, von: u32, bis: u32, sonst: u32) -> u32 {
    match v.and_then(Value::as_f64) {
        Some(z) => (z as u32).clamp(von, bis),
        None => sonst,
    }
}

fn an(v: Option<&Value>, sonst: bool) -> bool {
    v.and_then(Value::as_bool).unwrap_or(sonst)
}

fn text(v: Option<&Value>) -> Option<&str> {
    v?.as_str().filter(|s| !s.trim().is_empty())
}

fn laut(v: Option<&Value>) -> f32 {
    match v.and_then(Value::as_f64) {
        // So steht nur ein Prozentwert da.
        Some(z) if z > 2.0 => (z / 100.0).min(2.0) as f32,
        Some(z) => z.max(0.0) as f32,
        None => 1.0,
    }
}

/// Fehlt die Angabe, gilt die übliche Taste; leer oder `null` heißt: keine.
fn taste(m: &Map<String, Value>, feld: &str, sonst: &str) -> Option<Kuerzel> {
    match m.get(feld) {
        Some(Value::Null) => None,
        Some(Value::String(s)) if s.is_empty() => None,
        Some(Value::String(s)) => Kuerzel::lesen(s).or_else(|| Kuerzel::lesen(sonst)),
        _ => Kuerzel::lesen(sonst),
    }
}

impl Einstellungen {
    pub fn lesen(v: Option<&Value>) -> Self {
        let leer = Map::new();
        let m = v.and_then(Value::as_object).unwrap_or(&leer);
        let w = |feld: &str| m.get(feld);
        let gerade = |z: u32| z / 2 * 2;
        Self {
            enabled: an(w("enabled"), false),
            quality: match text(w("quality")) {
                Some("low") => Qualitaet::Low,
                Some("high") => Qualitaet::High,
                Some("custom") => Qualitaet::Custom,
                _ => Qualitaet::Standard,
            },
            eigene: Bildwerte {
                breite: gerade(zahl(w("width"), 320, 3840, 1280)),
                hoehe: gerade(zahl(w("height"), 180, 2160, 720)),
                bilder: zahl(w("fps"), 10, 120, 60),
                kbits: zahl(w("bitrate_kbps"), 500, 50_000, 8_000),
            },
            encoder: text(w("encoder"))
                .filter(|e| ENCODER.contains(e))
                .unwrap_or("auto")
                .into(),
            capture_audio: an(w("capture_audio"), true),
            game_volume: laut(w("game_volume")),
            capture_microphone: an(w("capture_microphone"), false),
            microphone_device_id: text(w("microphone_device_id")).map(Into::into),
            microphone_volume: laut(w("microphone_volume")),
            output_dir: text(w("output_dir")).map(Into::into),
            max_storage_gb: zahl(w("max_storage_gb"), 0, 10_000, 20),
            pre_roll_seconds: zahl(w("pre_roll_seconds"), 5, 300, 30),
            post_roll_seconds: zahl(w("post_roll_seconds"), 0, 30, 0),
            hotkey_save: taste(m, "hotkey_save", "F8"),
            hotkey_toggle: taste(m, "hotkey_toggle", "Shift+F8"),
        }
    }

    pub fn bildwerte(&self) -> Bildwerte {
        self.quality.werte().unwrap_or(self.eigene)
    }

    /// `0` heißt ohne Grenze.
    pub fn hoechstens(&self) -> Option<u64> {
        (self.max_storage_gb > 0).then(|| u64::from(self.max_storage_gb) * 1_000_000_000)
    }

    /// Für die Oberfläche, mit denselben Feldnamen wie in der Datei
    pub fn zeigen(&self) -> Value {
        let b = self.bildwerte();
        let taste = |k: Option<Kuerzel>| k.map(|k| k.to_string());
        json!({
            "enabled": self.enabled,
            "quality": self.quality,
            "width": b.breite,
            "height": b.hoehe,
            "fps": b.bilder,
            "bitrate_kbps": b.kbits,
            "encoder": self.encoder,
            "capture_audio": self.capture_audio,
            "game_volume": prozentrund(self.game_volume),
            "capture_microphone": self.capture_microphone,
            "microphone_device_id": self.microphone_device_id,
            "microphone_volume": prozentrund(self.microphone_volume),
            "output_dir": self.output_dir,
            "max_storage_gb": self.max_storage_gb,
            "pre_roll_seconds": self.pre_roll_seconds,
            "post_roll_seconds": self.post_roll_seconds,
            "hotkey_save": taste(self.hotkey_save),
            "hotkey_toggle": taste(self.hotkey_toggle),
        })
    }
}

fn prozentrund(x: f32) -> f64 {
    f64::from((x * 100.0).round()) / 100.0
}

/// Der Ordner fehlt hier mit Absicht: Er kommt nur aus dem Dialog des Systems.
const AENDERBAR: [&str; 17] = [
    "enabled",
    "quality",
    "width",
    "height",
    "fps",
    "bitrate_kbps",
    "encoder",
    "capture_audio",
    "game_volume",
    "capture_microphone",
    "microphone_device_id",
    "microphone_volume",
    "max_storage_gb",
    "pre_roll_seconds",
    "post_roll_seconds",
    "hotkey_save",
    "hotkey_toggle",
];

/// Übernimmt eine Änderung aus der Oberfläche. `Err` nennt das Feld, das nicht geht; dann ändert sich nichts.
pub fn aendern(alt: Option<&Value>, neu: &Map<String, Value>) -> Result<Value, String> {
    let mut m = alt.and_then(Value::as_object).cloned().unwrap_or_default();
    for (feld, wert) in neu {
        let gut = AENDERBAR.contains(&feld.as_str())
            && match feld.as_str() {
                "enabled" | "capture_audio" | "capture_microphone" => wert.is_boolean(),
                "quality" => matches!(wert.as_str(), Some("low" | "standard" | "high" | "custom")),
                "encoder" => wert.as_str().is_some_and(|e| ENCODER.contains(&e)),
                "hotkey_save" | "hotkey_toggle" => {
                    wert.is_null() || wert.as_str().is_some_and(|t| Kuerzel::lesen(t).is_some())
                }
                "microphone_device_id" => {
                    wert.is_null() || wert.as_str().is_some_and(|t| t.len() < 1000)
                }
                "game_volume" | "microphone_volume" => {
                    wert.as_f64().is_some_and(|z| (0.0..=2.0).contains(&z))
                }
                _ => wert.as_u64().is_some_and(|z| z <= 100_000),
            };
        if !gut {
            return Err(feld.clone());
        }
        // Beim Wechsel auf „eigene“ beginnt man mit dem, was gerade gilt.
        if feld == "quality" && wert == "custom" {
            let b = Einstellungen::lesen(alt).bildwerte();
            for (f, z) in [
                ("width", b.breite),
                ("height", b.hoehe),
                ("fps", b.bilder),
                ("bitrate_kbps", b.kbits),
            ] {
                if !neu.contains_key(f) {
                    m.insert(f.into(), z.into());
                }
            }
        }
        m.insert(feld.clone(), wert.clone());
    }
    let v = Value::Object(m);
    let e = Einstellungen::lesen(Some(&v));
    if e.hotkey_save.is_some() && e.hotkey_save == e.hotkey_toggle {
        return Err("hotkey".into());
    }
    Ok(v)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn m(v: Value) -> Map<String, Value> {
        v.as_object().cloned().unwrap()
    }

    #[test]
    fn sparsam_verkleinert_nur() {
        let w = |breite, hoehe, bilder, kbits| Bildwerte {
            breite,
            hoehe,
            bilder,
            kbits,
        };
        assert_eq!(w(1920, 1080, 60, 14_000).sparsam(), w(1280, 720, 30, 5_000));
        assert_eq!(w(3440, 1440, 60, 14_000).sparsam(), w(1280, 534, 30, 5_000));
        assert_eq!(w(1080, 1920, 60, 8_000).sparsam(), w(404, 720, 30, 5_000));
        assert_eq!(w(640, 360, 24, 1_500).sparsam(), w(640, 360, 24, 1_500));
    }

    #[test]
    fn ohne_angaben_aus_und_ohne_mikrofon() {
        let e = Einstellungen::lesen(None);
        assert!(!e.enabled && !e.capture_microphone && e.capture_audio);
        assert_eq!(e.pre_roll_seconds, 30);
        assert_eq!(e.hotkey_save.unwrap().to_string(), "F8");
        assert_eq!(e.hotkey_toggle.unwrap().to_string(), "Shift+F8");
        assert_eq!((e.bildwerte().breite, e.bildwerte().bilder), (1280, 60));
        assert_eq!(e.hoechstens(), Some(20_000_000_000));
    }

    #[test]
    fn kaputtes_schadet_nicht() {
        let v = json!({
            "enabled": "ja", "quality": 7, "width": 1281, "fps": -4, "height": 1e300,
            "quality2": 1, "pre_roll_seconds": 999999, "encoder": "x264", "game_volume": 80,
            "hotkey_save": "Quatsch", "hotkey_toggle": null, "max_storage_gb": 0,
        });
        let e = Einstellungen::lesen(Some(&v));
        assert!(!e.enabled);
        assert_eq!(e.eigene.breite, 1280);
        assert_eq!((e.eigene.bilder, e.eigene.hoehe), (10, 2160));
        assert_eq!((e.pre_roll_seconds, e.encoder.as_str()), (300, "auto"));
        assert!((e.game_volume - 0.8).abs() < 0.001);
        assert_eq!(e.hotkey_save.unwrap().to_string(), "F8");
        assert_eq!((e.hotkey_toggle, e.hoechstens()), (None, None));
        assert_eq!(
            Einstellungen::lesen(Some(&json!([1]))),
            Einstellungen::lesen(None)
        );
    }

    #[test]
    fn aendern_behaelt_fremdes() {
        let alt = json!({"other_game": {"executable": "x"}, "quality": "high", "fps": "kaputt"});
        let neu = aendern(Some(&alt), &m(json!({"quality": "custom", "fps": 30}))).unwrap();
        assert_eq!(neu["other_game"], alt["other_game"]);
        let e = Einstellungen::lesen(Some(&neu));
        assert_eq!((e.bildwerte().breite, e.bildwerte().bilder), (1920, 30));
        assert_eq!(e.zeigen()["bitrate_kbps"], 14_000);
        for (falsch, feld) in [
            (json!({"output_dir": "/etc"}), "output_dir"),
            (json!({"enabled": 1}), "enabled"),
            (json!({"hotkey_save": "W"}), "hotkey_save"),
            (json!({"hotkey_save": "Shift+F8"}), "hotkey"),
            (json!({"game_volume": 9}), "game_volume"),
            (json!({"unbekannt": 9}), "unbekannt"),
        ] {
            assert_eq!(aendern(Some(&alt), &m(falsch)), Err(feld.into()));
        }
        let ohne = aendern(None, &m(json!({"hotkey_save": null}))).unwrap();
        assert_eq!(Einstellungen::lesen(Some(&ohne)).hotkey_save, None);
    }
}
