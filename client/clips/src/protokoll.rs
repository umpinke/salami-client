//! Was Launcher und Aufnahmeprozess einander sagen: je Zeile ein JSON-Wert. Hinein geht zuerst der [`Auftrag`],
//! danach [`Befehl`]e; heraus kommen [`Meldung`]en. Schließt der Launcher seine Seite, hört die Aufnahme auf.

use crate::einstellungen::Bildwerte;
use crate::fehler::{Grund, Hinweis};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::io::{self, BufRead, Read, Write};
use std::path::PathBuf;

/// Länger ist keine ehrliche Zeile.
const ZEILE: u64 = 64 * 1024;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Auftrag {
    /// Das vom Launcher gestartete Spiel. Nur Fenster dieses Prozesses werden aufgenommen.
    pub pid: u32,
    /// Startzeit des Prozesses (Sekunden seit 1970). Passt sie nicht, gehört die Nummer inzwischen jemand anderem.
    pub gestartet: u64,
    pub bild: Bildwerte,
    pub kodierer: String,
    pub spielton: bool,
    pub spiel_laut: f32,
    pub mikrofon: bool,
    pub mikrofon_geraet: Option<String>,
    pub mikrofon_laut: f32,
    pub vorher: u32,
    pub nachher: u32,
    pub taste_speichern: Option<String>,
    pub taste_umschalten: Option<String>,
    pub ordner: PathBuf,
    pub angaben: PathBuf,
    /// Steht in den Angaben zum Clip.
    pub spiel: String,
    #[serde(default)]
    pub spieler: Option<String>,
    /// Pausiert beginnen. Setzt der Aufseher; bis zum Weitermachen bleiben alle Geräte zu.
    #[serde(default)]
    pub pause: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Befehl {
    Speichern,
    Pause,
    Weiter,
    Ende,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Rechteck {
    pub x: i32,
    pub y: i32,
    pub breite: u32,
    pub hoehe: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Meldung {
    /// Kommt jede Sekunde. `sekunden`: so viel ließe sich gerade speichern.
    Lebt {
        sekunden: u32,
    },
    /// Das Spiel hat noch kein Fenster.
    Wartet,
    Laeuft {
        kodierer: String,
    },
    Pausiert,
    /// Der Spieler hat gedrückt.
    Speichert,
    Gespeichert {
        datei: PathBuf,
        fenster: Option<Rechteck>,
    },
    NichtGespeichert {
        grund: Grund,
        fenster: Option<Rechteck>,
    },
    Hinweis {
        hinweis: Hinweis,
    },
    /// Danach endet der Prozess, und neu starten hilft nicht.
    Fehler {
        grund: Grund,
    },
}

pub fn senden(ziel: &mut impl Write, wert: &impl Serialize) -> io::Result<()> {
    let mut zeile = serde_json::to_vec(wert)?;
    zeile.push(b'\n');
    ziel.write_all(&zeile)?;
    ziel.flush()
}

/// `None` am Ende. Unverständliche Zeilen sind ein Fehler, denn beide Seiten sind dasselbe Programm.
pub fn empfangen<T: DeserializeOwned>(quelle: &mut impl BufRead) -> io::Result<Option<T>> {
    let mut zeile = vec![];
    quelle.take(ZEILE).read_until(b'\n', &mut zeile)?;
    if zeile.is_empty() {
        return Ok(None);
    }
    if zeile.last() != Some(&b'\n') {
        return Err(io::ErrorKind::UnexpectedEof.into());
    }
    Ok(Some(serde_json::from_slice(&zeile)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hin_und_zurueck() {
        let alle = [
            Meldung::Wartet,
            Meldung::Laeuft {
                kodierer: "ä\n".into(),
            },
            Meldung::NichtGespeichert {
                grund: Grund::PlatteVoll,
                fenster: None,
            },
        ];
        let mut b = vec![];
        for m in &alle {
            senden(&mut b, m).unwrap();
        }
        assert_eq!(b.iter().filter(|b| **b == b'\n').count(), 3);
        let mut q = &b[..];
        for m in &alle {
            assert_eq!(empfangen(&mut q).unwrap().as_ref(), Some(m));
        }
        assert_eq!(empfangen::<Meldung>(&mut q).unwrap(), None);
    }

    #[test]
    fn abgerissenes_und_riesiges() {
        assert!(empfangen::<Befehl>(&mut &b"{\"art\":\"pause\"}"[..]).is_err());
        assert!(empfangen::<Befehl>(&mut &b"{\"art\":\"tanzen\"}\n"[..]).is_err());
        let lang = vec![b'a'; 200_000];
        assert!(empfangen::<Befehl>(&mut &lang[..]).is_err());
    }
}
