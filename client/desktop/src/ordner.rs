//! Wo die Daten des Spielers liegen.

use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

/// Fester Ort je System, siehe daten.md Abschnitt 2. Darf sich nie ändern.
fn normal() -> Option<PathBuf> {
    let o = dirs::data_dir()?;
    Some(if cfg!(windows) {
        o.join("salamiclient").join("SalamiClient")
    } else if cfg!(target_os = "macos") {
        o.join("dev.salamiclient.SalamiClient")
    } else {
        o.join("salamiclient")
    })
}

pub fn daten() -> Result<PathBuf, String> {
    let normal = normal().ok_or("Der Datenordner des Systems ist unbekannt.")?;
    if !cfg!(debug_assertions) {
        return Ok(normal);
    }
    let gewaehlt = std::env::var_os("SALAMI_ORDNER").map(PathBuf::from);
    entwicklung(gewaehlt, &normal)
}

/// Ein Testlauf darf nie an echte Spielerdaten.
fn entwicklung(gewaehlt: Option<PathBuf>, normal: &Path) -> Result<PathBuf, String> {
    let o = gewaehlt
        .filter(|o| o.is_absolute())
        .ok_or("Der Entwicklungsbau startet nur mit SALAMI_ORDNER=<vollständiger Pfad>.")?;
    std::fs::create_dir_all(&o).map_err(|e| format!("{}: {e}", o.display()))?;
    let echt = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_owned());
    let (a, b) = (echt(&o), echt(normal));
    if a.starts_with(&b) || b.starts_with(&a) {
        return Err("SALAMI_ORDNER zeigt auf die echten Spielerdaten.".into());
    }
    Ok(o)
}

/// Mitgelieferte Mods; beim Entwickeln wahlweise aus `SALAMI_BEILAGEN`.
pub fn beilagen(app: &AppHandle) -> tauri::Result<PathBuf> {
    let eigene = std::env::var_os("SALAMI_BEILAGEN").filter(|_| cfg!(debug_assertions));
    match eigene {
        Some(o) => Ok(o.into()),
        // Auf dem Stick liegen sie neben dem Programm, unter Linux sucht Tauri dort nicht.
        None => match crate::vomstick::beilagen() {
            Some(o) => Ok(o),
            None => Ok(app.path().resource_dir()?.join("beilagen")),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn testlauf_nie_an_echte_daten() {
        let t = tempfile::tempdir().unwrap();
        let echt = t.path().join("echt");
        std::fs::create_dir_all(&echt).unwrap();
        for boese in [
            None,
            Some("test".into()),
            Some(echt.clone()),
            Some(echt.join("darin")),
            Some(t.path().to_owned()),
        ] {
            assert!(entwicklung(boese.clone(), &echt).is_err(), "{boese:?}");
        }
        #[cfg(unix)]
        {
            let link = t.path().join("link");
            std::os::unix::fs::symlink(&echt, &link).unwrap();
            assert!(entwicklung(Some(link), &echt).is_err());
        }
        assert!(entwicklung(Some(t.path().join("test")), &echt).is_ok());
    }
}
