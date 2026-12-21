//! Salami: Auf Windows-Geräten mit zwei Grafikkarten (meist Laptops) läuft Minecraft ohne weiteres
//! Zutun oft auf der sparsamen Karte im Prozessor statt auf der starken. Windows merkt sich je
//! Programm, welche Karte es nehmen soll (Einstellungen → Anzeige → Grafik); dieselbe Liste steht
//! in der Registry unter `HKCU\Software\Microsoft\DirectX\UserGpuPreferences`.
//!
//! Vor dem Spielstart wird dort für das Java, mit dem das Spiel läuft, „Hohe Leistung“ eingetragen –
//! aber nur, wenn der Spieler für dieses Programm noch nichts gewählt hat. Was der Launcher
//! eingetragen hat, merkt er sich in einer kleinen Datei und nimmt es wieder heraus, sobald die
//! Einstellung ausgeschaltet wird. Einen Eintrag, den der Spieler selbst gesetzt, geändert oder
//! gelöscht hat, fasst er nie an. Auf anderen Systemen passiert nichts.

use std::path::Path;

/// Wert für „Hohe Leistung“ (0 = Windows entscheidet, 1 = Energie sparen).
#[cfg_attr(not(windows), allow(dead_code))]
const HIGH_PERFORMANCE: &str = "GpuPreference=2;";

#[cfg_attr(not(windows), allow(dead_code))]
#[derive(Debug, PartialEq, Eq)]
enum Action {
    /// Noch nichts gewählt: „Hohe Leistung“ eintragen.
    Set,
    /// Eigener, unveränderter Eintrag und die Einstellung ist aus: wieder herausnehmen.
    Remove,
    Keep,
}

/// `current` = was gerade in Windows steht, `ours` = ob der Launcher den Eintrag angelegt hat.
#[cfg_attr(not(windows), allow(dead_code))]
fn decide(enabled: bool, current: Option<&str>, ours: bool) -> Action {
    match (enabled, current) {
        // `ours` ohne Eintrag: der Spieler hat ihn in Windows gelöscht – nicht wieder anlegen
        (true, None) if !ours => Action::Set,
        (false, Some(value)) if ours && value.trim() == HIGH_PERFORMANCE => Action::Remove,
        _ => Action::Keep,
    }
}

/// Name des Eintrags: der volle Pfad des Programms, so wie Windows ihn schreibt.
#[cfg_attr(not(windows), allow(dead_code))]
fn value_name(exe: &Path) -> Option<String> {
    let raw = exe.to_str()?;
    let trimmed = raw.strip_prefix(r"\\?\").unwrap_or(raw).replace('/', "\\");
    // nur echte Laufwerkspfade (C:\…) – nichts Relatives und keine Netzwerkpfade
    let bytes = trimmed.as_bytes();
    let absolute = bytes.len() > 3 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' && bytes[2] == b'\\';
    absolute.then_some(trimmed)
}

/// Wert aus der Ausgabe von `reg query … /v <name>` (Zeile „<name>    REG_SZ    <wert>“).
#[cfg_attr(not(windows), allow(dead_code))]
fn parse_reg_query(output: &str) -> Option<String> {
    output.lines().find_map(|line| {
        let (_, value) = line.split_once("REG_SZ")?;
        Some(value.trim().to_string())
    })
}

/// Programme, für die der Launcher den Eintrag angelegt hat (eine Zeile je Pfad).
#[cfg_attr(not(windows), allow(dead_code))]
fn read_marker(marker: &Path) -> Vec<String> {
    std::fs::read_to_string(marker)
        .map(|text| text.lines().map(str::trim).filter(|line| !line.is_empty()).map(str::to_string).collect())
        .unwrap_or_default()
}

#[cfg_attr(not(windows), allow(dead_code))]
fn write_marker(marker: &Path, entries: &[String]) {
    if entries.is_empty() {
        let _ = std::fs::remove_file(marker);
        return;
    }
    if let Some(parent) = marker.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Err(e) = std::fs::write(marker, entries.join("\n") + "\n") {
        log::warn!("Grafikkarten-Auswahl: Merkdatei {:?} konnte nicht geschrieben werden: {}", marker, e);
    }
}

/// Vor dem Spielstart aufrufen. `exe` ist das Java, mit dem das Spiel läuft, `marker` die Merkdatei.
/// Blockiert kurz (zwei Aufrufe von `reg.exe`) und schlägt nie fehl – im Zweifel passiert nichts.
pub fn apply(enabled: bool, exe: &Path, marker: &Path) {
    #[cfg(windows)]
    imp::apply(enabled, exe, marker);
    #[cfg(not(windows))]
    {
        let _ = (enabled, exe, marker);
    }
}

#[cfg(windows)]
mod imp {
    use super::*;
    use std::os::windows::process::CommandExt;
    use std::path::PathBuf;
    use std::process::Command;

    const KEY: &str = r"HKCU\Software\Microsoft\DirectX\UserGpuPreferences";
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    /// `reg.exe` aus dem Windows-Ordner – nicht irgendeins, das zufällig im Suchpfad liegt.
    fn reg() -> Command {
        let exe = std::env::var_os("SystemRoot")
            .map(|root| PathBuf::from(root).join("System32").join("reg.exe"))
            .filter(|path| path.is_file())
            .unwrap_or_else(|| PathBuf::from("reg.exe"));
        let mut command = Command::new(exe);
        command.creation_flags(CREATE_NO_WINDOW);
        command
    }

    pub fn apply(enabled: bool, exe: &Path, marker: &Path) {
        let Some(name) = value_name(exe) else {
            return;
        };
        let mut ours = read_marker(marker);
        let is_ours = ours.iter().any(|entry| entry.eq_ignore_ascii_case(&name));
        if !enabled && !is_ours {
            return; // ausgeschaltet und nichts von uns eingetragen: Windows gar nicht erst fragen
        }
        let current = match reg().args(["query", KEY, "/v", name.as_str()]).output() {
            // Fehlercode: Schlüssel oder Eintrag gibt es nicht
            Ok(output) if output.status.success() => parse_reg_query(&String::from_utf8_lossy(&output.stdout)),
            Ok(_) => None,
            Err(e) => {
                log::warn!("Grafikkarten-Auswahl: reg.exe ließ sich nicht starten: {}", e);
                return;
            }
        };
        match decide(enabled, current.as_deref(), is_ours) {
            Action::Set => {
                let added = reg()
                    .args(["add", KEY, "/v", name.as_str(), "/t", "REG_SZ", "/d", HIGH_PERFORMANCE, "/f"])
                    .output();
                match added {
                    Ok(output) if output.status.success() => {
                        log::info!("Grafikkarten-Auswahl: „Hohe Leistung“ für {} eingetragen", name);
                        ours.push(name);
                        write_marker(marker, &ours);
                    }
                    Ok(output) => log::warn!(
                        "Grafikkarten-Auswahl: Eintragen fehlgeschlagen: {}",
                        String::from_utf8_lossy(&output.stderr).trim()
                    ),
                    Err(e) => log::warn!("Grafikkarten-Auswahl: reg.exe ließ sich nicht starten: {}", e),
                }
            }
            Action::Remove => {
                let removed = reg().args(["delete", KEY, "/v", name.as_str(), "/f"]).output();
                if matches!(&removed, Ok(output) if output.status.success()) {
                    log::info!("Grafikkarten-Auswahl: Eintrag für {} wieder entfernt", name);
                    ours.retain(|entry| !entry.eq_ignore_ascii_case(&name));
                    write_marker(marker, &ours);
                } else {
                    log::warn!("Grafikkarten-Auswahl: Eintrag für {} ließ sich nicht entfernen", name);
                }
            }
            Action::Keep => {
                // Ausgeschaltet, aber der Spieler hat den Eintrag inzwischen selbst geändert oder
                // gelöscht: er gehört ihm – nicht mehr als unseren führen.
                if !enabled && is_ours {
                    ours.retain(|entry| !entry.eq_ignore_ascii_case(&name));
                    write_marker(marker, &ours);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sets_only_when_nothing_is_chosen() {
        assert_eq!(decide(true, None, false), Action::Set);
        // der Spieler hat selbst gewählt – egal was
        assert_eq!(decide(true, Some("GpuPreference=1;"), false), Action::Keep);
        assert_eq!(decide(true, Some("GpuPreference=0;"), false), Action::Keep);
        assert_eq!(decide(true, Some("GpuPreference=2;"), false), Action::Keep);
        // schon von uns eingetragen
        assert_eq!(decide(true, Some("GpuPreference=2;"), true), Action::Keep);
        // der Spieler hat unseren Eintrag in Windows gelöscht: nicht wieder anlegen
        assert_eq!(decide(true, None, true), Action::Keep);
    }

    #[test]
    fn removes_only_its_own_unchanged_entry() {
        assert_eq!(decide(false, Some("GpuPreference=2;"), true), Action::Remove);
        assert_eq!(decide(false, Some(" GpuPreference=2; "), true), Action::Remove);
        // vom Spieler geändert
        assert_eq!(decide(false, Some("GpuPreference=1;"), true), Action::Keep);
        // nie von uns angelegt
        assert_eq!(decide(false, Some("GpuPreference=2;"), false), Action::Keep);
        assert_eq!(decide(false, None, false), Action::Keep);
        assert_eq!(decide(false, None, true), Action::Keep);
    }

    #[test]
    fn value_name_is_the_plain_windows_path() {
        assert_eq!(
            value_name(Path::new(r"C:\Users\Leo\AppData\Roaming\salami\java\zulu21\bin\javaw.exe")).as_deref(),
            Some(r"C:\Users\Leo\AppData\Roaming\salami\java\zulu21\bin\javaw.exe")
        );
        assert_eq!(value_name(Path::new(r"\\?\D:\Spiele\java\bin\javaw.exe")).as_deref(), Some(r"D:\Spiele\java\bin\javaw.exe"));
        assert_eq!(value_name(Path::new("C:/java/bin/javaw.exe")).as_deref(), Some(r"C:\java\bin\javaw.exe"));
        assert_eq!(value_name(Path::new("javaw.exe")), None);
        assert_eq!(value_name(Path::new(r"\\server\share\javaw.exe")), None);
        assert_eq!(value_name(Path::new("/usr/bin/java")), None);
    }

    #[test]
    fn reads_the_value_from_reg_query_output() {
        let output = "\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\DirectX\\UserGpuPreferences\r\n    C:\\java\\bin\\javaw.exe    REG_SZ    GpuPreference=2;\r\n\r\n";
        assert_eq!(parse_reg_query(output).as_deref(), Some("GpuPreference=2;"));
        assert_eq!(parse_reg_query("ERROR: The system was unable to find the specified registry key or value.\r\n"), None);
        assert_eq!(parse_reg_query(""), None);
    }

    #[test]
    fn marker_round_trip() {
        let dir = std::env::temp_dir().join(format!("salami-gpu-test-{}", std::process::id()));
        let marker = dir.join("meta").join("gpu-preference.txt");
        assert!(read_marker(&marker).is_empty());
        let entries = vec![r"C:\a\javaw.exe".to_string(), r"D:\b\java.exe".to_string()];
        write_marker(&marker, &entries);
        assert_eq!(read_marker(&marker), entries);
        write_marker(&marker, &[]);
        assert!(!marker.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
