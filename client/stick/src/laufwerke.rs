//! Welche Datenträger als Ziel infrage kommen. Festplatten des Rechners sind nie dabei.

use crate::ort::{Stick, DATEN, KENNZEICHEN};
use serde::Serialize;
use std::path::{Path, PathBuf};
use uuid::Uuid;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Laufwerk {
    pub pfad: PathBuf,
    pub name: String,
    pub dateisystem: String,
    pub gesamt: u64,
    pub frei: u64,
    pub schreibgeschuetzt: bool,
    /// FAT32: keine Datei ab 4 GB
    pub bis_4_gb: bool,
    pub vorhanden: Option<Vorhanden>,
    /// So viel belegt jede Datei mindestens.
    #[serde(skip)]
    pub block: u64,
}

/// Ein Salami-Stick, der schon da ist
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Vorhanden {
    pub ordner: PathBuf,
    /// Fassung des Programms für dieses System; `None`: unbekannt oder noch keins
    pub version: Option<String>,
    pub passwort: bool,
    /// Diese Profile sind schon auf dem Stick und bleiben, wie sie sind.
    pub profile: Vec<Uuid>,
}

const FAT: [&str; 5] = ["vfat", "msdos", "fat", "fat16", "fat32"];

fn fertig(pfad: PathBuf, name: String, art: String, platz: (u64, u64), ro: bool) -> Laufwerk {
    let klein = art.to_lowercase();
    Laufwerk {
        vorhanden: vorhanden(&pfad),
        bis_4_gb: FAT.contains(&klein.as_str()),
        // Sticks über 32 GB haben mit exFAT Blöcke von 128 KB.
        block: if klein == "exfat" { 131_072 } else { 32_768 },
        name: match name.is_empty() {
            true => pfad.display().to_string(),
            false => name,
        },
        dateisystem: match klein.as_str() {
            "vfat" | "msdos" => "FAT32".into(),
            "exfat" => "exFAT".into(),
            "ntfs3" | "fuseblk" | "ntfs" => "NTFS".into(),
            _ => art,
        },
        gesamt: platz.0,
        frei: platz.1,
        schreibgeschuetzt: ro,
        pfad,
    }
}

/// Alle angeschlossenen Sticks und Karten, ohne den, von dem der Launcher gerade läuft.
///
/// Der Entwicklungsbau sieht echte Datenträger nie, sondern nur Ordner aus `SALAMI_STICK_LAUFWERKE`
/// (`<Pfad>=<Dateisystem>`, mit `|` getrennt).
pub fn laufwerke(eigener: Option<&Stick>) -> Vec<Laufwerk> {
    let mut l = if cfg!(debug_assertions) {
        let text = std::env::var("SALAMI_STICK_LAUFWERKE").unwrap_or_default();
        nachgebaut(&text)
    } else {
        echte()
    };
    l.retain(|l| eigener.is_none_or(|e| !e.ordner.starts_with(&l.pfad)));
    l.sort_by(|a, b| a.pfad.cmp(&b.pfad));
    l
}

fn nachgebaut(text: &str) -> Vec<Laufwerk> {
    let teile = text.split('|').filter_map(|t| t.split_once('='));
    teile
        .filter(|(p, _)| Path::new(p).is_absolute() && std::fs::read_dir(p).is_ok())
        .map(|(p, art)| einzeln(Path::new(p), art))
        .collect()
}

pub(crate) fn einzeln(pfad: &Path, art: &str) -> Laufwerk {
    let name = pfad.file_name().unwrap_or_default().to_string_lossy();
    let ro = crate::kopie::beschreibbar(pfad).is_err();
    let platz = platz(pfad).unwrap_or((8 << 30, 8 << 30));
    fertig(pfad.to_owned(), name.into(), art.into(), platz, ro)
}

#[cfg(unix)]
fn platz(pfad: &Path) -> Option<(u64, u64)> {
    let s = rustix::fs::statvfs(pfad).ok()?;
    Some((s.f_blocks * s.f_frsize, s.f_bavail * s.f_frsize))
}

#[cfg(not(unix))]
fn platz(_: &Path) -> Option<(u64, u64)> {
    None
}

#[cfg(not(target_os = "linux"))]
fn echte() -> Vec<Laufwerk> {
    let l = sysinfo::Disks::new_with_refreshed_list();
    l.iter()
        .filter(|d| d.is_removable() && d.mount_point() != Path::new("/"))
        .map(|d| {
            fertig(
                d.mount_point().to_owned(),
                d.name().to_string_lossy().into(),
                d.file_system().to_string_lossy().into(),
                (d.total_space(), d.available_space()),
                d.is_read_only(),
            )
        })
        .collect()
}

/// Unter Linux sagt der Kernel, was sich herausnehmen lässt.
#[cfg(target_os = "linux")]
fn echte() -> Vec<Laufwerk> {
    let text = std::fs::read_to_string("/proc/self/mountinfo").unwrap_or_default();
    let punkte = einhaengepunkte(&text);
    let platte = |geraet: &str| -> Option<PathBuf> {
        let echt = Path::new(geraet).canonicalize().ok()?;
        let sys = Path::new("/sys/class/block").join(echt.file_name()?);
        let sys = sys.canonicalize().ok()?;
        // Eine Partition liegt unter ihrer Platte.
        match sys.join("partition").exists() {
            true => sys.parent().map(Path::to_owned),
            false => Some(sys),
        }
    };
    let wechselbar = |p: &Path| {
        std::fs::read_to_string(p.join("removable")).is_ok_and(|t| t.trim() == "1")
            || p.components().any(|t| {
                let t = t.as_os_str().to_string_lossy();
                t.starts_with("usb") || t.starts_with("mmc_host")
            })
    };
    auswaehlen(&punkte, platte, wechselbar)
        .into_iter()
        .filter_map(|p| {
            let name = p.pfad.file_name()?.to_string_lossy().into_owned();
            Some(fertig(
                p.pfad.clone(),
                name,
                p.art.clone(),
                platz(&p.pfad)?,
                p.ro,
            ))
        })
        .collect()
}

#[cfg(target_os = "linux")]
#[derive(Clone, Debug, PartialEq)]
struct Punkt {
    pfad: PathBuf,
    geraet: String,
    art: String,
    ro: bool,
}

/// Zeilen wie `36 25 8:17 / /media/ich/STICK rw,nosuid shared:1 - vfat /dev/sdb1 rw,uid=1000`
#[cfg(target_os = "linux")]
fn einhaengepunkte(text: &str) -> Vec<Punkt> {
    let klar = |t: &str| {
        t.replace("\\040", " ")
            .replace("\\011", "\t")
            .replace("\\134", "\\")
    };
    text.lines()
        .filter_map(|z| {
            let (vorn, hinten) = z.split_once(" - ")?;
            let v: Vec<_> = vorn.split(' ').collect();
            let h: Vec<_> = hinten.split(' ').collect();
            Some(Punkt {
                pfad: klar(v.get(4)?).into(),
                art: (*h.first()?).into(),
                geraet: klar(h.get(1)?),
                ro: [v.get(5)?, h.get(2)?]
                    .iter()
                    .any(|o| o.split(',').any(|o| o == "ro")),
            })
        })
        .collect()
}

/// Nur was der Spieler selbst eingesteckt hat: Der Datenträger ist wechselbar, hängt am üblichen Ort für Sticks,
/// und nichts davon gehört zum System.
#[cfg(target_os = "linux")]
fn auswaehlen(
    alle: &[Punkt],
    platte: impl Fn(&str) -> Option<PathBuf>,
    wechselbar: impl Fn(&Path) -> bool,
) -> Vec<Punkt> {
    let fuer_sticks = |p: &Path| {
        ["/media", "/run/media"]
            .iter()
            .any(|o| p.starts_with(o) && p != Path::new(o))
    };
    let echt = |p: &Punkt| p.geraet.starts_with("/dev/");
    let system: Vec<_> = alle
        .iter()
        .filter(|p| echt(p) && !fuer_sticks(&p.pfad))
        .filter_map(|p| platte(&p.geraet))
        .collect();
    alle.iter()
        .filter(|p| echt(p) && fuer_sticks(&p.pfad))
        .filter(|p| platte(&p.geraet).is_some_and(|d| wechselbar(&d) && !system.contains(&d)))
        .cloned()
        .collect()
}

/// Sucht oben auf dem Datenträger und eine Ebene tiefer; ein Stick darf seinen Ordner anders nennen.
fn vorhanden(laufwerk: &Path) -> Option<Vorhanden> {
    let unter = std::fs::read_dir(laufwerk).ok()?;
    let mut orte: Vec<_> = unter.flatten().map(|e| e.path()).collect();
    orte.sort();
    orte.insert(0, laufwerk.to_owned());
    let ordner = orte
        .into_iter()
        .take(200)
        .find(|o| o.join(KENNZEICHEN).is_file())?;
    let daten = ordner.join(DATEN);
    Some(Vorhanden {
        version: crate::programm::Zettel::lesen(&daten).version_hier(),
        passwort: salami_auth::stick::hat_passwort(&daten).unwrap_or(true),
        profile: crate::erstellen::profile_auf(&daten),
        ordner,
    })
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;

    #[test]
    fn nur_sticks_nie_platten() {
        let text = "\
22 1 8:2 / / rw,relatime shared:1 - ext4 /dev/sda2 rw
23 22 8:1 / /boot/efi rw - vfat /dev/sda1 rw
24 22 8:49 / /mnt/usb-bilder rw - ntfs3 /dev/sdd1 rw
25 22 8:17 / /media/ich/Mein\\040STICK rw,nosuid - vfat /dev/sdb1 rw,uid=1000
26 22 8:33 / /media/ich/daten rw - ext4 /dev/sda3 rw
27 22 8:50 / /media/ich/zweite rw - ntfs3 /dev/sdd2 rw
28 22 8:65 / /run/media/ich/KARTE ro,nosuid - exfat /dev/mmcblk0p1 rw
29 22 8:81 / /media/ich/fest rw - ext4 /dev/sde1 rw
30 22 0:50 / /media/ich/netz rw - cifs //server/x rw
31 22 8:97 / /home rw - ext4 /dev/sdf1 rw";
        let platte = |g: &str| {
            let g = g.strip_prefix("/dev/")?;
            let ende = if g.starts_with("mmc") { 7 } else { 3 };
            Some(PathBuf::from(&g[..ende]))
        };
        // Alles außer sde ist wechselbar, auch die Platte, von der das System läuft.
        let l = auswaehlen(&einhaengepunkte(text), platte, |p| p != Path::new("sde"));
        let da: Vec<_> = l.iter().map(|p| (p.pfad.to_str().unwrap(), p.ro)).collect();
        assert_eq!(
            da,
            [
                ("/media/ich/Mein STICK", false),
                ("/run/media/ich/KARTE", true)
            ]
        );
    }

    #[test]
    fn entwicklungsbau_sieht_keine_echten() {
        assert!(laufwerke(None)
            .iter()
            .all(|l| std::env::var("SALAMI_STICK_LAUFWERKE")
                .is_ok_and(|t| t.contains(&*l.pfad.to_string_lossy()))));
        let t = tempfile::tempdir().unwrap();
        let l = nachgebaut(&format!(
            "{}=vfat|relativ=vfat|/gibt/es/nicht=exfat",
            t.path().display()
        ));
        assert_eq!(
            (l.len(), l[0].bis_4_gb, l[0].dateisystem.as_str()),
            (1, true, "FAT32")
        );
    }
}
