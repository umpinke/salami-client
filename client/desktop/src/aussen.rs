//! Aufrufe von außen: Befehlszeile, Verknüpfungen, Doppelklick, `salami:`-Links. Alles hier ist verdächtig.

use crate::fehler::t;
use salami_core::argumente::Direktstart;
use salami_daten::modell::Lader;
use std::path::{Path, PathBuf};

pub const HILFE: &str = "\
salami-client [Datei.salamipack]
salami-client launch --profile <Name oder ID> [--world <Ordner> | --server <Adresse>]
salami-client launch --mc <Version> [--loader <Lader>] [--loader-version <Version>]
salami-client --version";

const LAENGE: usize = 500;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Startangaben {
    pub profil: Option<String>,
    pub minecraft: Option<String>,
    pub lader: Option<Lader>,
    pub lader_version: Option<String>,
    pub direkt: Option<Direktstart>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Aufruf {
    /// Nur nach vorn holen. Auch `salami:`-Links, denn für sie gibt es noch keine Ziele.
    Fenster,
    Version,
    Hilfe,
    Paket(PathBuf),
    Start(Startangaben),
}

/// Liest die Argumente ohne den Programmnamen. `ordner` ist der Arbeitsordner des Aufrufers.
pub fn lesen(args: &[String], ordner: &Path) -> Result<Aufruf, String> {
    let Some(erstes) = args.first() else {
        return Ok(Aufruf::Fenster);
    };
    match erstes.as_str() {
        "launch" => return startangaben(&args[1..]).map(Aufruf::Start),
        "--version" | "-V" => return Ok(Aufruf::Version),
        "--help" | "-h" => return Ok(Aufruf::Hilfe),
        // Zusatz des Finders bei älterem macOS
        a if a.starts_with("-psn_") => return Ok(Aufruf::Fenster),
        a if schema(a) => return Ok(Aufruf::Fenster),
        _ => {}
    }
    let unbekannt = || {
        t(
            format!("Mit „{}“ kann der Launcher nichts anfangen.", kurz(erstes)),
            format!("The launcher does not understand “{}”.", kurz(erstes)),
        )
    };
    if args.len() > 1 || erstes.starts_with('-') {
        return Err(unbekannt());
    }
    paket(&ordner.join(erstes))
        .map(Aufruf::Paket)
        .ok_or_else(unbekannt)
}

fn schema(a: &str) -> bool {
    a.get(..7)
        .is_some_and(|s| s.eq_ignore_ascii_case("salami:"))
}

fn kurz(a: &str) -> String {
    a.chars().filter(|c| !c.is_control()).take(80).collect()
}

/// Netzlaufwerke können hängen oder Anmeldedaten verraten.
pub fn netzpfad(pfad: &Path) -> bool {
    let p = pfad.to_string_lossy();
    p.starts_with("\\\\") || p.starts_with("//")
}

/// Nur vorhandene Packdateien auf dem eigenen Rechner
pub fn paket(pfad: &Path) -> Option<PathBuf> {
    let endung = pfad.extension()?.to_str()?.to_ascii_lowercase();
    let passt = ["salamipack", "noriskpack"].contains(&endung.as_str());
    (passt && !netzpfad(pfad) && pfad.is_file()).then(|| pfad.to_owned())
}

fn startangaben(args: &[String]) -> Result<Startangaben, String> {
    let mut raus = Startangaben::default();
    let (mut welt, mut server) = (None, None);
    let mut rest = args.iter();
    while let Some(a) = rest.next() {
        let (name, wert) = match a.split_once('=') {
            Some((n, w)) if n.starts_with("--") => (n, Some(w.to_owned())),
            _ => (a.as_str(), None),
        };
        let unklar =
            |de: &str, en: &str| t(format!("{de}: {}", kurz(a)), format!("{en}: {}", kurz(a)));
        let platz: &mut Option<String> = match name {
            "--profile" | "-p" => &mut raus.profil,
            "--mc" => &mut raus.minecraft,
            "--loader-version" => &mut raus.lader_version,
            "--world" | "-w" => &mut welt,
            "--server" | "-s" => &mut server,
            "--loader" => {
                let w = wert.or_else(|| rest.next().cloned()).unwrap_or_default();
                let l = w.parse::<Lader>();
                raus.lader =
                    Some(l.map_err(|_| unklar("Unbekannter Lader", "Unknown mod loader"))?);
                continue;
            }
            _ => return Err(unklar("Unbekannte Angabe", "Unknown option")),
        };
        let wert = wert.or_else(|| rest.next().filter(|w| !w.starts_with('-')).cloned());
        let wert = wert
            .filter(|w| !w.trim().is_empty() && w.len() <= LAENGE && !w.contains(char::is_control))
            .ok_or_else(|| unklar("Hier fehlt ein Wert", "Missing value"))?;
        if platz.replace(wert).is_some() {
            return Err(unklar("Doppelte Angabe", "Given twice"));
        }
    }
    raus.direkt = match (welt, server) {
        (None, None) => None,
        (Some(w), None) => Some(
            self::welt(&w)
                .ok_or_else(|| t("Das ist kein Weltordner.", "This is not a world folder."))?,
        ),
        (None, Some(s)) => {
            Some(Direktstart::server(&s).map_err(|f| f.meldung(crate::fehler::sprache()).text)?)
        }
        _ => {
            return Err(t(
                "Welt und Server zugleich gehen nicht.",
                "You cannot open a world and a server at once.",
            ))
        }
    };
    if raus.profil.is_none() && raus.minecraft.is_none() {
        return Err(t(
            "Nenne ein Profil (--profile) oder eine Version (--mc).",
            "Name a profile (--profile) or a version (--mc).",
        ));
    }
    Ok(raus)
}

/// Eine Welt ist genau ein Ordner unter `saves`.
pub fn welt(name: &str) -> Option<Direktstart> {
    let p = salami_core::pfade::relativ(name).ok()?;
    (p.components().count() == 1).then(|| Direktstart::Welt(name.into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn l(args: &[&str]) -> Result<Aufruf, String> {
        let args: Vec<String> = args.iter().map(|a| a.to_string()).collect();
        lesen(&args, Path::new("/nirgends"))
    }

    #[test]
    fn startbefehl() {
        let Ok(Aufruf::Start(s)) = l(&[
            "launch",
            "-p",
            "Mein Profil",
            "--server=mc.example.de:25566",
        ]) else {
            panic!()
        };
        assert_eq!(s.profil.as_deref(), Some("Mein Profil"));
        assert_eq!(
            s.direkt,
            Some(Direktstart::Server {
                rechner: "mc.example.de".into(),
                port: Some(25566)
            })
        );
        let Ok(Aufruf::Start(s)) = l(&[
            "launch",
            "--mc",
            "1.21.11",
            "--loader",
            "Fabric",
            "--loader-version",
            "0.19.5",
            "-w",
            "Neue Welt",
        ]) else {
            panic!()
        };
        assert_eq!(s.lader, Some(Lader::Fabric));
        assert_eq!(s.direkt, Some(Direktstart::Welt("Neue Welt".into())));
    }

    #[test]
    fn unsinn_von_aussen() {
        for boese in [
            &["launch"][..],
            &["launch", "--profile"],
            &["launch", "--profile", "--server"],
            &["launch", "-p", "a", "-p", "b"],
            &["launch", "-p", "a\nb"],
            &["launch", "-p", "a", "--java", "/x"],
            &["launch", "-p", "a", "--world", "../../x"],
            &["launch", "-p", "a", "--world", "a/b"],
            &["launch", "-p", "a", "-w", "x", "-s", "y.de"],
            &["launch", "-p", "a", "-s", "x.de --gameDir /y"],
            &["launch", "--mc", "1.21", "--loader", "liteloader"],
            &["--inspect"],
            &["/etc/passwd"],
            &["fehlt.salamipack"],
            &["a.salamipack", "b.salamipack"],
        ] {
            assert!(l(boese).is_err(), "{boese:?}");
        }
        let lang = "x".repeat(LAENGE + 1);
        assert!(l(&["launch", "-p", &lang]).is_err());
    }

    #[test]
    fn links_und_dateien() {
        for a in [&["salami:"][..], &["SALAMI://launch/x"], &["-psn_0_1"], &[]] {
            assert_eq!(l(a), Ok(Aufruf::Fenster));
        }
        let o = tempfile::tempdir().unwrap();
        std::fs::write(o.path().join("P.SalamiPack"), "x").unwrap();
        std::fs::write(o.path().join("p.exe"), "x").unwrap();
        std::fs::create_dir(o.path().join("o.salamipack")).unwrap();
        let l = |n: &str| lesen(&[n.into()], o.path());
        assert_eq!(
            l("P.SalamiPack"),
            Ok(Aufruf::Paket(o.path().join("P.SalamiPack")))
        );
        assert!(l("p.exe").is_err() && l("o.salamipack").is_err());
        assert!(netzpfad(Path::new("\\\\rechner\\x")) && netzpfad(Path::new("//rechner/x")));
    }
}
