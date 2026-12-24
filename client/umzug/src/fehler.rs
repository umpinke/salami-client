use salami_core::{Meldung, Sprache};
use std::fmt;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug)]
pub enum Fehler {
    /// Dateien, Eingaben, Speicherplatz, Abbruch
    Kern(salami_core::Fehler),
    Daten(salami_daten::Fehler),
    KeineInstanz {
        ordner: PathBuf,
    },
    VersionUnbekannt,
    LaderUnbekannt {
        name: String,
    },
    Laeuft,
}

impl Fehler {
    pub(crate) fn datei(pfad: &Path, grund: impl fmt::Display) -> Self {
        Self::Kern(salami_core::Fehler::datei(pfad, grund))
    }

    pub(crate) fn ist_abbruch(&self) -> bool {
        matches!(self, Self::Kern(salami_core::Fehler::Abgebrochen))
    }

    /// Feste Kennung für die Oberfläche.
    pub fn code(&self) -> &'static str {
        match self {
            Self::Kern(f) => f.code(),
            Self::Daten(f) => f.code(),
            Self::KeineInstanz { .. } => "keine_instanz",
            Self::VersionUnbekannt => "version_unbekannt",
            Self::LaderUnbekannt { .. } => "lader_unbekannt",
            Self::Laeuft => "spiel_laeuft",
        }
    }

    pub fn meldung(&self, sprache: Sprache) -> Meldung {
        let (de, hilfe_de, en, hilfe_en) = match self {
            Self::Kern(f) => return f.meldung(sprache),
            Self::Daten(f) => return f.meldung(sprache),
            Self::KeineInstanz { ordner } => (
                format!("In „{}“ wurde nichts zum Übernehmen gefunden.", ordner.display()),
                "Wähle den Ordner von Prism, MultiMC, CurseForge, der Modrinth-App oder ATLauncher oder direkt eine Instanz darin.",
                format!("Nothing to import was found in “{}”.", ordner.display()),
                "Pick the folder of Prism, MultiMC, CurseForge, the Modrinth App or ATLauncher, or a single instance inside it.",
            ),
            Self::VersionUnbekannt => (
                "Die Minecraft-Version dieser Instanz ist nicht zu erkennen.".into(),
                "Wähle die Version selbst aus. Nimm die, mit der du zuletzt gespielt hast.",
                "The Minecraft version of this instance could not be determined.".into(),
                "Pick the version yourself. Use the one you played last.",
            ),
            Self::LaderUnbekannt { name } => (
                format!("Den Modloader „{name}“ kennt der Launcher nicht."),
                "Wähle selbst einen Modloader aus oder übernimm die Instanz ohne Mods.",
                format!("The launcher does not know the mod loader “{name}”."),
                "Pick a mod loader yourself or import the instance without mods.",
            ),
            Self::Laeuft => (
                "Diese Instanz läuft gerade.".into(),
                "Beende das Spiel zuerst, sonst könnten Welten beschädigt ankommen.",
                "This instance is running right now.".into(),
                "Close the game first, otherwise worlds could arrive damaged.",
            ),
        };
        let (text, hilfe) = match sprache {
            Sprache::Deutsch => (de, hilfe_de),
            Sprache::Englisch => (en, hilfe_en),
        };
        Meldung {
            text,
            hilfe: hilfe.into(),
        }
    }
}

impl fmt::Display for Fehler {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let m = self.meldung(Sprache::Deutsch);
        write!(f, "{} {}", m.text, m.hilfe)
    }
}

impl std::error::Error for Fehler {}

impl From<salami_core::Fehler> for Fehler {
    fn from(f: salami_core::Fehler) -> Self {
        Self::Kern(f)
    }
}

impl From<salami_daten::Fehler> for Fehler {
    fn from(f: salami_daten::Fehler) -> Self {
        match f {
            salami_daten::Fehler::Kern(f) => Self::Kern(f),
            f => Self::Daten(f),
        }
    }
}
