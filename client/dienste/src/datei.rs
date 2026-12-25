//! Kleine JSON-Dateien im Datenordner lesen und schreiben, ohne je etwas Lesbares zu verlieren.

use crate::fehler::Ergebnis;
use salami_core::Fehler as Kern;
use serde::de::DeserializeOwned;
use serde::Serialize;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

/// Größer wird keine dieser Dateien; mehr liest niemand in den Speicher.
const HOECHSTENS: u64 = 32 << 20;

/// `None`, wenn es die Datei nicht gibt.
pub(crate) fn bytes(pfad: &Path) -> Ergebnis<Option<Vec<u8>>> {
    match fs::metadata(pfad) {
        Ok(m) if m.len() > HOECHSTENS => return Err(Kern::datei(pfad, "zu groß").into()),
        _ => {}
    }
    match fs::read(pfad) {
        Ok(b) => Ok(Some(b)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(Kern::datei(pfad, e).into()),
    }
}

pub(crate) fn schreiben(pfad: &Path, daten: &[u8]) -> Ergebnis<()> {
    Ok(salami_core::datei::schreiben(pfad, daten)?)
}

/// Schreibt nur, solange noch `erwartet` dasteht. Das Spiel schreibt in dieselben Dateien.
pub(crate) fn schreiben_wenn(
    pfad: &Path,
    daten: &[u8],
    erwartet: Option<Vec<u8>>,
) -> Ergebnis<bool> {
    Ok(salami_core::datei::ersetzen_wenn(
        pfad,
        daten,
        erwartet.as_deref(),
    )?)
}

pub(crate) fn json_schreiben_wenn(
    pfad: &Path,
    wert: &impl Serialize,
    erwartet: Option<Vec<u8>>,
) -> Ergebnis<bool> {
    let text = serde_json::to_vec_pretty(wert).map_err(|e| Kern::datei(pfad, e))?;
    schreiben_wenn(pfad, &text, erwartet)
}

pub(crate) fn json_schreiben(pfad: &Path, wert: &impl Serialize) -> Ergebnis<()> {
    let text = serde_json::to_vec_pretty(wert).map_err(|e| Kern::datei(pfad, e))?;
    schreiben(pfad, &text)
}

/// Kaputtes JSON wird beiseitegelegt und zählt als nicht vorhanden. Ein Lesefehler bleibt einer:
/// Dann darf niemand die Datei neu schreiben.
pub(crate) fn json_lesen<T: DeserializeOwned>(pfad: &Path) -> Ergebnis<Option<T>> {
    let Some(b) = bytes(pfad)? else {
        return Ok(None);
    };
    match serde_json::from_slice(&b) {
        Ok(w) => Ok(Some(w)),
        Err(_) => {
            beiseite(pfad)?;
            Ok(None)
        }
    }
}

/// Benennt eine kaputte Datei um, damit niemand sie überschreibt.
pub(crate) fn beiseite(pfad: &Path) -> Ergebnis<PathBuf> {
    let name = pfad.file_name().unwrap_or_default().to_string_lossy();
    let jetzt = crate::jetzt();
    let ziel = (0..)
        .map(|n| pfad.with_file_name(format!("{name}.kaputt-{}", jetzt + n)))
        .find(|p| !p.exists())
        .expect("endlose Folge");
    fs::rename(pfad, &ziel).map_err(|e| Kern::datei(pfad, e))?;
    log::warn!("{name} ist beschädigt und liegt jetzt als Kopie daneben.");
    Ok(ziel)
}
