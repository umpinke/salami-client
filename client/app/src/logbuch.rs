//! Protokoll des Launchers selbst: `logs/launcher.log`, dazu höchstens vier ältere. Auch Abstürze landen hier.

use log::{LevelFilter, Log, Metadata, Record};
use salami_core::protokoll::Schwaerzer;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, TryLockError};

const DATEI: &str = "launcher.log";
const BYTES: u64 = 2 << 20;
const AELTERE: usize = 4;
const ZEICHEN: usize = 8000;

pub fn pfad(wurzel: &Path) -> PathBuf {
    wurzel.join("logs").join(DATEI)
}

struct Offen {
    datei: File,
    laenge: u64,
}

struct Logbuch {
    pfad: PathBuf,
    grenze: u64,
    schwaerzer: Schwaerzer,
    offen: Mutex<Option<Offen>>,
}

impl Logbuch {
    fn neu(pfad: PathBuf, grenze: u64) -> Self {
        Self {
            pfad,
            grenze,
            schwaerzer: Schwaerzer::neu(vec![]),
            offen: Mutex::new(None),
        }
    }

    fn aelter(&self, n: usize) -> PathBuf {
        self.pfad.with_extension(format!("{n}.log"))
    }

    fn oeffnen(&self) -> std::io::Result<Offen> {
        if let Some(o) = self.pfad.parent() {
            fs::create_dir_all(o)?;
        }
        let mut o = OpenOptions::new();
        o.append(true).create(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
        let datei = o.open(&self.pfad)?;
        let laenge = datei.metadata()?.len();
        Ok(Offen { datei, laenge })
    }

    /// Verschiebt alle um eins weiter; das älteste fällt weg.
    fn wechseln(&self) {
        for n in (1..AELTERE).rev() {
            let _ = fs::rename(self.aelter(n), self.aelter(n + 1));
        }
        let _ = fs::rename(&self.pfad, self.aelter(1));
    }

    /// Ein voller Datenträger darf den Launcher nicht aufhalten: Dann fehlt die Zeile eben.
    fn schreiben(&self, stufe: &str, text: &str) {
        let mut offen: MutexGuard<Option<Offen>> = match self.offen.try_lock() {
            Ok(o) => o,
            Err(TryLockError::Poisoned(e)) => e.into_inner(),
            // Kein Warten im Absturz: Der eigene Faden könnte die Sperre halten.
            Err(TryLockError::WouldBlock) if stufe == ABSTURZ => {
                if let Ok(mut o) = self.oeffnen() {
                    let _ = o.datei.write_all(self.zeile(stufe, text).as_bytes());
                }
                return;
            }
            Err(TryLockError::WouldBlock) => self.offen.lock().unwrap_or_else(|e| e.into_inner()),
        };
        if offen.as_ref().is_some_and(|o| o.laenge >= self.grenze) {
            // Unter Windows lässt sich nur eine geschlossene Datei umbenennen.
            *offen = None;
            self.wechseln();
        }
        if offen.is_none() {
            *offen = self.oeffnen().ok();
        }
        if let Some(o) = offen.as_mut() {
            let zeile = self.zeile(stufe, text);
            if o.datei.write_all(zeile.as_bytes()).is_ok() {
                o.laenge += zeile.len() as u64;
            }
        }
    }

    fn zeile(&self, stufe: &str, text: &str) -> String {
        // Erst schwärzen, dann kürzen: Ein halber Schlüssel fiele nicht mehr auf.
        let mut t = self.schwaerzer.text(text);
        if let Some((ab, _)) = t.char_indices().nth(ZEICHEN) {
            t.truncate(ab);
            t.push_str(" …");
        }
        // Eingerückt, damit niemand über einen Fehlertext eigene Einträge vortäuscht.
        let t = t
            .trim_end()
            .replace("\r\n", "\n")
            .replace(['\n', '\r'], "\n    ");
        let zeit = chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f");
        format!("{zeit} {stufe:<5} {t}\n")
    }
}

const ABSTURZ: &str = "PANIC";

impl Log for Logbuch {
    /// Fremde Pakete nur bei Problemen; ihre Einzelheiten könnten Adressen und Kopfzeilen enthalten.
    fn enabled(&self, m: &Metadata) -> bool {
        m.target().starts_with("salami") || m.level() <= log::Level::Warn
    }

    fn log(&self, r: &Record) {
        if self.enabled(r.metadata()) {
            let ort = r.target().trim_start_matches("salami_");
            self.schreiben(r.level().as_str(), &format!("[{ort}] {}", r.args()));
        }
    }

    fn flush(&self) {}
}

/// Einmal ganz am Anfang des Programms; ein zweiter Aufruf ändert nichts.
pub fn einrichten(wurzel: &Path) {
    let buch: &'static Logbuch = Box::leak(Box::new(Logbuch::neu(pfad(wurzel), BYTES)));
    if log::set_logger(buch).is_err() {
        return;
    }
    log::set_max_level(LevelFilter::Info);
    let vorher = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |p| {
        let faden = std::thread::current();
        let spur = std::backtrace::Backtrace::force_capture();
        let name = faden.name().unwrap_or("?");
        buch.schreiben(ABSTURZ, &format!("[{name}] {p}\n{spur}"));
        vorher(p);
    }));
}

/// `stufe` wie in den Einstellungen; Unbekanntes heißt `info`.
pub fn stufe_setzen(stufe: &str) {
    log::set_max_level(stufe.parse().unwrap_or(LevelFilter::Info));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn begrenzt_und_ohne_geheimnisse() {
        let o = tempfile::tempdir().unwrap();
        let b = Logbuch::neu(pfad(o.path()), 1000);
        b.schreiben("WARN", "access_token=0123456789abcdef0123\nzweite Zeile");
        let text = fs::read_to_string(&b.pfad).unwrap();
        assert!(
            text.contains("WARN  access_token=<geheim>\n    zweite Zeile\n"),
            "{text}"
        );
        for i in 0..500 {
            b.schreiben("INFO", &format!("Eintrag {i}"));
        }
        let ordner = b.pfad.parent().unwrap();
        let dateien: Vec<_> = fs::read_dir(ordner).unwrap().flatten().collect();
        assert_eq!(dateien.len(), AELTERE + 1);
        assert!(dateien.iter().all(|d| d.metadata().unwrap().len() < 1200));
        let aelter = fs::read_to_string(b.aelter(1)).unwrap();
        assert!(fs::read_to_string(&b.pfad).unwrap().contains("Eintrag 499"));
        assert!(aelter.contains("Eintrag 4") && !aelter.contains("Eintrag 499"));
        b.schreiben("INFO", &"ü".repeat(ZEICHEN * 2));
        assert!(fs::read_to_string(&b.pfad).unwrap().contains("ü …\n"));
    }

    #[test]
    fn absturz_wartet_nicht_auf_die_sperre() {
        let o = tempfile::tempdir().unwrap();
        let b = Logbuch::neu(pfad(o.path()), 1000);
        let _gehalten = b.offen.lock().unwrap();
        b.schreiben(ABSTURZ, "kaputt");
        assert!(fs::read_to_string(&b.pfad)
            .unwrap()
            .contains("PANIC kaputt"));
    }

    #[test]
    fn fremde_pakete_nur_bei_problemen() {
        let b = Logbuch::neu("x".into(), 1);
        let an = |ziel, stufe| b.enabled(&Metadata::builder().target(ziel).level(stufe).build());
        assert!(an("salami_desktop", log::Level::Debug) && an("hyper", log::Level::Warn));
        assert!(!an("hyper::proto", log::Level::Info) && !an("reqwest", log::Level::Trace));
    }

    /// Das Protokoll gilt für das ganze Programm, deshalb nur ein Test.
    #[test]
    fn panik_steht_im_protokoll() {
        let o = tempfile::tempdir().unwrap();
        einrichten(o.path());
        stufe_setzen("quatsch");
        let faden = std::thread::Builder::new().name("Probe".into());
        let r = faden
            .spawn(|| panic!("Probe mit token=0123456789abcdef0123"))
            .unwrap();
        assert!(r.join().is_err());
        let text = fs::read_to_string(pfad(o.path())).unwrap();
        assert!(
            text.contains("PANIC [Probe]") && text.contains("logbuch.rs"),
            "{text}"
        );
        assert!(text.contains("token=<geheim>") && !text.contains("0123456789abcdef"));
    }
}
