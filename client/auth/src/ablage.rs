//! Dateien sicher lesen, schreiben und sperren.

use crate::fehler::{Ergebnis, Fehler};
use std::fs::{self, File, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use zeroize::Zeroizing;

fn fehler(pfad: &Path) -> impl Fn(std::io::Error) -> Fehler + '_ {
    move |e| Fehler::Datei {
        pfad: pfad.to_owned(),
        art: e.kind(),
    }
}

/// `None`, wenn es die Datei nicht gibt.
pub(crate) fn lesen(pfad: &Path) -> Ergebnis<Option<Zeroizing<Vec<u8>>>> {
    match fs::read(pfad) {
        Ok(b) => Ok(Some(Zeroizing::new(b))),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(fehler(pfad)(e)),
    }
}

fn nur_ich() -> OpenOptions {
    let mut o = OpenOptions::new();
    o.write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        o.mode(0o600);
    }
    o
}

/// Über eine Zwischendatei und Umbenennen; nur der Benutzer darf lesen.
pub(crate) fn schreiben(pfad: &Path, daten: &[u8]) -> Ergebnis<()> {
    let ordner = pfad.parent().unwrap_or(Path::new("."));
    fs::create_dir_all(ordner).map_err(fehler(ordner))?;
    let zufall: String = crate::geheim::zufall::<6>()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let zwischen = pfad.with_extension(format!("neu-{zufall}"));
    let ergebnis = nur_ich()
        .create_new(true)
        .open(&zwischen)
        .and_then(|mut d| {
            d.write_all(daten)?;
            d.sync_all()
        })
        .and_then(|()| fs::rename(&zwischen, pfad));
    if ergebnis.is_err() {
        let _ = fs::remove_file(&zwischen);
    }
    ergebnis.map_err(fehler(pfad))?;
    // Auch das Umbenennen soll einen Stromausfall überstehen.
    #[cfg(unix)]
    let _ = File::open(ordner).and_then(|o| o.sync_all());
    Ok(())
}

/// Benennt eine unlesbare Datei um und liefert den neuen Pfad.
pub(crate) fn beiseitelegen(pfad: &Path) -> Ergebnis<PathBuf> {
    let name = pfad.file_name().unwrap_or_default().to_string_lossy();
    let zeit = crate::jetzt();
    let ziel = (0..)
        .map(|n| match n {
            0 => pfad.with_file_name(format!("{name}.unlesbar-{zeit}")),
            n => pfad.with_file_name(format!("{name}.unlesbar-{zeit}-{n}")),
        })
        .find(|p| !p.exists())
        .expect("endlose Folge");
    fs::rename(pfad, &ziel).map_err(fehler(pfad))?;
    Ok(ziel)
}

/// Sperrt gegen einen zweiten Launcher; gilt, bis der Rückgabewert verschwindet.
pub(crate) fn dateisperre(pfad: &Path) -> Ergebnis<File> {
    let ordner = pfad.parent().unwrap_or(Path::new("."));
    fs::create_dir_all(ordner).map_err(fehler(ordner))?;
    let datei = nur_ich()
        .create(true)
        .truncate(false)
        .open(pfad)
        .map_err(fehler(pfad))?;
    match datei.lock() {
        // Manche Netz- und USB-Dateisysteme können nicht sperren.
        Err(e) if e.kind() != ErrorKind::Unsupported => Err(fehler(pfad)(e)),
        _ => Ok(datei),
    }
}
