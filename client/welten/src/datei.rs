//! Begrenztes Lesen, Ordner kopieren ohne Verknüpfungen, Papierkorb.

use crate::{Ergebnis, Fehler, Lauf};
use salami_core::system::freier_platz;
use salami_core::Fehler as Kern;
use std::fs::{self, File};
use std::io::{ErrorKind, Read, Write};
use std::path::{Component, Path, PathBuf};

/// Bleibt beim Kopieren frei, damit Spiel und System weiterlaufen.
const RESERVE: u64 = 200_000_000;

/// Name aus der Oberfläche, der genau einen Eintrag im Ordner meint.
pub(crate) fn einzelname(name: &str) -> Ergebnis<&str> {
    let mut teile = Path::new(name).components();
    let gut = matches!(teile.next(), Some(Component::Normal(t)) if t == name)
        && teile.next().is_none()
        && !name.contains(['/', '\\', ':', '\0']);
    if gut {
        Ok(name)
    } else {
        Err(Fehler::eingabe((
            format!("„{name}“ ist kein gültiger Name."),
            format!("“{name}” is not a valid name."),
        )))
    }
}

/// Vom Spieler gewählter Pfad: vollständig und nicht im Netz.
pub(crate) fn gewaehlt(pfad: &Path) -> Ergebnis<&Path> {
    // Unter Windows fangen Netzwerk- und Gerätepfade so an.
    let netz = cfg!(windows)
        && pfad
            .to_string_lossy()
            .replace('/', "\\")
            .starts_with("\\\\");
    if pfad.is_absolute() && !netz {
        Ok(pfad)
    } else {
        Err(Fehler::eingabe((
            format!(
                "„{}“ ist kein vollständiger Pfad auf diesem Rechner.",
                pfad.display()
            ),
            format!("“{}” is not a full path on this computer.", pfad.display()),
        )))
    }
}

pub(crate) fn dateiname(pfad: &Path) -> String {
    pfad.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

/// Ganze Datei; `None`, wenn sie größer ist als erlaubt.
pub(crate) fn lesen(pfad: &Path, hoechstens: u64) -> std::io::Result<Option<Vec<u8>>> {
    // Eine Leitung oder ein Gerät an dieser Stelle würde beim Öffnen hängen bleiben.
    if !fs::metadata(pfad)?.is_file() {
        return Err(ErrorKind::InvalidInput.into());
    }
    let mut daten = vec![];
    File::open(pfad)?
        .take(hoechstens + 1)
        .read_to_end(&mut daten)?;
    Ok((daten.len() as u64 <= hoechstens).then_some(daten))
}

/// Gibt es hier etwas, auch eine Verknüpfung ins Leere?
pub(crate) fn vorhanden(pfad: &Path) -> bool {
    fs::symlink_metadata(pfad).is_ok()
}

/// `name`, sonst `name (1)`, `name (2)` …
pub(crate) fn freier_name(ordner: &Path, name: &str) -> PathBuf {
    (0u32..)
        .map(|n| match n {
            0 => ordner.join(name),
            n => ordner.join(format!("{name} ({n})")),
        })
        .find(|p| !vorhanden(p))
        .expect("irgendein Name ist frei")
}

pub(crate) fn zeitstempel() -> String {
    chrono::Utc::now().format("%Y%m%d-%H%M%S-%3f").to_string()
}

/// Legt eine kaputte Datei beiseite.
pub(crate) fn sichern(pfad: &Path) -> Ergebnis<PathBuf> {
    let name = format!("{}.kaputt-{}", dateiname(pfad), zeitstempel());
    let ziel = freier_name(pfad.parent().unwrap_or(Path::new(".")), &name);
    fs::rename(pfad, &ziel).map_err(|e| Fehler::datei(pfad, e))?;
    Ok(ziel)
}

/// Inhalt eines Ordners, relativ zu ihm. Verknüpfungen und Sonderdateien stehen nur in `ausgelassen`.
#[derive(Default)]
pub(crate) struct Baum {
    pub ordner: Vec<PathBuf>,
    pub dateien: Vec<PathBuf>,
    pub ausgelassen: Vec<PathBuf>,
    pub bytes: u64,
}

pub(crate) fn baum(wurzel: &Path, lauf: Lauf) -> Ergebnis<Baum> {
    let mut b = Baum::default();
    let mut offen = vec![PathBuf::new()];
    while let Some(o) = offen.pop() {
        abbruch(lauf)?;
        let voll = wurzel.join(&o);
        let fehler = |e| Fehler::datei(&voll, e);
        for e in fs::read_dir(&voll).map_err(fehler)? {
            let e = e.map_err(fehler)?;
            // Folgt keiner Verknüpfung.
            let m = e.metadata().map_err(fehler)?;
            let rel = o.join(e.file_name());
            if m.is_dir() {
                offen.push(rel.clone());
                b.ordner.push(rel);
            } else if !m.is_file() {
                b.ausgelassen.push(rel);
            } else if rel.as_os_str() != "session.lock" {
                b.bytes += m.len();
                b.dateien.push(rel);
            }
        }
    }
    Ok(b)
}

pub(crate) fn abbruch(lauf: Lauf) -> Ergebnis<()> {
    if lauf.abbruch.is_cancelled() {
        return Err(Kern::Abgebrochen.into());
    }
    Ok(())
}

pub(crate) fn platz_pruefen(ziel: &Path, bytes: u64) -> Ergebnis<()> {
    let noetig = bytes.saturating_add(RESERVE);
    match freier_platz(ziel) {
        Some(frei) if frei < noetig => Err(Kern::Speicherplatz { noetig, frei }.into()),
        _ => Ok(()),
    }
}

/// Kopiert den Baum in den neuen Ordner `nach`.
pub(crate) fn baum_kopieren(b: &Baum, von: &Path, nach: &Path, lauf: Lauf) -> Ergebnis<()> {
    platz_pruefen(nach, b.bytes)?;
    let anlegen = |p: &Path| fs::create_dir_all(p).map_err(|e| Fehler::datei(p, e));
    anlegen(nach)?;
    for o in &b.ordner {
        anlegen(&nach.join(o))?;
    }
    let mut fertig = 0;
    for d in &b.dateien {
        let (von, nach) = (von.join(d), nach.join(d));
        let quelle = File::open(&von).map_err(|e| Fehler::datei(&von, e))?;
        fertig += strom(quelle, &von, &nach, lauf, &|n| {
            (lauf.melden)((fertig + n).min(b.bytes), b.bytes)
        })?;
    }
    Ok(())
}

/// Schreibt `quelle` in eine neue Datei; Rechte der Quelle (etwa schreibgeschützt) gehen nicht mit.
pub(crate) fn strom(
    mut quelle: impl Read,
    von: &Path,
    nach: &Path,
    lauf: Lauf,
    melden: &dyn Fn(u64),
) -> Ergebnis<u64> {
    let mut ziel = File::create_new(nach).map_err(|e| Fehler::datei(nach, e))?;
    let mut puffer = vec![0; 256 * 1024];
    let mut summe = 0;
    loop {
        abbruch(lauf)?;
        let n = quelle
            .read(&mut puffer)
            .map_err(|e| Fehler::archiv(von, e))?;
        if n == 0 {
            return Ok(summe);
        }
        ziel.write_all(&puffer[..n])
            .map_err(|e| Fehler::datei(nach, e))?;
        summe += n as u64;
        melden(summe);
    }
}

/// Verschiebt Datei oder Ordner in den Papierkorb und liefert den neuen Ort.
pub(crate) fn wegwerfen(pfad: &Path, papierkorb: &Path) -> Ergebnis<PathBuf> {
    fs::create_dir_all(papierkorb).map_err(|e| Fehler::datei(papierkorb, e))?;
    let name = format!("{}-{}", zeitstempel(), dateiname(pfad));
    let ziel = freier_name(papierkorb, &name);
    verschieben(pfad, &ziel)?;
    Ok(ziel)
}

/// `ziel` ist frei, sein Ordner vorhanden. Bei einem anderen Datenträger wird kopiert und erst danach gelöscht.
pub(crate) fn verschieben(pfad: &Path, ziel: &Path) -> Ergebnis<()> {
    match fs::rename(pfad, ziel) {
        Ok(()) => return Ok(()),
        Err(e) if e.kind() == ErrorKind::CrossesDevices => {}
        Err(e) => return Err(Fehler::datei(pfad, e)),
    }
    let ort = ziel.parent().unwrap_or(Path::new("."));
    let zwischen = tempfile::Builder::new()
        .prefix(".salami-")
        .tempdir_in(ort)
        .map_err(|e| Fehler::datei(ort, e))?;
    let kopie = zwischen.path().join("inhalt");
    let nie = salami_core::Abbruch::new();
    let lauf = Lauf {
        abbruch: &nie,
        melden: &|_, _| {},
    };
    let art = fs::symlink_metadata(pfad).map_err(|e| Fehler::datei(pfad, e))?;
    let (weg, ganz): (fn(&Path) -> _, _) = if art.is_dir() {
        let b = baum(pfad, lauf)?;
        baum_kopieren(&b, pfad, &kopie, lauf)?;
        (|p| fs::remove_dir_all(p), b.ausgelassen.is_empty())
    } else {
        if art.is_file() {
            let quelle = File::open(pfad).map_err(|e| Fehler::datei(pfad, e))?;
            strom(quelle, pfad, &kopie, lauf, &|_| {})?;
        }
        (|p| fs::remove_file(p), art.is_file())
    };
    if !ganz {
        return Err(Fehler::datei(
            pfad,
            "enthält Verknüpfungen, die nicht auf den anderen Datenträger passen",
        ));
    }
    fs::rename(&kopie, ziel).map_err(|e| Fehler::datei(ziel, e))?;
    weg(pfad).map_err(|e| Fehler::datei(pfad, e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_einzelne_namen() {
        for boese in ["", ".", "..", "a/b", "/a", "a/", "a\\b", "C:", "a\0", "./a"] {
            assert!(einzelname(boese).is_err(), "{boese:?}");
        }
        for gut in ["Neue Welt", "a..b", ".x", "ä (1)"] {
            assert!(einzelname(gut).is_ok(), "{gut}");
        }
        assert!(gewaehlt(Path::new("a/b")).is_err());
    }

    /// /dev/shm liegt fast überall auf einem anderen Datenträger als /tmp.
    #[cfg(target_os = "linux")]
    #[test]
    fn papierkorb_auf_anderem_datentraeger() {
        use std::os::unix::fs::{symlink, MetadataExt};
        let (a, Ok(b)) = (
            tempfile::tempdir().unwrap(),
            tempfile::tempdir_in("/dev/shm"),
        ) else {
            return;
        };
        if a.path().metadata().unwrap().dev() == b.path().metadata().unwrap().dev() {
            return;
        }
        let welt = a.path().join("w");
        fs::create_dir_all(welt.join("leer")).unwrap();
        fs::write(welt.join("x"), b"1").unwrap();
        symlink("/etc", welt.join("link")).unwrap();
        assert!(wegwerfen(&welt, b.path()).is_err());
        assert!(welt.join("x").exists(), "nichts verloren");
        assert_eq!(fs::read_dir(b.path()).unwrap().count(), 0);
        fs::remove_file(welt.join("link")).unwrap();
        let ziel = wegwerfen(&welt, b.path()).unwrap();
        assert!(!welt.exists() && ziel.join("leer").is_dir());
        assert_eq!(fs::read(ziel.join("x")).unwrap(), b"1");
    }
}
