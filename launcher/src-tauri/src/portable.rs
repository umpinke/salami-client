//! USB-Stick-Modus („portabel“): Liegt neben der exe die Datei `salami-portable.txt`, nimmt der
//! Launcher alle Daten (Einstellungen, Profile, Modpacks, Java, Account) aus dem Ordner
//! `SalamiData` daneben statt aus `%APPDATA%`. So reicht auf einem fremden PC ein Doppelklick
//! auf die exe vom Stick. Angelegt wird so ein Stick über `commands::portable_command`.
//!
//! Der Ordner hat denselben Aufbau wie der normale Launcher-Ordner des Systems, damit der Export
//! ihn einfach 1:1 kopieren kann (Windows: `SalamiData\data\profiles`, `SalamiData\meta`).

use once_cell::sync::Lazy;
use std::path::{Path, PathBuf};

/// Markierungsdatei neben der exe.
pub const MARKER_FILE: &str = "salami-portable.txt";
/// Datenordner neben der exe.
pub const DATA_DIR: &str = "SalamiData";

static PORTABLE_ROOT: Lazy<Option<PathBuf>> = Lazy::new(|| {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    detect(dir)
});

/// Prüft, ob in `exe_dir` ein Stick-Launcher liegt, und liefert seinen Datenordner.
pub fn detect(exe_dir: &Path) -> Option<PathBuf> {
    if exe_dir.join(MARKER_FILE).is_file() {
        Some(exe_dir.join(DATA_DIR))
    } else {
        None
    }
}

/// Datenordner auf dem Stick, falls der Launcher im Stick-Modus läuft.
pub fn root() -> Option<&'static PathBuf> {
    PORTABLE_ROOT.as_ref()
}

pub fn is_portable() -> bool {
    PORTABLE_ROOT.is_some()
}

/// Entspricht `ProjectDirs::data_dir()` des normalen Launchers.
pub fn data_dir(root: &Path) -> PathBuf {
    if cfg!(windows) {
        root.join("data")
    } else {
        root.to_path_buf()
    }
}

/// Ganz am Anfang von `main`. Die WebView-Daten (nur Zwischenspeicher der Oberfläche) kommen
/// in den Temp-Ordner des PCs, nicht auf den Stick: WebView2 verweigert Ordner auf vielen
/// Sticks (FAT32/exFAT, Wechseldatenträger-Richtlinien an Schul-PCs) mit „Microsoft Edge hat
/// keinen Lese- und Schreibzugriff auf sein Datenverzeichnis“. Ohne die Variable würde es
/// `<exe-Ordner>\<name>.exe.WebView2` nehmen – also wieder den Stick.
pub fn prepare_process() {
    if let Some(root) = root() {
        let _ = std::fs::create_dir_all(root);
        #[cfg(windows)]
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", webview_dir());
    }
}

/// Lokaler WebView-Ordner der Stick-Version (im Temp-Ordner des angemeldeten Benutzers).
#[cfg_attr(not(windows), allow(dead_code))]
fn webview_dir() -> PathBuf {
    std::env::temp_dir().join("SalamiClient-Stick").join("webview")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_folder_with_the_marker_is_a_stick() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(detect(dir.path()), None);
        std::fs::write(dir.path().join(MARKER_FILE), "x").unwrap();
        assert_eq!(detect(dir.path()), Some(dir.path().join(DATA_DIR)));
    }
}
