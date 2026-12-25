//! Läuft der Launcher von einem Stick? Und wenn ja: alles, was sonst auf dem Rechner landet, dorthin umleiten.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

pub(crate) const KENNZEICHEN: &str = "salami-portable.txt";
pub(crate) const DATEN: &str = "SalamiData";
/// Hier liegt das Programm für Linux, damit es niemand mit dem für Windows verwechselt.
pub(crate) const LINUX: &str = "Linux";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Stick {
    /// Ordner mit dem Kennzeichen
    pub ordner: PathBuf,
    pub daten: PathBuf,
}

#[derive(Clone, Debug)]
pub struct Umgebung {
    /// Auf dem Rechner, unter Linux nur im Arbeitsspeicher; siehe `VomStick` in `app`
    pub geheimordner: PathBuf,
    /// Hier liegen Fensterspeicher und Zwischenspeicher: auf dem Stick, sonst in [`Self::wegwerfen`].
    pub ablage: PathBuf,
    /// Nur bei Schreibschutz; am Ende löschen.
    pub wegwerfen: Option<PathBuf>,
}

static VORHER: OnceLock<Vec<(&str, Option<OsString>)>> = OnceLock::new();

impl Stick {
    pub fn hier() -> Option<Self> {
        let exe = std::env::current_exe().ok()?;
        let bild = std::env::var_os("APPIMAGE").map(PathBuf::from);
        Self::neben(&exe, bild.as_deref())
    }

    /// Das Kennzeichen liegt neben dem Programm, neben dem AppImage, neben der `.app` oder über dem Ordner `Linux`.
    pub fn neben(exe: &Path, appimage: Option<&Path>) -> Option<Self> {
        let app = exe
            .ancestors()
            .find(|a| a.extension().is_some_and(|e| e == "app"));
        [appimage, Some(exe), app]
            .into_iter()
            .flatten()
            .filter_map(Path::parent)
            .flat_map(|o| [Some(o), o.parent().filter(|_| o.ends_with(LINUX))])
            .flatten()
            .find(|o| o.join(KENNZEICHEN).is_file())
            .map(Self::in_ordner)
    }

    pub(crate) fn in_ordner(ordner: &Path) -> Self {
        Self {
            ordner: ordner.to_owned(),
            daten: ordner.join(DATEN),
        }
    }

    pub fn da(&self) -> bool {
        self.ordner.join(KENNZEICHEN).is_file()
    }

    /// Fragt jedes Mal neu: Der Spieler kann den Schieber umlegen.
    pub fn schreibbar(&self) -> bool {
        crate::kopie::beschreibbar(&self.ordner).is_ok()
    }

    /// Lenkt Zwischenspeicher, Temp und Einstellungen des Systems auf den Stick. Ganz am Anfang aufrufen, bevor es
    /// andere Fäden gibt. Gilt auch für das Spiel; was der Rechner selbst öffnen soll, braucht [`wie_vorher`].
    pub fn umleiten(&self) -> Umgebung {
        let temp = std::env::temp_dir();
        let laufzeit = std::env::var_os("XDG_RUNTIME_DIR").map(PathBuf::from);
        let geheimordner = laufzeit
            .filter(|o| cfg!(target_os = "linux") && o.is_dir())
            .unwrap_or(temp);
        let schreibbar = self.schreibbar();
        // Lässt sich der Stick nicht beschreiben, dann lieber gleich wieder Verschwindendes auf dem Rechner.
        let ort = match schreibbar {
            true => self.daten.join("cache"),
            false => geheimordner.join(format!("salami-stick-{}", std::process::id())),
        };
        let namen: &[(&str, &str)] = if cfg!(windows) {
            // Nicht `TEMP`: Das erbt auch der Browser, und der hielte dann den Stick fest.
            &[("WEBVIEW2_USER_DATA_FOLDER", "fenster")]
        } else if cfg!(target_os = "macos") {
            &[("TMPDIR", "temp")]
        } else {
            &[
                ("TMPDIR", "temp"),
                ("XDG_CACHE_HOME", "system/cache"),
                ("XDG_CONFIG_HOME", "system/config"),
                ("XDG_DATA_HOME", "system/data"),
                ("XDG_STATE_HOME", "system/state"),
            ]
        };
        let vorher = namen.iter().map(|(n, _)| (*n, std::env::var_os(n)));
        let _ = VORHER.set(vorher.collect());
        for (name, unter) in namen {
            let o = ort.join(unter);
            if std::fs::create_dir_all(&o).is_ok() {
                std::env::set_var(name, o);
            }
        }
        Umgebung {
            geheimordner,
            wegwerfen: (!schreibbar).then(|| ort.clone()),
            ablage: ort,
        }
    }
}

/// Gibt einem Programm des Rechners (Browser, Dateimanager) dessen eigene Umgebung zurück. Sonst legt etwa der
/// Browser sein Profil auf dem Stick an. Ohne Stick ändert das nichts.
pub fn wie_vorher(befehl: &mut Command) -> &mut Command {
    for (name, wert) in VORHER.get().into_iter().flatten() {
        match wert {
            Some(w) => befehl.env(name, w),
            None => befehl.env_remove(name),
        };
    }
    befehl
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn erkennt_alle_drei_systeme() {
        let t = tempfile::tempdir().unwrap();
        let o = t.path().join("Salami Client");
        let faelle = [
            "Salami Client.exe",
            "Linux/salami-client-x86_64.exe",
            "Salami Client.app/Contents/MacOS/salami-client",
        ];
        for f in faelle {
            assert_eq!(Stick::neben(&o.join(f), None), None, "ohne Kennzeichen");
        }
        std::fs::create_dir_all(&o).unwrap();
        std::fs::write(o.join(KENNZEICHEN), "").unwrap();
        for f in faelle {
            let s = Stick::neben(&o.join(f), None).unwrap();
            assert_eq!((s.ordner, s.daten), (o.clone(), o.join("SalamiData")));
        }
        let bild = o.join("Linux/salami-client-x86_64.exe");
        assert!(Stick::neben(Path::new("/tmp/.mount_x/usr/bin/x"), Some(&bild)).is_some());
        assert_eq!(Stick::neben(&o.join("anderes/x"), None), None);
    }
}
