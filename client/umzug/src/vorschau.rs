use crate::umfang::{Ausgelassen, Bereich, Umfang};
use crate::{Ergebnis, Instanz, Laderangabe};
use salami_core::datei::sha1_hex;
use salami_core::system::freier_platz;
use salami_core::{Abbruch, Sprache};
use salami_daten::modell::Lader;
use salami_daten::Daten;
use serde::Serialize;
use std::fs;
use std::path::Path;
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

/// Bleibt beim Kopieren frei, damit das System weiterläuft.
pub(crate) const RESERVE: u64 = 200_000_000;
/// Feld am Profil, an dem ein zweiter Import derselben Instanz auffällt.
pub(crate) const MERKMAL: &str = "import";

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Vorschau {
    pub instanz: Instanz,
    /// Nur Bereiche, die es gibt
    pub bereiche: Vec<Groesse>,
    pub warnungen: Vec<Warnung>,
    /// Kommt in keinem Fall mit
    pub ausgelassen: Vec<Ausgelassen>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Groesse {
    pub bereich: Bereich,
    pub dateien: usize,
    pub bytes: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Warnung {
    /// Der Import verweigert sich, bis das Spiel beendet ist.
    Laeuft,
    MetadatenKaputt,
    /// Der Spieler muss die Version wählen.
    VersionUnbekannt,
    /// Der Spieler muss einen Lader wählen.
    LaderUnbekannt {
        name: String,
    },
    LaderVersionFehlt {
        lader: Lader,
    },
    /// Laut Launcher ohne Modloader, es liegen aber Mods da.
    ModsOhneLader,
    SchonImportiert {
        profil: String,
    },
    Besonderheiten {
        namen: Vec<String>,
    },
    /// Einträge des Spielordners, die kein Bereich abdeckt
    NichtDabei {
        namen: Vec<String>,
    },
    WenigPlatz {
        noetig: u64,
        frei: u64,
    },
}

impl Warnung {
    pub fn text(&self, sprache: Sprache) -> String {
        let (de, en) = match self {
            Self::Laeuft => (
                "Diese Instanz läuft gerade. Beende das Spiel vor dem Übernehmen.".into(),
                "This instance is running. Close the game before importing.".into(),
            ),
            Self::MetadatenKaputt => (
                "Die Beschreibung der Instanz ist beschädigt. Welten und Dateien lassen sich trotzdem übernehmen.".into(),
                "The description of this instance is damaged. Worlds and files can still be imported.".into(),
            ),
            Self::VersionUnbekannt => (
                "Die Minecraft-Version ist nicht zu erkennen. Wähle sie selbst.".into(),
                "The Minecraft version is unknown. Pick it yourself.".into(),
            ),
            Self::LaderUnbekannt { name } => (
                format!("Den Modloader „{name}“ kennt der Launcher nicht. Wähle selbst einen."),
                format!("The launcher does not know the mod loader “{name}”. Pick one yourself."),
            ),
            Self::LaderVersionFehlt { lader } => (
                format!("Die Version von {lader} fehlt. Es wird die empfohlene benutzt."),
                format!("The version of {lader} is missing. The recommended one will be used."),
            ),
            Self::ModsOhneLader => (
                "Hier liegen Mods, aber die Instanz nennt keinen Modloader. Ohne ihn starten sie nicht.".into(),
                "There are mods here, but the instance has no mod loader. They will not run without one.".into(),
            ),
            Self::SchonImportiert { profil } => (
                format!("Diese Instanz wurde schon als „{profil}“ übernommen."),
                format!("This instance was already imported as “{profil}”."),
            ),
            Self::Besonderheiten { namen } => (
                format!("Diese Zusätze gibt es hier nicht: {}.", namen.join(", ")),
                format!("These extras are not available here: {}.", namen.join(", ")),
            ),
            Self::NichtDabei { namen } => (
                format!("Das kommt nicht mit: {}.", namen.join(", ")),
                format!("This will not be copied: {}.", namen.join(", ")),
            ),
            Self::WenigPlatz { noetig, frei } => {
                let (n, f) = (noetig.div_ceil(1_000_000), frei / 1_000_000);
                (
                    format!("Für alles zusammen fehlt Platz: {n} MB nötig, {f} MB frei."),
                    format!("Not enough space for everything: {n} MB needed, {f} MB free."),
                )
            }
        };
        match sprache {
            Sprache::Deutsch => de,
            Sprache::Englisch => en,
        }
    }
}

pub fn vorschau(daten: &Daten, i: &Instanz, abbruch: &Abbruch) -> Ergebnis<Vorschau> {
    let u = Umfang::lesen(i, abbruch)?;
    let mut bereiche = vec![];
    for bereich in Bereich::ALLE {
        let groessen: Vec<u64> = u
            .posten
            .iter()
            .filter(|p| p.bereich == bereich)
            .filter_map(|p| p.bytes)
            .collect();
        if !groessen.is_empty() {
            bereiche.push(Groesse {
                bereich,
                dateien: groessen.len(),
                bytes: groessen.iter().sum(),
            });
        }
    }

    let mut w = vec![];
    if laeuft(&i.spielordner) {
        w.push(Warnung::Laeuft);
    }
    if i.kaputt {
        w.push(Warnung::MetadatenKaputt);
    }
    if i.minecraft.is_none() {
        w.push(Warnung::VersionUnbekannt);
    }
    match &i.lader {
        Laderangabe::Unbekannt { name } => w.push(Warnung::LaderUnbekannt { name: name.clone() }),
        Laderangabe::Bekannt {
            lader: Lader::Vanilla,
            ..
        } => {
            if bereiche.iter().any(|b| b.bereich == Bereich::Mods) {
                w.push(Warnung::ModsOhneLader);
            }
        }
        Laderangabe::Bekannt {
            lader,
            version: None,
        } => w.push(Warnung::LaderVersionFehlt { lader: *lader }),
        _ => {}
    }
    let kennung = kennung(&i.ordner);
    let profile = daten.profile()?.profile;
    if let Some(p) = profile
        .iter()
        .find(|p| p.weitere.get(MERKMAL).is_some_and(|m| *m == *kennung))
    {
        w.push(Warnung::SchonImportiert {
            profil: p.name.clone(),
        });
    }
    if !i.besonderheiten.is_empty() {
        w.push(Warnung::Besonderheiten {
            namen: i.besonderheiten.clone(),
        });
    }
    if !u.uebrig.is_empty() {
        w.push(Warnung::NichtDabei { namen: u.uebrig });
    }
    let noetig = bereiche.iter().map(|b| b.bytes).sum::<u64>() + RESERVE;
    if let Some(frei) = freier_platz(&daten.ordner.profile).filter(|f| *f < noetig) {
        w.push(Warnung::WenigPlatz { noetig, frei });
    }
    Ok(Vorschau {
        instanz: i.clone(),
        bereiche,
        warnungen: w,
        ausgelassen: u.ausgelassen,
    })
}

/// Der Pfad selbst enthielte oft den Benutzernamen und käme beim Teilen eines Profils mit.
pub(crate) fn kennung(ordner: &Path) -> String {
    let echt = fs::canonicalize(ordner).unwrap_or_else(|_| ordner.into());
    sha1_hex(echt.to_string_lossy().as_bytes())
}

/// Läuft ein Java in diesem Spielordner oder mit ihm als Angabe?
pub(crate) fn laeuft(spielordner: &Path) -> bool {
    let echt = fs::canonicalize(spielordner).unwrap_or_else(|_| spielordner.into());
    let selber = |p: &Path| {
        p == spielordner || p.is_absolute() && fs::canonicalize(p).is_ok_and(|p| p == echt)
    };
    let mut s = System::new();
    s.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing()
            .with_cwd(UpdateKind::Always)
            .with_cmd(UpdateKind::Always),
    );
    let java = |p: &&sysinfo::Process| {
        p.name()
            .to_string_lossy()
            .to_lowercase()
            .starts_with("java")
    };
    s.processes()
        .values()
        .filter(java)
        .any(|p| p.cwd().is_some_and(selber) || p.cmd().iter().any(|a| selber(Path::new(a))))
}
