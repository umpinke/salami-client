use crate::{Ergebnis, Fehler};
use sha1::Digest;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Pruefsumme {
    Sha1(String),
    Sha256(String),
    Sha512(String),
}

impl Pruefsumme {
    pub fn wert(&self) -> &str {
        match self {
            Self::Sha1(w) | Self::Sha256(w) | Self::Sha512(w) => w,
        }
    }
}

pub(crate) enum Rechner {
    Sha1(sha1::Sha1),
    Sha256(sha2::Sha256),
    Sha512(sha2::Sha512),
}

impl Rechner {
    pub fn fuer(summe: &Pruefsumme) -> Self {
        match summe {
            Pruefsumme::Sha1(_) => Self::Sha1(Default::default()),
            Pruefsumme::Sha256(_) => Self::Sha256(Default::default()),
            Pruefsumme::Sha512(_) => Self::Sha512(Default::default()),
        }
    }
    pub fn dazu(&mut self, daten: &[u8]) {
        match self {
            Self::Sha1(r) => r.update(daten),
            Self::Sha256(r) => r.update(daten),
            Self::Sha512(r) => r.update(daten),
        }
    }
    pub fn passt(self, summe: &Pruefsumme) -> bool {
        self.hex().eq_ignore_ascii_case(summe.wert())
    }
    fn hex(self) -> String {
        let bytes = match self {
            Self::Sha1(r) => r.finalize().to_vec(),
            Self::Sha256(r) => r.finalize().to_vec(),
            Self::Sha512(r) => r.finalize().to_vec(),
        };
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }
}

pub fn sha1_hex(daten: &[u8]) -> String {
    let mut r = Rechner::Sha1(Default::default());
    r.dazu(daten);
    r.hex()
}

pub fn sha1_datei(pfad: &Path) -> Ergebnis<String> {
    let mut r = Rechner::Sha1(Default::default());
    durchlesen(pfad, &mut r).map_err(|e| Fehler::datei(pfad, e))?;
    Ok(r.hex())
}

pub fn sha512_datei(pfad: &Path) -> Ergebnis<String> {
    let mut r = Rechner::Sha512(Default::default());
    durchlesen(pfad, &mut r).map_err(|e| Fehler::datei(pfad, e))?;
    Ok(r.hex())
}

fn durchlesen(pfad: &Path, rechner: &mut Rechner) -> std::io::Result<()> {
    let mut datei = File::open(pfad)?;
    let mut puffer = vec![0; 128 * 1024];
    loop {
        match datei.read(&mut puffer)? {
            0 => return Ok(()),
            n => rechner.dazu(&puffer[..n]),
        }
    }
}

/// Liegt die Datei schon richtig da? Ohne `gruendlich` zählt nur die Größe, sofern bekannt.
pub fn stimmt(
    pfad: &Path,
    groesse: Option<u64>,
    summe: Option<&Pruefsumme>,
    gruendlich: bool,
) -> bool {
    let Ok(meta) = fs::metadata(pfad) else {
        return false;
    };
    if !meta.is_file()
        || meta.len() == 0 && groesse != Some(0)
        || groesse.is_some_and(|g| g != meta.len())
    {
        return false;
    }
    match summe {
        Some(summe) if gruendlich || groesse.is_none() => {
            let mut r = Rechner::fuer(summe);
            durchlesen(pfad, &mut r).is_ok() && r.passt(summe)
        }
        _ => true,
    }
}

/// Zwischendatei neben dem Ziel; verschwindet, wenn sie nicht fertig wird.
pub(crate) struct Zwischendatei {
    pub pfad: PathBuf,
    ziel: PathBuf,
}

impl Zwischendatei {
    pub fn fuer(ziel: &Path) -> Ergebnis<Self> {
        static NUMMER: AtomicU64 = AtomicU64::new(0);
        let ordner = ziel.parent().unwrap_or(Path::new("."));
        fs::create_dir_all(ordner).map_err(|e| Fehler::datei(ordner, e))?;
        let name = format!(
            ".salami-{}-{}.tmp",
            std::process::id(),
            NUMMER.fetch_add(1, Ordering::Relaxed)
        );
        Ok(Self {
            pfad: ordner.join(name),
            ziel: ziel.to_owned(),
        })
    }

    pub fn fertig(self) -> Ergebnis<()> {
        fs::rename(&self.pfad, &self.ziel).map_err(|e| Fehler::datei(&self.ziel, e))
    }
}

impl Drop for Zwischendatei {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.pfad);
    }
}

pub fn schreiben(ziel: &Path, daten: &[u8]) -> Ergebnis<()> {
    schreiben_wenn(ziel, daten, || true).map(|_| ())
}

/// Für Dateien, die auch andere Programme schreiben: `noch` wird erst gefragt, wenn nur noch das Umbenennen fehlt.
/// Sagt es nein, bleibt `ziel`, wie es ist.
pub fn schreiben_wenn(ziel: &Path, daten: &[u8], noch: impl FnOnce() -> bool) -> Ergebnis<bool> {
    let zwischen = Zwischendatei::fuer(ziel)?;
    let ergebnis = File::create(&zwischen.pfad).and_then(|mut d| {
        d.write_all(daten)?;
        d.sync_data()
    });
    ergebnis.map_err(|e| Fehler::datei(ziel, e))?;
    if !noch() {
        return Ok(false);
    }
    zwischen.fertig()?;
    Ok(true)
}

/// Kopiert über eine Zwischendatei.
pub fn kopieren(quelle: &Path, ziel: &Path) -> Ergebnis<()> {
    let zwischen = Zwischendatei::fuer(ziel)?;
    fs::copy(quelle, &zwischen.pfad).map_err(|e| Fehler::datei(quelle, e))?;
    zwischen.fertig()
}

/// Umbenennen, über Datenträger hinweg kopieren und löschen.
pub(crate) fn verschieben(quelle: &Path, ziel: &Path) -> Ergebnis<()> {
    let ordner = ziel.parent().unwrap_or(Path::new("."));
    fs::create_dir_all(ordner).map_err(|e| Fehler::datei(ordner, e))?;
    if fs::rename(quelle, ziel).is_ok() {
        return Ok(());
    }
    kopieren(quelle, ziel)?;
    fs::remove_file(quelle).map_err(|e| Fehler::datei(quelle, e))
}

pub(crate) async fn im_hintergrund<T: Send + 'static>(
    arbeit: impl FnOnce() -> Ergebnis<T> + Send + 'static,
) -> Ergebnis<T> {
    tokio::task::spawn_blocking(arbeit)
        .await
        .map_err(|e| Fehler::Start {
            grund: e.to_string().into(),
        })?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schreiben_ersetzt_und_raeumt_auf() {
        let o = tempfile::tempdir().unwrap();
        let ziel = o.path().join("neu/ä.json");
        schreiben(&ziel, b"alt").unwrap();
        schreiben(&ziel, b"abc").unwrap();
        assert_eq!(fs::read(&ziel).unwrap(), b"abc");
        assert!(!schreiben_wenn(&ziel, b"x", || false).unwrap());
        assert_eq!(fs::read(&ziel).unwrap(), b"abc");
        assert_eq!(fs::read_dir(ziel.parent().unwrap()).unwrap().count(), 1);
        let gut = Pruefsumme::Sha1("a9993e364706816aba3e25717850c26c9cd0d89d".into());
        let falsch = Pruefsumme::Sha1("00".repeat(20));
        assert!(stimmt(&ziel, Some(3), Some(&gut), true));
        assert!(!stimmt(&ziel, Some(3), Some(&falsch), true));
        assert!(stimmt(&ziel, Some(3), Some(&falsch), false));
        assert!(!stimmt(&ziel, Some(4), Some(&gut), false));
    }
}
