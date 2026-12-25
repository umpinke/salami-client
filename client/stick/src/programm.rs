//! Das Programm selbst auf den Stick bringen und dort erneuern. Je System gibt es ein eigenes, sie stören sich nicht.

use crate::kopie::{self, Kopierer};
use crate::ort::LINUX;
use crate::umfang::{Baum, Datei};
use crate::{Ergebnis, Fehler};
use salami_core::Abbruch;
use semver::Version;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

const LIESMICH: &str = include_str!("LIESMICH.txt");
const ZETTEL: &str = "meta/stick.json";

/// Dieser Launcher, wie er gerade läuft
#[derive(Clone, Debug)]
pub struct Programm {
    pub version: String,
    /// AppImage, `.app` oder einzelnes Programm
    pub datei: PathBuf,
    /// Liegt beim AppImage und in der `.app` schon darin.
    pub beilagen: Option<PathBuf>,
}

/// Was der Launcher selbst auf den Stick gelegt hat, je System. Nur das darf er ersetzen.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub(crate) struct Zettel {
    #[serde(default)]
    programme: BTreeMap<String, Fassung>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct Fassung {
    version: String,
    /// Relativ zum Ordner auf dem Stick, mit `/`; dazu die SHA-256
    dateien: BTreeMap<String, String>,
}

pub(crate) fn hier() -> String {
    format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH)
}

impl Zettel {
    pub fn lesen(daten: &Path) -> Self {
        let text = fs::read(daten.join(ZETTEL)).unwrap_or_default();
        serde_json::from_slice(&text).unwrap_or_default()
    }

    pub fn version_hier(&self) -> Option<String> {
        self.programme.get(&hier()).map(|f| f.version.clone())
    }
}

/// Neu geschriebene Dateien, die noch unter einem Zwischennamen liegen
pub(crate) struct Bereit {
    fassung: Fassung,
    wege: Vec<(PathBuf, String)>,
}

impl Programm {
    pub(crate) fn baum(&self, abbruch: &Abbruch) -> Ergebnis<Baum> {
        let mut b = Baum::default();
        let arch = std::env::consts::ARCH;
        let (name, daneben) = if cfg!(windows) {
            (PathBuf::from("Salami Client.exe"), PathBuf::new())
        } else if cfg!(target_os = "macos") {
            ("Salami Client.app".into(), PathBuf::new())
        } else {
            // Mit `.exe`, weil Linux auf FAT32 sonst nichts startet.
            let name = format!("salami-client-{arch}.exe");
            (Path::new(LINUX).join(name), LINUX.into())
        };
        b.lesen(&self.datei, &name, abbruch)?;
        if let Some(o) = &self.beilagen {
            b.lesen(o, &daneben.join("beilagen"), abbruch)?;
        }
        Ok(b)
    }

    /// Muss das Programm auf den Stick? Ein neueres wird nie ersetzt.
    pub(crate) fn noetig(&self, daten: &Path) -> bool {
        let da = Zettel::lesen(daten).version_hier();
        let (da, neu) = (
            da.and_then(|v| Version::parse(&v).ok()),
            Version::parse(&self.version).ok(),
        );
        da.is_none() || da <= neu
    }

    /// Schreibt alles unter Zwischennamen. Was schon genau so da liegt, bleibt.
    pub(crate) fn schreiben(
        &self,
        baum: &Baum,
        ordner: &Path,
        k: &mut Kopierer,
    ) -> Ergebnis<Bereit> {
        let mut b = Bereit {
            fassung: Fassung {
                version: self.version.clone(),
                dateien: BTreeMap::new(),
            },
            wege: vec![],
        };
        for d in &baum.dateien {
            let name = mit_strich(&d.nach);
            let neu = zwischenname(&d.nach);
            entfernen(&ordner.join(&neu))?;
            let zwischen = Datei {
                nach: neu.clone(),
                ..d.clone()
            };
            let summe = k.datei(&zwischen, ordner)?;
            b.wege.push((neu, name.clone()));
            b.fassung.dateien.insert(name, summe);
        }
        let mut texte = vec![("LIESMICH - README.txt".to_owned(), LIESMICH.to_owned())];
        if cfg!(target_os = "linux") {
            let programm = &self.linuxname();
            texte.push((
                format!("{LINUX}/start.sh"),
                format!(
                    "#!/bin/sh\ncd \"$(dirname \"$0\")\" || exit 1\nexec \"./{programm}\" \"$@\"\n"
                ),
            ));
        }
        for (name, text) in texte {
            let neu = zwischenname(Path::new(&name));
            entfernen(&ordner.join(&neu))?;
            let summe = k.text(&text, &ordner.join(&neu))?;
            b.wege.push((neu, name.clone()));
            b.fassung.dateien.insert(name, summe);
        }
        Ok(b)
    }

    fn linuxname(&self) -> String {
        format!("salami-client-{}.exe", std::env::consts::ARCH)
    }
}

fn entfernen(rest: &Path) -> Ergebnis<()> {
    match fs::remove_file(rest) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(Fehler::datei(rest, e)),
        _ => Ok(()),
    }
}

fn mit_strich(p: &Path) -> String {
    let teile: Vec<_> = p.iter().map(|t| t.to_string_lossy()).collect();
    teile.join("/")
}

fn zwischenname(p: &Path) -> PathBuf {
    let name = p.file_name().unwrap_or_default().to_string_lossy();
    p.with_file_name(format!(".salami-neu-{name}"))
}

impl Bereit {
    /// Alles ist geschrieben und geprüft: Namen tauschen. Fremdes wird umbenannt, nie gelöscht.
    pub fn einsetzen(self, ordner: &Path, daten: &Path) -> Ergebnis<()> {
        let mut zettel = Zettel::lesen(daten);
        let unseres: Vec<(String, String)> = zettel
            .programme
            .values()
            .flat_map(|f| f.dateien.clone())
            .collect();
        let gehoert_uns = |name: &str, pfad: &Path| {
            let mut summen = unseres.iter().filter(|(n, _)| n == name).peekable();
            summen.peek().is_some() && {
                let da = kopie::summe(pfad, |_| true).ok();
                summen.any(|(_, s)| Some(s) == da.as_ref())
            }
        };
        for (neu, name) in &self.wege {
            let ziel = ordner.join(name);
            if ziel.exists() && !gehoert_uns(name, &ziel) {
                let gleich =
                    kopie::summe(&ziel, |_| true).ok().as_ref() == self.fassung.dateien.get(name);
                if !gleich {
                    let mut alt = ziel.file_name().unwrap_or_default().to_owned();
                    alt.push(format!(".vorher-{}", crate::zeitstempel()));
                    let alt = ziel.with_file_name(alt);
                    fs::rename(&ziel, &alt).map_err(|e| Fehler::datei(&ziel, e))?;
                }
            }
            let neu = ordner.join(neu);
            fs::rename(&neu, &ziel).map_err(|e| Fehler::datei(&ziel, e))?;
        }
        let alt = zettel.programme.insert(hier(), self.fassung);
        // Mods einer früheren Fassung, die es nicht mehr gibt
        for (name, _) in alt.into_iter().flat_map(|f| f.dateien) {
            let noch = zettel
                .programme
                .values()
                .any(|f| f.dateien.contains_key(&name));
            let pfad = ordner.join(&name);
            if !noch && gehoert_uns(&name, &pfad) {
                let _ = fs::remove_file(pfad);
            }
        }
        let text = serde_json::to_vec_pretty(&zettel).expect("nur Texte");
        Ok(salami_core::datei::schreiben(&daten.join(ZETTEL), &text)?)
    }
}
