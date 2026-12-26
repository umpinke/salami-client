//! Wo die Launcher ihre Instanzen ablegen. Ordner nach den Hilfeseiten der Projekte und den Flathub-Angaben.

use crate::lesen::{self, ist_ordner};
use crate::{atlauncher, curseforge, modrinth, prism};
use crate::{Ergebnis, Fehler, Instanz, Launcher};
use salami_core::system::{Betriebssystem, Plattform};
use salami_core::Abbruch;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

/// Sucht an den üblichen Orten. Ein unlesbarer Ort verhindert die anderen nicht.
pub fn suchen(abbruch: &Abbruch) -> Ergebnis<Vec<Instanz>> {
    let Some(heim) = std::env::home_dir() else {
        return Ok(vec![]);
    };
    let system = Plattform::dieser_rechner().system;
    let umgebung = |n: &str| std::env::var_os(n).map(PathBuf::from);
    orte_durchsuchen(&orte(system, &heim, &umgebung), abbruch)
}

fn orte_durchsuchen(orte: &[PathBuf], abbruch: &Abbruch) -> Ergebnis<Vec<Instanz>> {
    let mut l = vec![];
    for ort in orte.iter().filter(|o| o.is_dir()) {
        match suchen_in(ort, abbruch) {
            Ok(i) => l.extend(i),
            Err(f) if f.ist_abbruch() => return Err(f),
            Err(_) => {}
        }
    }
    Ok(einmalig(l))
}

fn orte(
    system: Betriebssystem,
    heim: &Path,
    umgebung: &dyn Fn(&str) -> Option<PathBuf>,
) -> Vec<PathBuf> {
    let oder = |name: &str, ersatz: &str| {
        let da = umgebung(name).filter(|p| p.is_absolute());
        da.unwrap_or_else(|| heim.join(ersatz))
    };
    let modrinth = ["ModrinthApp", "com.modrinth.theseus"];
    let mut l = vec![
        heim.join("curseforge/minecraft"),
        heim.join("Documents/curseforge/minecraft"),
    ];
    let daten = match system {
        Betriebssystem::Windows => {
            l.push(heim.join("scoop/persist/prismlauncher"));
            l.push(heim.join("scoop/persist/multimc"));
            // Vorgänger der CurseForge-App
            l.push(heim.join("Twitch/Minecraft"));
            l.push(heim.join("Documents/Curse/Minecraft"));
            oder("APPDATA", "AppData/Roaming")
        }
        Betriebssystem::Mac => {
            for programme in ["/Applications".into(), heim.join("Applications")] {
                l.push(programme.join("MultiMC.app/Data"));
                l.push(programme.join("ATLauncher.app/Contents/Java"));
            }
            heim.join("Library/Application Support")
        }
        Betriebssystem::Linux => {
            for (kennung, namen) in [
                (
                    "org.prismlauncher.PrismLauncher",
                    &["PrismLauncher"] as &[&str],
                ),
                ("com.modrinth.ModrinthApp", &modrinth),
                ("com.atlauncher.ATLauncher", &["ATLauncher", "atlauncher"]),
            ] {
                let flatpak = heim.join(".var/app").join(kennung).join("data");
                l.extend(namen.iter().map(|n| flatpak.join(n)));
            }
            oder("XDG_DATA_HOME", ".local/share")
        }
    };
    let namen = [
        "PrismLauncher",
        "MultiMC",
        "multimc",
        "ATLauncher",
        "atlauncher",
    ];
    l.extend(namen.iter().chain(&modrinth).map(|n| daten.join(n)));
    l
}

/// Netzlaufwerke können hängen oder Anmeldedaten verraten.
pub fn netzpfad(pfad: &Path) -> bool {
    let p = pfad.to_string_lossy().replace('/', "\\");
    match p.strip_prefix(r"\\?\").or(p.strip_prefix(r"\\.\")) {
        Some(rest) => rest.to_lowercase().starts_with(r"unc\"),
        None => p.starts_with(r"\\"),
    }
}

/// `ordner` ist der Ordner eines Launchers, sein Instanzordner oder eine einzelne Instanz.
pub fn suchen_in(ordner: &Path, abbruch: &Abbruch) -> Ergebnis<Vec<Instanz>> {
    if !ordner.is_absolute() || netzpfad(ordner) {
        return Err(salami_core::Fehler::Eingabe {
            grund: (
                format!("Der Ordner „{}“ geht hier nicht.", ordner.display()),
                format!("The folder “{}” cannot be used here.", ordner.display()),
            )
                .into(),
        }
        .into());
    }
    // Der gewählte Ordner selbst darf eine Verknüpfung sein, alles darin nicht.
    let ordner = if ist_ordner(ordner) {
        ordner.to_owned()
    } else {
        fs::canonicalize(ordner).map_err(|e| Fehler::datei(ordner, e))?
    };
    let ordner = ordner.as_path();
    let keine = || Fehler::KeineInstanz {
        ordner: ordner.into(),
    };

    let mut l = vec![];
    let art = ordner.ancestors().take(3).find_map(prism_art);
    if let Some(i) = einzeln(ordner, art.unwrap_or(Launcher::MultiMc)) {
        return Ok(vec![i]);
    }
    let ist_modrinth = |o: &Path| o.join("app.db").is_file();
    // Eine Instanz der Modrinth-App oder ihr Ordner `profiles`: Die Angaben stehen weiter oben.
    let profile = ordner.ancestors().take(2).find(|o| o.ends_with("profiles"));
    if let Some(wurzel) = profile.and_then(Path::parent) {
        if ist_modrinth(wurzel) || ordner.join("profile.json").is_file() {
            l = modrinth::lesen(wurzel, abbruch)?;
            l.retain(|i| i.ordner.starts_with(ordner));
            return if l.is_empty() { Err(keine()) } else { Ok(l) };
        }
    }
    let alte_profile = || {
        let profile = fs::read_dir(ordner.join("profiles")).into_iter().flatten();
        profile
            .flatten()
            .any(|e| e.path().join("profile.json").is_file())
    };
    if ist_modrinth(ordner) || alte_profile() {
        l = modrinth::lesen(ordner, abbruch)?;
    }

    let mut sammlungen = vec![ordner.to_owned()];
    sammlungen.extend(["instances", "Instances"].map(|n| ordner.join(n)));
    sammlungen.push(ordner.join("minecraft").join("Instances"));
    sammlungen.extend(verlegt(ordner));
    let art = art.unwrap_or(Launcher::MultiMc);
    for s in sammlungen.iter().filter(|s| ist_ordner(s)) {
        for e in fs::read_dir(s).into_iter().flatten().flatten() {
            if abbruch.is_cancelled() {
                return Err(salami_core::Fehler::Abgebrochen.into());
            }
            if ist_ordner(&e.path()) {
                l.extend(einzeln(&e.path(), art));
            }
        }
    }
    let l = einmalig(l);
    if l.is_empty() {
        Err(keine())
    } else {
        Ok(l)
    }
}

fn einzeln(ordner: &Path, art: Launcher) -> Option<Instanz> {
    prism::lesen(ordner, art)
        .or_else(|| curseforge::lesen(ordner))
        .or_else(|| atlauncher::lesen(ordner))
}

fn prism_art(wurzel: &Path) -> Option<Launcher> {
    let hat = |n: &str| wurzel.join(n).is_file();
    if hat("prismlauncher.cfg") {
        Some(Launcher::Prism)
    } else {
        hat("multimc.cfg").then_some(Launcher::MultiMc)
    }
}

/// In den Einstellungen gewählter Instanzordner
fn verlegt(wurzel: &Path) -> Option<PathBuf> {
    let cfg = ["prismlauncher.cfg", "multimc.cfg"]
        .iter()
        .find_map(|n| lesen::text(&wurzel.join(n)))?;
    let ordner = lesen::ini(&cfg).remove("instancedir")?;
    let ordner = PathBuf::from(ordner);
    (!netzpfad(&ordner)).then(|| wurzel.join(ordner))
}

/// Derselbe Ordner kann auf mehreren Wegen gefunden werden.
fn einmalig(mut l: Vec<Instanz>) -> Vec<Instanz> {
    let mut gesehen = HashSet::new();
    l.retain(|i| gesehen.insert(fs::canonicalize(&i.ordner).unwrap_or_else(|_| i.ordner.clone())));
    l.sort_by_cached_key(|i| (i.launcher as u8, i.name.to_lowercase()));
    l
}

#[cfg(test)]
mod tests {
    use super::*;

    // „/daten“ ist unter Windows kein vollständiger Pfad.
    #[cfg(unix)]
    #[test]
    fn uebliche_orte() {
        let heim = Path::new("/heim");
        let hat = |system, umgebung: &dyn Fn(&str) -> Option<PathBuf>, ort: &str| {
            orte(system, heim, umgebung).contains(&PathBuf::from(ort))
        };
        let leer = |_: &str| None;
        for ort in [
            "/heim/.local/share/PrismLauncher",
            "/heim/.local/share/multimc",
            "/heim/.var/app/org.prismlauncher.PrismLauncher/data/PrismLauncher",
            "/heim/.var/app/com.modrinth.ModrinthApp/data/ModrinthApp",
            "/heim/Documents/curseforge/minecraft",
        ] {
            assert!(hat(Betriebssystem::Linux, &leer, ort), "{ort}");
        }
        let xdg = |n: &str| (n == "XDG_DATA_HOME").then(|| "/daten".into());
        assert!(hat(Betriebssystem::Linux, &xdg, "/daten/ModrinthApp"));
        let krumm = |_: &str| Some("relativ".into());
        assert!(hat(
            Betriebssystem::Linux,
            &krumm,
            "/heim/.local/share/ATLauncher"
        ));
        assert!(hat(
            Betriebssystem::Windows,
            &leer,
            "/heim/AppData/Roaming/PrismLauncher"
        ));
        assert!(hat(
            Betriebssystem::Mac,
            &leer,
            "/heim/Library/Application Support/ModrinthApp"
        ));
    }

    #[test]
    fn netzpfade() {
        for ja in [r"\\server\x", "//server/x", r"\\?\UNC\server\x"] {
            assert!(netzpfad(Path::new(ja)), "{ja}");
        }
        for nein in [r"C:\x", "/x", r"\\?\C:\x"] {
            assert!(!netzpfad(Path::new(nein)), "{nein}");
        }
    }

    #[test]
    fn ein_schlechter_ort_stoert_nicht() {
        let t = tempfile::tempdir().unwrap();
        let (leer, gut) = (t.path().join("leer"), t.path().join("gut"));
        fs::create_dir_all(&leer).unwrap();
        fs::create_dir_all(gut.join("Instances/a")).unwrap();
        fs::write(gut.join("Instances/a/minecraftinstance.json"), "{}").unwrap();
        let fehlt = t.path().join("fehlt");
        let l = orte_durchsuchen(&[leer, fehlt, gut.clone(), gut], &Abbruch::new()).unwrap();
        assert_eq!(l.len(), 1);
        assert!(l[0].kaputt);
    }
}
