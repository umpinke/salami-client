use serde::{Deserialize, Serialize};
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use sysinfo::{Disks, Pid, ProcessRefreshKind, ProcessesToUpdate, System};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Betriebssystem {
    Linux,
    Mac,
    Windows,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Bauart {
    X64,
    X86,
    Arm64,
}

/// Rechner aus Sicht der Mojang-Regeln. Die Bauart ist die des benutzten Javas,
/// nicht unbedingt die des Prozessors (Rosetta).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Plattform {
    pub system: Betriebssystem,
    pub bauart: Bauart,
    pub fassung: String,
}

impl Plattform {
    pub fn dieser_rechner() -> Self {
        let system = match std::env::consts::OS {
            "windows" => Betriebssystem::Windows,
            "macos" => Betriebssystem::Mac,
            _ => Betriebssystem::Linux,
        };
        let bauart = match std::env::consts::ARCH {
            "aarch64" => Bauart::Arm64,
            "x86" => Bauart::X86,
            _ => Bauart::X64,
        };
        // Windows nennt als „Kernel“ nur die Buildnummer, die Regeln erwarten 10.0.<Build>.
        let fassung = match system {
            Betriebssystem::Windows => {
                format!("10.0.{}", System::kernel_version().unwrap_or_default())
            }
            _ => System::os_version().unwrap_or_default(),
        };
        Self {
            system,
            bauart,
            fassung,
        }
    }

    pub fn regelname(&self) -> &'static str {
        match self.system {
            Betriebssystem::Linux => "linux",
            Betriebssystem::Mac => "osx",
            Betriebssystem::Windows => "windows",
        }
    }

    pub fn regelbauart(&self) -> &'static str {
        match self.bauart {
            Bauart::X64 => "x86_64",
            Bauart::X86 => "x86",
            Bauart::Arm64 => "arm64",
        }
    }

    pub fn pfadtrenner(&self) -> &'static str {
        if self.system == Betriebssystem::Windows {
            ";"
        } else {
            ":"
        }
    }
}

/// Freier Platz auf dem Datenträger, zu dem der Pfad gehört.
pub fn freier_platz(pfad: &Path) -> Option<u64> {
    let da = pfad.ancestors().find(|p| p.exists())?;
    let da = std::fs::canonicalize(da).ok()?;
    // canonicalize liefert unter Windows \\?\C:\…, die Datenträger heißen C:\
    let text = da.to_string_lossy().trim_start_matches(r"\\?\").to_owned();
    let da = Path::new(&text);
    Disks::new_with_refreshed_list()
        .iter()
        .filter(|d| da.starts_with(d.mount_point()))
        .max_by_key(|d| d.mount_point().as_os_str().len())
        .map(|d| d.available_space())
}

/// Ein AppImage startet den Launcher mit Suchpfaden in den eigenen Inhalt (Bibliotheken, GTK, Python …).
/// Fremde Programme laden damit das Falsche; hier bekommen sie die Umgebung ohne diese Einträge.
pub fn ohne_appimage(befehl: &mut std::process::Command) -> &mut std::process::Command {
    if let Some(inhalt) = std::env::var_os("APPDIR").filter(|_| cfg!(target_os = "linux")) {
        for (name, wert) in bereinigt(Path::new(&inhalt), std::env::vars_os()) {
            match wert {
                Some(w) => befehl.env(name, w),
                None => befehl.env_remove(name),
            };
        }
    }
    befehl
}

/// Alles, was sich ändert: gekürzt oder (ohne Rest) ganz weg
fn bereinigt(
    inhalt: &Path,
    umgebung: impl Iterator<Item = (OsString, OsString)>,
) -> Vec<(OsString, Option<OsString>)> {
    // Setzt das AppImage ohne eigenen Pfad im Wert
    const FEST: [&str; 5] = [
        "APPIMAGE",
        "ARGV0",
        "GST_REGISTRY_REUSE_PLUGIN_SCANNER",
        "GTK_THEME",
        "PYTHONDONTWRITEBYTECODE",
    ];
    umgebung
        .filter_map(|(name, wert)| {
            if FEST.iter().any(|f| name == *f) {
                return Some((name, None));
            }
            let eigen = |p: &PathBuf| p.starts_with(inhalt);
            if !std::env::split_paths(&wert).any(|p| eigen(&p)) {
                return None;
            }
            let rest = std::env::split_paths(&wert).filter(|p| !eigen(p));
            let rest: Vec<_> = rest.filter(|p| !p.as_os_str().is_empty()).collect();
            let rest = std::env::join_paths(rest).ok().filter(|r| !r.is_empty());
            Some((name, rest))
        })
        .collect()
}

/// Prozessnummer plus Startzeit. Nummern werden wiederverwendet, das Paar nicht.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Prozessmarke {
    pub pid: u32,
    pub start: String,
}

impl Prozessmarke {
    pub fn von(pid: u32) -> Option<Self> {
        startzeit(pid).map(|start| Self { pid, start })
    }
    pub fn lebt(&self) -> bool {
        startzeit(self.pid).as_ref() == Some(&self.start)
    }
}

/// Unter Linux Ticks seit dem Hochfahren plus Boot-Kennung: unabhängig von der Uhr.
#[cfg(target_os = "linux")]
fn startzeit(pid: u32) -> Option<String> {
    let stat = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
    let mut felder = stat.rsplit_once(')')?.1.split_whitespace();
    if matches!(felder.next()?, "Z" | "X") {
        return None;
    }
    let ticks = felder.nth(18)?;
    let boot = std::fs::read_to_string("/proc/sys/kernel/random/boot_id").ok()?;
    Some(format!("{}:{ticks}", boot.trim()))
}

#[cfg(not(target_os = "linux"))]
fn startzeit(pid: u32) -> Option<String> {
    let s = einzeln(pid);
    let p = s.process(Pid::from_u32(pid))?;
    (p.status() != sysinfo::ProcessStatus::Zombie).then(|| p.start_time().to_string())
}

fn einzeln(pid: u32) -> System {
    let mut s = System::new();
    s.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[Pid::from_u32(pid)]),
        true,
        ProcessRefreshKind::nothing().with_memory(),
    );
    s
}

pub fn speicher_von(pid: u32) -> Option<u64> {
    einzeln(pid).process(Pid::from_u32(pid)).map(|p| p.memory())
}

/// Bittet um das Ende (oder erzwingt es). `false`: Die Bitte kam nicht an. Vorher unbedingt die Marke prüfen.
pub(crate) fn beenden(pid: u32, hart: bool) -> bool {
    // Ein Signal gibt es unter Windows nicht. Ohne `/F` bittet `taskkill` die Fenster, sich zu schließen, wie das X.
    #[cfg(windows)]
    if !hart {
        use std::os::windows::process::CommandExt;
        let wurzel = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
        let status = std::process::Command::new(Path::new(&wurzel).join(r"System32\taskkill.exe"))
            .args(["/T", "/PID", &pid.to_string()])
            .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status();
        return status.is_ok_and(|s| s.success());
    }
    // Hinter einer Hülle führt das Spiel eine eigene Gruppe an; sonst gibt es keine mit dieser Nummer.
    #[cfg(unix)]
    if let Some(gruppe) = rustix::process::Pid::from_raw(pid as i32) {
        use rustix::process::{kill_process_group, Signal};
        let signal = if hart { Signal::KILL } else { Signal::TERM };
        if kill_process_group(gruppe, signal).is_ok() {
            return true;
        }
    }
    let s = einzeln(pid);
    let Some(p) = s.process(Pid::from_u32(pid)) else {
        return true;
    };
    if hart {
        return p.kill();
    }
    p.kill_with(sysinfo::Signal::Term)
        .unwrap_or_else(|| p.kill())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(unix)]
    #[test]
    fn spiel_erbt_nichts_aus_dem_appimage() {
        let u = [
            ("APPDIR", "/tmp/.mount_x"),
            (
                "LD_LIBRARY_PATH",
                "/tmp/.mount_x/usr/lib/:/tmp/.mount_x/lib/:",
            ),
            ("PATH", "/tmp/.mount_x/usr/bin/:/usr/bin:/bin"),
            ("XDG_DATA_DIRS", "/tmp/.mount_x/usr/share:/usr/share"),
            ("GTK_THEME", "Adwaita:light"),
            ("HOME", "/home/leo"),
            ("DISPLAY", ":0"),
            ("LANG", "/tmp/.mount_xy"),
        ];
        let u = u.map(|(n, w)| (n.into(), w.into())).into_iter();
        let neu = bereinigt(Path::new("/tmp/.mount_x"), u);
        let soll = [
            ("APPDIR", None),
            ("LD_LIBRARY_PATH", None),
            ("PATH", Some("/usr/bin:/bin")),
            ("XDG_DATA_DIRS", Some("/usr/share")),
            ("GTK_THEME", None),
        ];
        assert_eq!(neu, soll.map(|(n, w)| (n.into(), w.map(OsString::from))));
    }

    #[test]
    fn marke_erkennt_fremden_prozess() {
        let ich = Prozessmarke::von(std::process::id()).unwrap();
        assert!(ich.lebt());
        let andere = Prozessmarke {
            start: "frueher:1".into(),
            ..ich
        };
        assert!(!andere.lebt());
    }

    #[test]
    fn platz_auch_fuer_noch_fehlenden_ordner() {
        assert!(freier_platz(Path::new("/tmp/gibt/es/nicht")).unwrap() > 0);
    }
}
