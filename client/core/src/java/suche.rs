//! Java auf dem Rechner finden: vom Launcher geladenes, `JAVA_HOME`, `PATH` und übliche Orte.

use super::{befragen, programm_in, Angaben};
use crate::datei::im_hintergrund;
use crate::system::{Bauart, Betriebssystem, Plattform};
use crate::Kern;
use futures_util::stream::{self, StreamExt};
use serde::Serialize;
use std::collections::HashSet;
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::time::{timeout, timeout_at, Instant};

const ORTE_FRIST: Duration = Duration::from_secs(5);
/// Beim ersten Mal muss die Platte Java erst lesen, das dauert auf Festplatten über 5 s.
const EINZELN: Duration = Duration::from_secs(20);
const GESAMT: Duration = Duration::from_secs(40);
const GLEICHZEITIG: usize = 4;
const HOECHSTENS: usize = 100;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Herkunft {
    Launcher,
    /// Aus `JAVA_HOME` oder `PATH`
    Umgebung,
    /// An einem üblichen Ort
    System,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Fund {
    pub programm: PathBuf,
    pub version: String,
    pub haupt: u32,
    pub bauart: Bauart,
    pub bit64: bool,
    pub herkunft: Herkunft,
}

/// Wo gesucht wird. Jeder Ort ist selbst ein Java-Ordner oder enthält welche.
#[derive(Clone, Debug, Default)]
struct Orte {
    launcher: PathBuf,
    java_home: Option<PathBuf>,
    pfad: Vec<PathBuf>,
    system: Vec<PathBuf>,
}

impl Kern {
    /// Neueste zuerst. Was sich nicht meldet oder kein Java ist, fehlt.
    pub async fn java_suchen(&self) -> Vec<Fund> {
        let umgebung = |n: &str| std::env::var_os(n);
        let system = Plattform::dieser_rechner().system;
        suchen(orte(self.ordner.java(), system, umgebung), EINZELN).await
    }
}

fn orte(
    launcher: PathBuf,
    system: Betriebssystem,
    umgebung: impl Fn(&str) -> Option<OsString>,
) -> Orte {
    let ordner = |n: &str| umgebung(n).map(PathBuf::from).filter(|p| brauchbar(p));
    let heim = ordner(match system {
        Betriebssystem::Windows => "USERPROFILE",
        _ => "HOME",
    });
    let mut orte: Vec<PathBuf> = match system {
        Betriebssystem::Linux => [
            "/usr/lib/jvm",
            "/usr/lib64/jvm",
            "/usr/lib32/jvm",
            "/usr/local/lib/jvm",
            "/usr/java",
            "/usr/local/java",
            "/opt",
            "/opt/java",
            "/opt/jdks",
        ]
        .map(PathBuf::from)
        .into(),
        Betriebssystem::Mac => [
            "/Library/Java/JavaVirtualMachines",
            "/Library/Internet Plug-Ins/JavaAppletPlugin.plugin",
            "/opt/homebrew/opt",
            "/usr/local/opt",
        ]
        .map(PathBuf::from)
        .into(),
        Betriebssystem::Windows => {
            let lokal = ordner("LOCALAPPDATA").map(|l| l.join("Programs"));
            let hersteller = [
                "Java",
                "Eclipse Adoptium",
                "Eclipse Foundation",
                "AdoptOpenJDK",
                "Microsoft",
                "Zulu",
                "BellSoft",
                "Amazon Corretto",
                "Semeru",
                "RedHat",
                "OpenJDK",
            ];
            [
                ordner("ProgramFiles"),
                ordner("ProgramW6432"),
                ordner("ProgramFiles(x86)"),
                lokal,
            ]
            .into_iter()
            .flatten()
            .flat_map(|o| hersteller.map(|h| o.join(h)))
            .collect()
        }
    };
    if let Some(h) = &heim {
        // IntelliJ und SDKMAN
        orte.extend([h.join(".jdks"), h.join(".sdkman/candidates/java")]);
        if system == Betriebssystem::Mac {
            orte.push(h.join("Library/Java/JavaVirtualMachines"));
        }
    }
    Orte {
        launcher,
        java_home: ordner("JAVA_HOME"),
        pfad: umgebung("PATH")
            .map(|p| std::env::split_paths(&p).filter(|p| brauchbar(p)).collect())
            .unwrap_or_default(),
        system: orte,
    }
}

/// Netzlaufwerke können ewig hängen.
fn brauchbar(p: &Path) -> bool {
    let text = p.to_string_lossy();
    p.is_absolute() && !text.starts_with(r"\\") && !text.starts_with("//")
}

fn unterordner(o: &Path) -> Vec<PathBuf> {
    let mut l: Vec<PathBuf> = fs::read_dir(o)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .take(1000)
        .collect();
    l.sort();
    l
}

/// Programme, die Java sein könnten, jedes einmal. Der erste Fund bestimmt die Herkunft.
fn kandidaten(o: &Orte) -> Vec<(PathBuf, Herkunft)> {
    let mut l = vec![];
    for ordner in unterordner(&o.launcher) {
        // Fassungen von Mojang gelten erst mit dieser Marke als vollständig.
        let halb = ordner
            .file_name()
            .is_some_and(|n| n.to_string_lossy().starts_with("mojang-"))
            && !ordner.join(".fertig").exists();
        if !halb {
            let mut da = programm_in(&ordner).into_iter().collect::<Vec<_>>();
            da.extend(
                unterordner(&ordner)
                    .iter()
                    .filter(|u| u.extension().is_none_or(|e| e != "neu" && e != "alt"))
                    .filter_map(|u| programm_in(u)),
            );
            l.extend(da.into_iter().map(|p| (p, Herkunft::Launcher)));
        }
    }
    l.extend(
        o.java_home
            .iter()
            .filter_map(|h| Some((programm_in(h)?, Herkunft::Umgebung))),
    );
    for ordner in &o.pfad {
        // Unter macOS ist das nur ein Platzhalter, der ein Fenster „Java installieren“ öffnet.
        if cfg!(target_os = "macos") && ordner == Path::new("/usr/bin") {
            continue;
        }
        let p = ordner.join(if cfg!(windows) { "javaw.exe" } else { "java" });
        if p.is_file() {
            l.push((aufgeloest(p), Herkunft::Umgebung));
        }
    }
    for ort in &o.system {
        let mut hier = vec![ort.clone()];
        hier.extend(unterordner(ort));
        for h in hier {
            // Homebrew legt das Bündel eine Ebene tiefer.
            let p = programm_in(&h).or_else(|| programm_in(&h.join("libexec/openjdk.jdk")));
            l.extend(p.map(|p| (p, Herkunft::System)));
        }
    }
    let mut gesehen = HashSet::new();
    l.retain(|(p, _)| gesehen.insert(p.canonicalize().unwrap_or_else(|_| p.clone())));
    l.truncate(HOECHSTENS);
    l
}

/// Im `PATH` stehen meist Verknüpfungen; ihr Ziel sagt mehr und überlebt eine Umstellung.
fn aufgeloest(p: PathBuf) -> PathBuf {
    match cfg!(windows) {
        // Dort käme die Schreibweise `\\?\C:\…` heraus.
        true => p,
        false => p.canonicalize().unwrap_or(p),
    }
}

async fn suchen(o: Orte, einzeln: Duration) -> Vec<Fund> {
    let ende = Instant::now() + GESAMT;
    let sammeln = im_hintergrund(move || Ok(kandidaten(&o)));
    let Ok(Ok(kandidaten)) = timeout(ORTE_FRIST, sammeln).await else {
        return vec![];
    };
    let fragen = kandidaten
        .into_iter()
        .map(|(programm, herkunft)| async move {
            let Angaben {
                version,
                haupt,
                bauart,
            } = befragen(&programm, einzeln).await.ok()?;
            Some(Fund {
                programm,
                version,
                haupt,
                bauart,
                bit64: bauart != Bauart::X86,
                herkunft,
            })
        });
    let mut antworten = stream::iter(fragen).buffer_unordered(GLEICHZEITIG);
    let mut funde = vec![];
    // Ist die Zeit um, zählt, was bis dahin da ist.
    while let Ok(Some(f)) = timeout_at(ende, antworten.next()).await {
        funde.extend(f);
    }
    funde.sort_by(|a: &Fund, b| {
        (b.haupt, a.herkunft as u8, &a.programm).cmp(&(a.haupt, b.herkunft as u8, &b.programm))
    });
    funde
}

#[cfg(test)]
mod tests {
    #[cfg(unix)]
    use super::*;

    // „/h“ ist unter Windows kein vollständiger Pfad.
    #[cfg(unix)]
    #[test]
    fn orte_je_system() {
        let u = |paare: &'static [(&str, &str)]| {
            move |n: &str| {
                let da = paare.iter().find(|(k, _)| *k == n);
                da.map(|(_, w)| OsString::from(w))
            }
        };
        let o = orte(
            "/l".into(),
            Betriebssystem::Linux,
            u(&[
                ("HOME", "/h"),
                ("JAVA_HOME", "//rechner/java"),
                ("PATH", "/a:relativ::/b"),
            ]),
        );
        assert_eq!(o.java_home, None, "kein Netzlaufwerk");
        assert_eq!(o.pfad, [Path::new("/a"), Path::new("/b")]);
        assert!(o.system.contains(&"/usr/lib/jvm".into()) && o.system.contains(&"/h/.jdks".into()));
        let o = orte("/l".into(), Betriebssystem::Mac, u(&[("HOME", "/h")]));
        assert!(o
            .system
            .contains(&"/h/Library/Java/JavaVirtualMachines".into()));
        let o = orte(
            "/l".into(),
            Betriebssystem::Windows,
            u(&[("ProgramFiles", "/P")]),
        );
        assert!(o.system.contains(&"/P/Eclipse Adoptium".into()));
    }

    #[cfg(unix)]
    fn java(bin: &Path, skript: &str) {
        use std::os::unix::fs::PermissionsExt;
        fs::create_dir_all(bin.parent().unwrap()).unwrap();
        fs::write(bin, format!("#!/bin/sh\n{skript}\n")).unwrap();
        fs::set_permissions(bin, fs::Permissions::from_mode(0o755)).unwrap();
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn findet_jedes_einmal() {
        let t = tempfile::tempdir().unwrap();
        let o = t.path();
        let sagt = |v: &str, a: &str| {
            format!("echo '  java.version = {v}' >&2; echo '  os.arch = {a}' >&2")
        };
        let mojang = o.join("l/mojang-java-runtime-delta-linux");
        java(&mojang.join("bin/java"), &sagt("21.0.7", "amd64"));
        fs::write(mojang.join(".fertig"), "").unwrap();
        java(
            &o.join("l/mojang-halb-linux/bin/java"),
            &sagt("25", "amd64"),
        );
        java(
            &o.join("l/adoptium-17/x64/bin/java"),
            &sagt("17.0.2", "amd64"),
        );
        java(&o.join("jvm/alt/bin/java"), &sagt("1.8.0_202", "i386"));
        java(&o.join("jvm/kein-java/bin/java"), "echo hallo");
        java(&o.join("jvm/haengt/bin/java"), "exec sleep 60");
        fs::create_dir_all(o.join("pfad")).unwrap();
        std::os::unix::fs::symlink(o.join("jvm/alt/bin/java"), o.join("pfad/java")).unwrap();
        let beginn = std::time::Instant::now();
        let orte = Orte {
            launcher: o.join("l"),
            java_home: Some(mojang),
            pfad: vec![o.join("pfad"), o.join("fehlt")],
            system: vec![o.join("jvm"), o.join("fehlt")],
        };
        let funde = suchen(orte, Duration::from_secs(5)).await;
        assert!(beginn.elapsed() < Duration::from_secs(15));
        let kurz: Vec<_> = funde
            .iter()
            .map(|f| (f.version.as_str(), f.haupt, f.bit64, f.herkunft))
            .collect();
        assert_eq!(
            kurz,
            [
                ("21.0.7", 21, true, Herkunft::Launcher),
                ("17.0.2", 17, true, Herkunft::Launcher),
                ("1.8.0_202", 8, false, Herkunft::Umgebung),
            ]
        );
        assert!(funde[2].programm.ends_with("jvm/alt/bin/java"), "aufgelöst");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn langsames_java_fehlt_nicht() {
        let t = tempfile::tempdir().unwrap();
        java(
            &t.path().join("jvm/kalt/bin/java"),
            "sleep 6; echo '  java.version = 21.0.7' >&2; echo '  os.arch = amd64' >&2",
        );
        let orte = Orte {
            system: vec![t.path().join("jvm")],
            ..Default::default()
        };
        assert_eq!(suchen(orte, EINZELN).await.len(), 1);
    }
}
