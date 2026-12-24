//! Einstellungen, die fremde Programme starten oder fremde Ordner benutzen, brauchen eine Bestätigung.

use crate::modell::{Profil, Spielordner};
use crate::{Ergebnis, Fehler};
use salami_core::argumente::zerlegen;
use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RisikoArt {
    /// Befehl vor, um oder nach dem Spiel
    Befehl,
    Java,
    Javaargument,
    Spielargument,
    Ordner,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Risiko {
    pub art: RisikoArt,
    pub wert: String,
}

pub(crate) fn risiko(art: RisikoArt, wert: impl Into<String>) -> Risiko {
    Risiko {
        art,
        wert: wert.into(),
    }
}

/// Zustimmung des Spielers zu genau den gezeigten Werten. Lässt sich weder kopieren noch einlesen.
#[derive(Debug)]
pub struct Bestaetigung(Vec<Risiko>);

impl Bestaetigung {
    /// `rueckfrage` muss ein natives Fenster zeigen, nie eines der Weboberfläche.
    pub fn erfragen(
        risiken: Vec<Risiko>,
        rueckfrage: impl FnOnce(&[Risiko]) -> bool,
    ) -> Option<Self> {
        rueckfrage(&risiken).then_some(Self(risiken))
    }
}

/// Lässt durch, was schon galt oder bestätigt wurde.
pub(crate) fn pruefen(
    vorher: &[Risiko],
    nachher: Vec<Risiko>,
    bestaetigung: Option<&Bestaetigung>,
) -> Ergebnis<()> {
    let bestaetigt = bestaetigung.map_or(&[][..], |b| &b.0);
    let risiken: Vec<_> = nachher
        .into_iter()
        .filter(|r| !vorher.contains(r) && !bestaetigt.contains(r))
        .collect();
    if risiken.is_empty() {
        Ok(())
    } else {
        Err(Fehler::BestaetigungNoetig { risiken })
    }
}

/// Alles, was an diesem Profil eine Bestätigung braucht.
pub fn profil_risiken(p: &Profil) -> Vec<Risiko> {
    let e = &p.settings;
    let mut raus = java_risiken(&zerlegen(e.custom_jvm_args.as_deref().unwrap_or("")));
    if let (true, Some(java)) = (e.use_custom_java_path, &e.java_path) {
        raus.push(risiko(RisikoArt::Java, java));
    }
    if let Spielordner::Fremder { path } = &p.game_folder {
        raus.push(risiko(RisikoArt::Ordner, path));
    }
    let heikel = ["--gamedir", "--assetsdir", "--tweakclass"];
    let mut args = e.extra_game_args.iter().peekable();
    while let Some(a) = args.next() {
        let name = a.split('=').next().unwrap_or(a).to_ascii_lowercase();
        if heikel.contains(&name.as_str()) {
            let wert = args.peek().filter(|_| !a.contains('='));
            raus.push(risiko(
                RisikoArt::Spielargument,
                wert.map_or(a.clone(), |w| format!("{a} {w}")),
            ));
        }
    }
    raus
}

pub(crate) fn java_risiken(argumente: &[String]) -> Vec<Risiko> {
    argumente
        .iter()
        .filter(|a| !java_harmlos(a))
        .map(|a| risiko(RisikoArt::Javaargument, a))
        .collect()
}

/// Bekannt Harmloses: Speichergrößen, Schalter und Zahlen der virtuellen Maschine, Sprache.
fn java_harmlos(a: &str) -> bool {
    let wort = |t: &str| !t.is_empty() && t.bytes().all(|b| b.is_ascii_alphanumeric());
    if let Some(rest) = a.strip_prefix("-XX:") {
        return match rest.split_once('=') {
            Some((name, wert)) => {
                wort(name) && wort(wert) && wert.starts_with(|c: char| c.is_ascii_digit())
            }
            None => rest.strip_prefix(['+', '-']).is_some_and(wort),
        };
    }
    if let Some(groesse) = ["-Xmx", "-Xms", "-Xmn", "-Xss"]
        .iter()
        .find_map(|p| a.strip_prefix(p))
    {
        return wort(groesse);
    }
    let harmlos = [
        "-Dfile.encoding=",
        "-Duser.language=",
        "-Duser.country=",
        "-Djava.net.preferIPv4Stack=",
    ];
    a == "-server" || harmlos.iter().any(|h| a.starts_with(h))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn javaargumente() {
        for gut in [
            "-Xmx4G",
            "-XX:+UseG1GC",
            "-XX:MaxGCPauseMillis=50",
            "-XX:G1HeapRegionSize=32M",
            "-Dfile.encoding=UTF-8",
        ] {
            assert!(java_harmlos(gut), "{gut}");
        }
        for boese in [
            "-javaagent:x.jar",
            "-agentpath:x",
            "-XX:OnOutOfMemoryError=calc",
            "-XX:OnError=1;calc",
            "-XX:Flags=x",
            "-Xbootclasspath/a:x",
            "@datei",
            "-cp",
            "x.jar",
            "-Dfabric.addMods=x",
            "-Djava.library.path=x",
        ] {
            assert!(!java_harmlos(boese), "{boese}");
        }
    }

    #[test]
    fn bestaetigung_gilt_nur_fuer_das_gezeigte() {
        let r = |w: &str| risiko(RisikoArt::Java, w);
        assert!(Bestaetigung::erfragen(vec![r("a")], |_| false).is_none());
        let b = Bestaetigung::erfragen(vec![r("a")], |_| true);
        assert!(pruefen(&[], vec![r("a")], b.as_ref()).is_ok());
        assert!(pruefen(&[], vec![r("b")], b.as_ref()).is_err());
        assert!(pruefen(&[r("b")], vec![r("b")], None).is_ok());
    }
}
