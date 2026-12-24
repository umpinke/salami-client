//! Welche Dateien zu welchem Bereich gehören. Vorschau und Import benutzen dieselbe Liste.

use crate::lesen::ist_ordner;
use crate::{Ergebnis, Instanz, Launcher};
use salami_core::Abbruch;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Bereich {
    Mods,
    Config,
    /// `options.txt` und Verwandte, Serverliste
    Einstellungen,
    Welten,
    /// Ressourcen-, Shader- und Datenpakete
    Pakete,
    Screenshots,
}

/// Protokolle und Beschreibungen der alten Launcher; dass sie fehlen, muss niemand wissen.
const UNWICHTIG: [&str; 5] = [
    "logs",
    "crash-reports",
    "minecraftinstance.json",
    "instance.json",
    "profile.json",
];

impl Bereich {
    pub const ALLE: [Self; 6] = [
        Self::Mods,
        Self::Config,
        Self::Einstellungen,
        Self::Welten,
        Self::Pakete,
        Self::Screenshots,
    ];

    fn von(name: &str) -> Option<Self> {
        Some(match name {
            "mods" => Self::Mods,
            // Skript- und Vorgabeordner, ohne die große Packs nicht richtig laufen
            "config" | "defaultconfigs" | "kubejs" | "scripts" | "openloader" => Self::Config,
            "servers.dat" | "hotbar.nbt" | "command_history.txt" => Self::Einstellungen,
            n if n.starts_with("options") && n.ends_with(".txt") => Self::Einstellungen,
            "saves" => Self::Welten,
            "resourcepacks" | "texturepacks" | "shaderpacks" | "datapacks" => Self::Pakete,
            "screenshots" => Self::Screenshots,
            _ => return None,
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Grund {
    /// Verknüpfungen werden nicht verfolgt.
    Verknuepfung,
    /// Weder Datei noch Ordner
    Sonderdatei,
    NichtLesbar,
    /// Am Ziel gibt es den Namen schon, z. B. weil dort Groß- und Kleinschreibung nicht zählt.
    Doppelt,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Ausgelassen {
    pub pfad: PathBuf,
    pub grund: Grund,
}

pub(crate) struct Posten {
    pub bereich: Bereich,
    pub von: PathBuf,
    /// Relativ zum neuen Spielordner
    pub nach: PathBuf,
    /// `None` bei Ordnern; auch leere kommen mit.
    pub bytes: Option<u64>,
}

#[derive(Default)]
pub(crate) struct Umfang {
    pub posten: Vec<Posten>,
    pub ausgelassen: Vec<Ausgelassen>,
    /// Einträge im Spielordner, die zu keinem Bereich gehören
    pub uebrig: Vec<String>,
}

impl Umfang {
    pub fn lesen(i: &Instanz, abbruch: &Abbruch) -> Ergebnis<Self> {
        let mut u = Self::default();
        let mut offen = vec![];
        match fs::symlink_metadata(&i.spielordner) {
            Ok(m) if m.is_dir() => {}
            Ok(_) => u.auslassen(&i.spielordner, Grund::Verknuepfung),
            Err(_) => return Ok(u),
        }
        if ist_ordner(&i.spielordner) {
            for (name, pfad) in u.eintraege(&i.spielordner) {
                let kurz = name.to_string_lossy().into_owned();
                // Unter Windows und macOS findet das Spiel auch „Mods“.
                let kurz = if cfg!(target_os = "linux") {
                    kurz
                } else {
                    kurz.to_lowercase()
                };
                match Bereich::von(&kurz) {
                    Some(b) => offen.push((b, pfad, PathBuf::from(kurz))),
                    None if i.launcher == Launcher::AtLauncher && kurz == "disabledmods" => {
                        for (name, pfad) in u.eintraege(&pfad) {
                            let mut name = name;
                            name.push(".disabled");
                            offen.push((Bereich::Mods, pfad, Path::new("mods").join(name)));
                        }
                    }
                    None if UNWICHTIG.contains(&&*kurz) => {}
                    None => u.uebrig.push(kurz),
                }
            }
        }
        u.uebrig.sort();
        while let Some((bereich, von, nach)) = offen.pop() {
            if abbruch.is_cancelled() {
                return Err(salami_core::Fehler::Abgebrochen.into());
            }
            if gehoert_dem_launcher(&nach) {
                continue;
            }
            let bytes = match fs::symlink_metadata(&von) {
                Err(_) => {
                    u.auslassen(&von, Grund::NichtLesbar);
                    continue;
                }
                Ok(m) if m.is_dir() => {
                    for (name, pfad) in u.eintraege(&von) {
                        offen.push((bereich, pfad, nach.join(name)));
                    }
                    None
                }
                Ok(m) if m.is_file() => Some(m.len()),
                Ok(m) => {
                    let link = m.file_type().is_symlink();
                    let grund = if link {
                        Grund::Verknuepfung
                    } else {
                        Grund::Sonderdatei
                    };
                    u.auslassen(&von, grund);
                    continue;
                }
            };
            u.posten.push(Posten {
                bereich,
                von,
                nach,
                bytes,
            });
        }
        Ok(u)
    }

    fn auslassen(&mut self, pfad: &Path, grund: Grund) {
        self.ausgelassen.push(Ausgelassen {
            pfad: pfad.into(),
            grund,
        });
    }

    fn eintraege(&mut self, ordner: &Path) -> Vec<(std::ffi::OsString, PathBuf)> {
        let lesen = || -> std::io::Result<Vec<_>> {
            fs::read_dir(ordner)?
                .map(|e| e.map(|e| (e.file_name(), e.path())))
                .collect()
        };
        lesen().unwrap_or_else(|_| {
            self.auslassen(ordner, Grund::NichtLesbar);
            vec![]
        })
    }
}

/// Verwaltungsdateien des alten oder des neuen Launchers. Übernommene würden den neuen täuschen.
/// `session.lock` hält das Spiel unter Windows fest; sie gehört nicht zur Welt.
fn gehoert_dem_launcher(nach: &Path) -> bool {
    let mut teile = nach.iter().map(|t| t.to_string_lossy().to_lowercase());
    let (erster, zweiter) = (teile.next(), teile.next());
    let letzter = nach.file_name().unwrap_or_default();
    let ist = |t: &Option<String>, n: &str| t.as_deref() == Some(n);
    ist(&zweiter, ".index")
        || ist(&erster, "saves") && letzter == "session.lock"
        || ist(&erster, "mods")
            && zweiter.is_some_and(|z| {
                z.starts_with(".salami") || z.starts_with("salami-") && !z.contains(".jar")
            })
}
