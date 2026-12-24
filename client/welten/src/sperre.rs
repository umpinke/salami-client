//! Ist eine Welt offen? Das Spiel hält `session.lock` als echte Dateisperre: Java nimmt auf Linux und macOS `fcntl`
//! (nicht `flock`, beide sehen einander nicht) und auf Windows `LockFileEx`. Vor 1.16 gab es keine Sperre, nur einen
//! Zeitstempel; solche offenen Welten sind nicht zu erkennen.

use crate::datei::dateiname;
use crate::{Ergebnis, Fehler};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, OnceLock};

/// Welten, die dieser Launcher selbst gerade hält. Eine `fcntl`-Sperre gilt je Programm und verschwindet, sobald
/// irgendeine Öffnung der Datei geschlossen wird; solche Welten also nie ein zweites Mal öffnen.
fn eigene() -> MutexGuard<'static, HashSet<PathBuf>> {
    static E: OnceLock<Mutex<HashSet<PathBuf>>> = OnceLock::new();
    E.get_or_init(Default::default)
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

fn sperrdatei(welt: &Path) -> Option<PathBuf> {
    let pfad = welt.join("session.lock");
    fs::symlink_metadata(&pfad)
        .is_ok_and(|m| m.is_file())
        .then_some(pfad)
}

/// Sieht nur nach und stört ein gerade startendes Spiel nicht.
pub(crate) fn offen(welt: &Path) -> bool {
    let echt = fs::canonicalize(welt).unwrap_or_else(|_| welt.into());
    let eigene = eigene();
    eigene.contains(&echt) || sperrdatei(&echt).is_some_and(|p| gesperrt(&p))
}

#[cfg(unix)]
fn gesperrt(pfad: &Path) -> bool {
    use rustix::process::{fcntl_getlk, Flock, FlockType};
    File::open(pfad).is_ok_and(|d| {
        matches!(
            fcntl_getlk(&d, &Flock::from(FlockType::WriteLock)),
            Ok(Some(_))
        )
    })
}

/// Unter Windows schlägt schon das Lesen im gesperrten Bereich fehl.
#[cfg(windows)]
fn gesperrt(pfad: &Path) -> bool {
    use std::io::Read;
    const ERROR_LOCK_VIOLATION: i32 = 33;
    match File::open(pfad).and_then(|mut d| d.read(&mut [0])) {
        Ok(_) => false,
        Err(e) => e.raw_os_error() == Some(ERROR_LOCK_VIOLATION),
    }
}

/// Hält die Welt fest, damit das Spiel sie währenddessen nicht öffnet.
#[derive(Debug)]
pub(crate) struct Sperre {
    welt: PathBuf,
    datei: Option<File>,
}

pub(crate) fn nehmen(welt: &Path) -> Ergebnis<Sperre> {
    let echt = fs::canonicalize(welt).map_err(|e| Fehler::datei(welt, e))?;
    let mut eigene = eigene();
    let belegt = || Fehler::WeltOffen {
        name: dateiname(welt),
    };
    if eigene.contains(&echt) {
        return Err(belegt());
    }
    let mut datei = None;
    if let Some(pfad) = sperrdatei(&echt) {
        match File::options().read(true).write(true).open(&pfad) {
            Ok(d) => {
                if !sperren(&d).map_err(|e| Fehler::datei(&pfad, e))? {
                    return Err(belegt());
                }
                datei = Some(d);
            }
            // Schreibgeschützte Quelle beim Importieren.
            Err(e)
                if matches!(
                    e.kind(),
                    ErrorKind::PermissionDenied | ErrorKind::ReadOnlyFilesystem
                ) =>
            {
                if gesperrt(&pfad) {
                    return Err(belegt());
                }
            }
            Err(e) => return Err(Fehler::datei(&pfad, e)),
        }
    }
    eigene.insert(echt.clone());
    Ok(Sperre { welt: echt, datei })
}

#[cfg(unix)]
fn sperren(datei: &File) -> std::io::Result<bool> {
    use rustix::fs::{fcntl_lock, FlockOperation};
    use rustix::io::Errno;
    match fcntl_lock(datei, FlockOperation::NonBlockingLockExclusive) {
        Ok(()) => Ok(true),
        Err(Errno::AGAIN | Errno::ACCESS) => Ok(false),
        Err(e) => Err(e.into()),
    }
}

#[cfg(windows)]
fn sperren(datei: &File) -> std::io::Result<bool> {
    match datei.try_lock() {
        Ok(()) => Ok(true),
        Err(fs::TryLockError::WouldBlock) => Ok(false),
        Err(fs::TryLockError::Error(e)) => Err(e),
    }
}

impl Sperre {
    /// Unter Windows lässt sich ein Ordner mit offener Datei nicht verschieben.
    pub fn zum_verschieben(&mut self) {
        if cfg!(windows) {
            self.datei = None;
        }
    }
}

impl Drop for Sperre {
    fn drop(&mut self) {
        let mut eigene = eigene();
        self.datei = None;
        eigene.remove(&self.welt);
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::process::{Child, Command, Stdio};

    const VARIABLE: &str = "SALAMI_TEST_SPERRE";

    /// Kein eigener Test: läuft im zweiten Programm und hält dort wie das Spiel die Sperre.
    #[test]
    fn halter() {
        let Some(pfad) = std::env::var_os(VARIABLE) else {
            return;
        };
        let d = File::options().write(true).open(pfad).unwrap();
        assert!(sperren(&d).unwrap());
        println!("\nHAELT");
        let _ = std::io::stdin().read_line(&mut String::new());
    }

    pub struct Spiel(Child);

    impl Drop for Spiel {
        fn drop(&mut self) {
            let _ = self.0.kill();
            let _ = self.0.wait();
        }
    }

    /// Zweites Programm, das die Welt offen hat.
    pub fn spiel(welt: &Path) -> Spiel {
        fs::write(welt.join("session.lock"), "☃").unwrap();
        let mut kind = Command::new(std::env::current_exe().unwrap())
            .args(["sperre::tests::halter", "--exact", "--nocapture"])
            .env(VARIABLE, welt.join("session.lock"))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let raus = BufReader::new(kind.stdout.take().unwrap());
        let mut zeilen = raus.lines().map_while(Result::ok);
        assert!(zeilen.any(|z| z == "HAELT"));
        Spiel(kind)
    }

    #[test]
    fn sperre_eines_anderen_programms() {
        let t = tempfile::tempdir().unwrap();
        assert!(!offen(t.path()), "ohne session.lock");
        let s = spiel(t.path());
        assert!(offen(t.path()));
        assert!(offen(t.path()), "Nachsehen löst nichts");
        assert!(matches!(nehmen(t.path()), Err(Fehler::WeltOffen { .. })));
        drop(s);
        assert!(!offen(t.path()), "Datei allein heißt nicht offen");
        let eigene = nehmen(t.path()).unwrap();
        assert!(offen(t.path()));
        assert!(nehmen(t.path()).is_err());
        drop(eigene);
        assert!(!offen(t.path()));
    }

    /// Nachsehen darf unsere eigene Sperre nicht aufheben: Ein fremdes Programm kommt weiter nicht hinein.
    #[cfg(target_os = "linux")]
    #[test]
    fn eigene_sperre_haelt_auch_beim_nachsehen() {
        let t = tempfile::tempdir().unwrap();
        fs::write(t.path().join("session.lock"), "☃").unwrap();
        let _s = nehmen(t.path()).unwrap();
        assert!(offen(t.path()));
        let r = Command::new(std::env::current_exe().unwrap())
            .args(["sperre::tests::halter", "--exact"])
            .env(VARIABLE, t.path().join("session.lock"))
            .stdin(Stdio::null())
            .output()
            .unwrap();
        assert!(!r.status.success());
    }
}
