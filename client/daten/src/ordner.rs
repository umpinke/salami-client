//! Ordner des Launchers, sichere Namen, Arbeiten an Ordnerbäumen ohne Verknüpfungen zu folgen.

use crate::modell::{Profil, Spielordner};
use crate::{Ergebnis, Fehler};
use salami_core::pfade::relativ;
use salami_core::Abbruch;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug)]
pub struct Datenordner {
    pub wurzel: PathBuf,
    pub meta: PathBuf,
    pub profile: PathBuf,
    /// Originale der gemeinsamen Ordner. Bei verlegten Spieldaten direkt im gewählten Ordner.
    pub(crate) gemeinsam: PathBuf,
    verlegt: Option<PathBuf>,
}

impl Datenordner {
    /// `verlegt` ist die Einstellung `custom_game_directory`.
    pub fn neu(wurzel: impl Into<PathBuf>, verlegt: Option<&Path>) -> Ergebnis<Self> {
        let wurzel = wurzel.into();
        for p in [Some(wurzel.as_path()), verlegt].into_iter().flatten() {
            if !p.is_absolute() {
                return Err(Fehler::eingabe((
                    format!("„{}“ ist kein vollständiger Pfad.", p.display()),
                    format!("“{}” is not a full path.", p.display()),
                )));
            }
        }
        // Nie einen fehlenden Datenträger durch einen leeren Ordner ersetzen.
        if let Some(v) = verlegt.filter(|v| !v.is_dir()) {
            return Err(Fehler::OrdnerFehlt { pfad: v.to_owned() });
        }
        let (mit, ohne) = (
            wurzel.join("data").join("profiles"),
            wurzel.join("profiles"),
        );
        let stick = wurzel.file_name().is_some_and(|n| n == "SalamiData");
        let profile = if let Some(v) = verlegt {
            v.join("profiles")
        } else if mit.is_dir() || !ohne.is_dir() && (cfg!(windows) || stick) {
            mit
        } else {
            ohne
        };
        Ok(Self {
            meta: wurzel.join("meta"),
            gemeinsam: verlegt.unwrap_or(&wurzel.join("meta")).join("sync_packs"),
            profile,
            wurzel,
            verlegt: verlegt.map(Path::to_owned),
        })
    }

    /// Ist der verlegte Ordner noch da? Sonst legt der nächste Schreibzugriff ihn leer an, während die Welten auf
    /// der abgezogenen Festplatte liegen.
    pub fn da(&self) -> Ergebnis<()> {
        match self.verlegt.as_ref().filter(|v| !v.is_dir()) {
            Some(v) => Err(Fehler::OrdnerFehlt { pfad: v.clone() }),
            None => Ok(()),
        }
    }

    /// Der eigene Ordner des Profils.
    pub fn eigener(&self, p: &Profil) -> Ergebnis<PathBuf> {
        Ok(self.profile.join(relativ(&p.path)?))
    }

    /// Der Ordner, in dem das Spiel läuft.
    pub fn spielordner(&self, p: &Profil) -> Ergebnis<PathBuf> {
        match &p.game_folder {
            Spielordner::Eigener => self.eigener(p),
            Spielordner::Gemeinsamer { path } => Ok(self.profile.join(relativ(path)?)),
            Spielordner::Fremder { path } => Ok(path.into()),
        }
    }

    /// Der gesuchte Spielordner, wenn das Profil schon gespielt wurde und er trotzdem fehlt. Dann nie einfach
    /// einen leeren anlegen, sondern den Spieler fragen: Seine Welten liegen woanders.
    pub fn vermisst(&self, p: &Profil) -> Option<PathBuf> {
        self.spielordner(p)
            .ok()
            .filter(|o| p.wurde_gespielt() && !o.is_dir())
    }

    pub(crate) fn papierkorb(&self) -> PathBuf {
        self.profile.join(".papierkorb")
    }
}

/// Macht aus einem Profilnamen einen Ordnernamen, der auf jedem System geht.
pub fn ordnername(name: &str) -> String {
    let ersetzt: String = name
        .chars()
        .map(|c| {
            if c.is_control() || "<>:\"/\\|?*".contains(c) {
                '_'
            } else {
                c
            }
        })
        .collect();
    let rand = |c: char| c == '.' || c.is_whitespace();
    let kurz: String = ersetzt.trim_matches(rand).chars().take(60).collect();
    let sauber = kurz.trim_end_matches(rand);
    let stamm = sauber.split('.').next().unwrap_or("").trim_end();
    let gross = stamm.to_uppercase();
    let geraet = matches!(
        gross.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) || ["COM", "LPT"].iter().any(|g| {
        gross
            .strip_prefix(g)
            .is_some_and(|r| r.chars().count() == 1 && r.contains(|c| "0123456789¹²³".contains(c)))
    });
    // Diese Ordner gehören dem Launcher.
    let vergeben = ["SALAMICLIENT", "NORISKCLIENT", "GROUPS"].contains(&gross.as_str());
    match sauber {
        "" => "Profil".into(),
        s if geraet || vergeben => format!("_{s}"),
        s => s.into(),
    }
}

/// Teilen sich zwei relative Pfade Dateien? Groß/klein zählt nicht, wie unter Windows und macOS.
pub(crate) fn ueberlappt(a: &str, b: &str) -> bool {
    let teile = |p: &str| {
        p.split(['/', '\\'])
            .filter(|t| !t.is_empty())
            .map(str::to_lowercase)
            .collect::<Vec<_>>()
    };
    let (a, b) = (teile(a), teile(b));
    a.starts_with(&b) || b.starts_with(&a)
}

pub(crate) fn anlegen(pfad: &Path) -> Ergebnis<()> {
    fs::create_dir_all(pfad).map_err(|e| Fehler::datei(pfad, e))
}

pub(crate) fn umbenennen(von: &Path, nach: &Path) -> Ergebnis<()> {
    fs::rename(von, nach).map_err(|e| Fehler::datei(von, e))
}

/// Gibt es hier etwas, auch eine Verknüpfung ins Leere?
pub(crate) fn vorhanden(pfad: &Path) -> bool {
    fs::symlink_metadata(pfad).is_ok()
}

pub(crate) fn ist_link(pfad: &Path) -> bool {
    fs::symlink_metadata(pfad).is_ok_and(|m| m.file_type().is_symlink())
}

/// Echter Ordner, keine Verknüpfung.
pub(crate) fn ist_ordner(pfad: &Path) -> bool {
    fs::symlink_metadata(pfad).is_ok_and(|m| m.is_dir())
}

/// Löscht einen Ordner. Verknüpfungen darin verschwinden, ihre Ziele bleiben.
pub(crate) fn baum_loeschen(pfad: &Path) -> Ergebnis<()> {
    if !vorhanden(pfad) {
        return Ok(());
    }
    if ist_link(pfad) {
        return link_loesen(pfad);
    }
    fs::remove_dir_all(pfad).map_err(|e| Fehler::datei(pfad, e))
}

pub(crate) fn link_loesen(pfad: &Path) -> Ergebnis<()> {
    #[cfg(windows)]
    let ergebnis = fs::remove_dir(pfad).or_else(|_| fs::remove_file(pfad));
    #[cfg(not(windows))]
    let ergebnis = fs::remove_file(pfad);
    ergebnis.map_err(|e| Fehler::datei(pfad, e))
}

pub(crate) fn link_setzen(ziel: &Path, link: &Path) -> Ergebnis<()> {
    #[cfg(windows)]
    let ergebnis = junction::create(ziel, link);
    #[cfg(not(windows))]
    let ergebnis = std::os::unix::fs::symlink(ziel, link);
    ergebnis.map_err(|e| Fehler::datei(link, e))
}

pub(crate) fn eintraege(pfad: &Path) -> Ergebnis<Vec<PathBuf>> {
    fs::read_dir(pfad)
        .and_then(|l| l.map(|e| Ok(e?.path())).collect())
        .map_err(|e| Fehler::datei(pfad, e))
}

/// `fs::copy` sagt nicht, welche Seite schuld war. Geht die Quelle auf, war es das Ziel.
fn kopierfehler(von: &Path, nach: &Path, e: std::io::Error) -> Fehler {
    let schuld = if fs::File::open(von).is_ok() {
        nach
    } else {
        von
    };
    Fehler::datei(schuld, e)
}

/// Wie weit eine Kopie ist
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Kopierstand {
    pub dateien: usize,
    pub dateien_gesamt: usize,
    pub bytes: u64,
    pub bytes_gesamt: u64,
}

/// Kopiert Dateien und Ordner. Verknüpfungen und Sonderdateien bleiben aus und landen in `ausgelassen`.
pub(crate) struct Kopierer<'a> {
    pub abbruch: &'a Abbruch,
    pub melden: &'a dyn Fn(Kopierstand),
    pub stand: Kopierstand,
    pub ausgelassen: Vec<PathBuf>,
}

impl<'a> Kopierer<'a> {
    pub fn neu(abbruch: &'a Abbruch, melden: &'a dyn Fn(Kopierstand)) -> Self {
        Self {
            abbruch,
            melden,
            stand: Default::default(),
            ausgelassen: vec![],
        }
    }

    /// Einträge eines Ordners, die zu einer Kopie gehören
    fn drin(&self, ordner: &Path) -> Ergebnis<Vec<PathBuf>> {
        if self.abbruch.is_cancelled() {
            return Err(salami_core::Fehler::Abgebrochen.into());
        }
        let mut l = eintraege(ordner)?;
        // Unter Windows hält das Spiel diese Datei fest; sie gehört nicht zur Welt.
        l.retain(|e| e.file_name().is_none_or(|n| n != "session.lock"));
        Ok(l)
    }

    /// Rechnet einen Baum zum Umfang dazu. Vor dem Kopieren für alles rufen, sonst fehlt nur die Anzeige.
    pub fn zaehlen(&mut self, von: &Path) -> Ergebnis<()> {
        let m = fs::symlink_metadata(von).map_err(|e| Fehler::datei(von, e))?;
        if m.is_dir() {
            for e in self.drin(von)? {
                self.zaehlen(&e)?;
            }
        } else if m.is_file() {
            self.stand.dateien_gesamt += 1;
            self.stand.bytes_gesamt += m.len();
        }
        Ok(())
    }

    pub fn kopieren(&mut self, von: &Path, nach: &Path) -> Ergebnis<()> {
        let art = fs::symlink_metadata(von)
            .map_err(|e| Fehler::datei(von, e))?
            .file_type();
        if art.is_dir() {
            anlegen(nach)?;
            for e in self.drin(von)? {
                self.kopieren(&e, &nach.join(e.file_name().unwrap_or_default()))?;
            }
        } else if art.is_file() {
            if self.abbruch.is_cancelled() {
                return Err(salami_core::Fehler::Abgebrochen.into());
            }
            if let Some(o) = nach.parent() {
                anlegen(o)?;
            }
            let bytes = fs::copy(von, nach).map_err(|e| kopierfehler(von, nach, e))?;
            self.stand.dateien += 1;
            self.stand.bytes += bytes;
            (self.melden)(self.stand);
        } else {
            self.ausgelassen.push(von.to_owned());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sichere_namen() {
        for (name, soll) in [
            ("Mein Übermod-Pack", "Mein Übermod-Pack"),
            ("a/b\\c:d*?", "a_b_c_d__"),
            ("..", "Profil"),
            ("  .minecraft. ", "minecraft"),
            ("con", "_con"),
            ("Aux.txt", "_Aux.txt"),
            ("COM1", "_COM1"),
            ("com¹", "_com¹"),
            ("COMET", "COMET"),
            ("Groups", "_Groups"),
            ("\u{0}", "_"),
            ("🍕", "🍕"),
        ] {
            assert_eq!(ordnername(name), soll, "{name}");
        }
        let lang = ordnername(&format!("{}. x", "ü".repeat(59)));
        assert!(lang.len() < 255 && !lang.ends_with(['.', ' ']), "{lang}");
    }

    #[test]
    fn ueberlappung() {
        assert!(ueberlappt("A/b", "a"));
        assert!(ueberlappt("a", "a/B/c"));
        assert!(!ueberlappt("ab", "a"));
    }

    #[test]
    fn orte() {
        let t = tempfile::tempdir().unwrap();
        let w = t.path().join("w");
        assert!(matches!(
            Datenordner::neu(&w, Some(&t.path().join("fehlt"))),
            Err(Fehler::OrdnerFehlt { .. })
        ));
        assert!(Datenordner::neu("x", None).is_err());
        fs::create_dir_all(w.join("data/profiles")).unwrap();
        let o = Datenordner::neu(&w, None).unwrap();
        assert_eq!(o.profile, w.join("data/profiles"));
        assert_eq!(o.gemeinsam, w.join("meta/sync_packs"));
        let x = t.path().join("x");
        fs::create_dir_all(x.join("data/profiles")).unwrap();
        let o = Datenordner::neu(&w, Some(&x)).unwrap();
        assert_eq!(
            (o.profile, o.gemeinsam, o.meta),
            (x.join("profiles"), x.join("sync_packs"), w.join("meta"))
        );
        let o = Datenordner::neu(&w, Some(&x)).unwrap();
        assert!(o.da().is_ok());
        fs::rename(&x, t.path().join("abgezogen")).unwrap();
        assert!(matches!(o.da(), Err(Fehler::OrdnerFehlt { pfad }) if pfad == x));
    }
}
