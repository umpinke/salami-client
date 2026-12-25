use salami_core::{Meldung, Sprache};
use salami_inhalte::Handladung;
use std::fmt;
use std::path::PathBuf;

#[derive(Clone, Debug)]
pub enum Fehler {
    Kern(salami_core::Fehler),
    Konto(salami_auth::Fehler),
    Daten(salami_daten::Fehler),
    Inhalte(salami_inhalte::Fehler),
    Umzug(salami_umzug::Fehler),
    Welten(salami_welten::Fehler),
    Dienste(salami_dienste::Fehler),
    /// Der Ordner eines gespielten Profils ist weg. Fragen, dann einen anderen wählen oder mit
    /// [`crate::Startwunsch::ordner_anlegen`] neu anfangen.
    OrdnerFehlt {
        pfad: PathBuf,
    },
    /// Das geht nur ohne laufendes Spiel.
    SpielLaeuft,
    /// Ein Spiel aus dem alten Launcher läuft noch.
    AltesSpielLaeuft,
    /// Der eigene Befehl vor dem Start ist gescheitert.
    Befehl {
        befehl: String,
        grund: String,
    },
    /// Modpack, Skin oder Bild: hat einen eigenen Weg.
    GehoertNichtInsProfil {
        name: String,
    },
    /// Diese Dateien muss der Spieler im Browser laden; danach noch einmal starten.
    VonHand(Vec<Handladung>),
}

impl Fehler {
    pub fn ist_abbruch(&self) -> bool {
        use salami_core::Fehler::Abgebrochen;
        if let Self::Dienste(f) = self {
            return f.ist_abbruch();
        }
        matches!(
            self,
            Self::Kern(Abgebrochen)
                | Self::Konto(salami_auth::Fehler::Abgebrochen)
                | Self::Daten(salami_daten::Fehler::Kern(Abgebrochen))
                | Self::Inhalte(salami_inhalte::Fehler::Kern(Abgebrochen))
                | Self::Umzug(salami_umzug::Fehler::Kern(Abgebrochen))
                | Self::Welten(salami_welten::Fehler::Kern(Abgebrochen))
        )
    }

    /// Feste Kennung für die Oberfläche.
    pub fn code(&self) -> &'static str {
        match self {
            Self::Kern(f) => f.code(),
            Self::Konto(f) => f.code(),
            Self::Daten(f) => f.code(),
            Self::Inhalte(f) => f.code(),
            Self::Umzug(f) => f.code(),
            Self::Welten(f) => f.code(),
            Self::Dienste(f) => f.code(),
            Self::GehoertNichtInsProfil { .. } => "falsches_ziel",
            Self::OrdnerFehlt { .. } => "ordner_fehlt",
            Self::SpielLaeuft => "spiel_laeuft",
            Self::AltesSpielLaeuft => "altes_spiel_laeuft",
            Self::Befehl { .. } => "befehl",
            Self::VonHand(_) => "handladung",
        }
    }

    pub fn meldung(&self, sprache: Sprache) -> Meldung {
        let (de, hilfe_de, en, hilfe_en) = match self {
            Self::Kern(f) => return f.meldung(sprache),
            Self::Daten(f) => return f.meldung(sprache),
            Self::Inhalte(f) => return f.meldung(sprache),
            Self::Umzug(f) => return f.meldung(sprache),
            Self::Welten(f) => return f.meldung(sprache),
            Self::Dienste(f) => return f.meldung(sprache),
            Self::Konto(f) => {
                return Meldung {
                    text: f.text(match sprache {
                        Sprache::Deutsch => salami_auth::Sprache::Deutsch,
                        Sprache::Englisch => salami_auth::Sprache::Englisch,
                    }),
                    hilfe: String::new(),
                }
            }
            Self::OrdnerFehlt { pfad } => (
                format!("Der Ordner „{}“ mit deinen Welten ist nicht da.", pfad.display()),
                "Schließe den Datenträger an, wähle den richtigen Ordner oder fange bewusst mit einem leeren an.",
                format!("The folder “{}” with your worlds is missing.", pfad.display()),
                "Connect the drive, pick the right folder, or deliberately start with an empty one.",
            ),
            Self::SpielLaeuft => (
                "Das geht nicht, solange das Spiel läuft.".into(),
                "Beende das Spiel und versuche es noch einmal.",
                "This is not possible while the game is running.".into(),
                "Close the game and try again.",
            ),
            Self::AltesSpielLaeuft => (
                "Ein Spiel aus dem alten Launcher läuft noch.".into(),
                "Beende es im Spiel und versuche es noch einmal.",
                "A game started by the old launcher is still running.".into(),
                "Quit it from inside the game and try again.",
            ),
            Self::Befehl { befehl, grund } => (
                format!("Dein Befehl vor dem Start ist gescheitert: „{befehl}“ ({grund})."),
                "Korrigiere oder entferne ihn in den Einstellungen unter „Eigene Startbefehle“.",
                format!("Your command before launch failed: “{befehl}” ({grund})."),
                "Fix or remove it in the settings under “Custom launch commands”.",
            ),
            Self::GehoertNichtInsProfil { name } => (
                format!("„{name}“ gehört nicht in ein Profil."),
                "Modpacks öffnest du beim Erstellen eines Profils, Skins auf der Seite „Skins“.",
                format!("“{name}” does not belong into a profile."),
                "Open modpacks when creating a profile and skins on the “Skins” page.",
            ),
            Self::VonHand(l) => (
                format!("{} Dateien musst du selbst von CurseForge laden.", l.len()),
                "Öffne die Links; der Launcher übernimmt die Dateien aus deinem Download-Ordner.",
                format!("You have to download {} files from CurseForge yourself.", l.len()),
                "Open the links; the launcher picks the files up from your downloads folder.",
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

impl From<salami_auth::Fehler> for Fehler {
    fn from(f: salami_auth::Fehler) -> Self {
        Self::Konto(f)
    }
}

impl From<salami_daten::Fehler> for Fehler {
    fn from(f: salami_daten::Fehler) -> Self {
        match f {
            salami_daten::Fehler::OrdnerFehlt { pfad } => Self::OrdnerFehlt { pfad },
            f => Self::Daten(f),
        }
    }
}

impl From<salami_inhalte::Fehler> for Fehler {
    fn from(f: salami_inhalte::Fehler) -> Self {
        Self::Inhalte(f)
    }
}

impl From<salami_umzug::Fehler> for Fehler {
    fn from(f: salami_umzug::Fehler) -> Self {
        Self::Umzug(f)
    }
}

impl From<salami_dienste::Fehler> for Fehler {
    fn from(f: salami_dienste::Fehler) -> Self {
        Self::Dienste(f)
    }
}

impl From<salami_welten::Fehler> for Fehler {
    fn from(f: salami_welten::Fehler) -> Self {
        match f {
            salami_welten::Fehler::Kern(f) => Self::Kern(f),
            f => Self::Welten(f),
        }
    }
}
