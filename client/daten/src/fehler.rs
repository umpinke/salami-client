use crate::sicherheit::Risiko;
use salami_core::{Grund, Meldung, Sprache};
use serde::{Deserialize, Serialize};
use std::fmt;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug)]
pub enum Fehler {
    /// Dateien, Eingaben, Abbruch
    Kern(salami_core::Fehler),
    Datenbank {
        grund: String,
    },
    /// Startdialog mit „Zurücksetzen“, siehe [`crate::Daten::zuruecksetzen`].
    DatenbankKaputt,
    DatenbankNeuer,
    DatenbankBesetzt,
    ProfilFehlt,
    EintragKaputt {
        grund: String,
    },
    StandardFest,
    OrdnerFehlt {
        pfad: PathBuf,
    },
    SicherungFehlt,
    /// Erst die native Rückfrage stellen, dann mit [`crate::Bestaetigung`] wiederholen.
    BestaetigungNoetig {
        risiken: Vec<Risiko>,
    },
    AlterLauncherLaeuft,
}

impl Fehler {
    pub(crate) fn datei(pfad: &Path, grund: impl fmt::Display) -> Self {
        Self::Kern(salami_core::Fehler::datei(pfad, grund))
    }
    pub(crate) fn eingabe(grund: impl Into<Grund>) -> Self {
        Self::Kern(salami_core::Fehler::Eingabe {
            grund: grund.into(),
        })
    }

    /// Feste Kennung für die Oberfläche.
    pub fn code(&self) -> &'static str {
        match self {
            Self::Kern(f) => f.code(),
            Self::Datenbank { .. } => "datenbank",
            Self::DatenbankKaputt => "datenbank_kaputt",
            Self::DatenbankNeuer => "datenbank_neuer",
            Self::DatenbankBesetzt => "datenbank_besetzt",
            Self::ProfilFehlt => "profil_fehlt",
            Self::EintragKaputt { .. } => "eintrag_kaputt",
            Self::StandardFest => "standard_fest",
            Self::OrdnerFehlt { .. } => "ordner_fehlt",
            Self::SicherungFehlt => "sicherung_fehlt",
            Self::BestaetigungNoetig { .. } => "bestaetigung_noetig",
            Self::AlterLauncherLaeuft => "alter_launcher_laeuft",
        }
    }

    pub fn meldung(&self, sprache: Sprache) -> Meldung {
        let (de, hilfe_de, en, hilfe_en) = match self {
            Self::Kern(f) => return f.meldung(sprache),
            Self::Datenbank { .. } => (
                "Die Profildaten konnten nicht gelesen oder gespeichert werden.".into(),
                "Prüfe, ob noch Platz frei und der Ordner beschreibbar ist, und versuche es noch einmal.",
                "The profile data could not be read or saved.".into(),
                "Make sure there is free space and the folder is writable, then try again.",
            ),
            Self::DatenbankKaputt => (
                "Die Profildaten sind beschädigt.".into(),
                "Setze sie zurück und hole die letzte Sicherung. Die alte Datei bleibt liegen, deine Welten sind nicht betroffen.",
                "The profile data is damaged.".into(),
                "Reset it and restore the latest backup. The old file is kept and your worlds are not affected.",
            ),
            Self::DatenbankNeuer => (
                "Die Profildaten stammen von einer neueren Fassung des Launchers.".into(),
                "Aktualisiere den Launcher.",
                "The profile data comes from a newer version of the launcher.".into(),
                "Update the launcher.",
            ),
            Self::DatenbankBesetzt => (
                "Die Profildaten werden gerade von einem anderen Programm benutzt.".into(),
                "Warte kurz oder schließe andere Fenster des Launchers.",
                "The profile data is in use by another program.".into(),
                "Wait a moment or close other launcher windows.",
            ),
            Self::ProfilFehlt => (
                "Dieses Profil gibt es nicht mehr.".into(),
                "Aktualisiere die Liste oder sieh im Papierkorb nach.",
                "This profile no longer exists.".into(),
                "Refresh the list or check the trash.",
            ),
            Self::EintragKaputt { .. } => (
                "Dieser Eintrag ist beschädigt.".into(),
                "Stelle ihn aus einer Sicherung wieder her.",
                "This entry is damaged.".into(),
                "Restore it from a backup.",
            ),
            Self::StandardFest => (
                "Standardprofile lassen sich nicht löschen.".into(),
                "Lege eine Kopie an, wenn du ein eigenes Profil möchtest.",
                "Default profiles cannot be deleted.".into(),
                "Make a copy if you want a profile of your own.",
            ),
            Self::OrdnerFehlt { pfad } => (
                format!("Der Ordner „{}“ ist nicht erreichbar.", pfad.display()),
                "Schließe den Datenträger an oder wähle in den Einstellungen einen anderen Ordner.",
                format!("The folder “{}” is not reachable.", pfad.display()),
                "Connect the drive or pick another folder in the settings.",
            ),
            Self::SicherungFehlt => (
                "Diese Sicherung gibt es nicht mehr.".into(),
                "Wähle eine andere aus der Liste.",
                "This backup no longer exists.".into(),
                "Pick another one from the list.",
            ),
            Self::BestaetigungNoetig { .. } => (
                "Diese Änderung kann fremde Programme starten oder andere Ordner benutzen.".into(),
                "Bestätige sie im Fenster, das sich öffnet, aber nur, wenn sie von dir kommt.",
                "This change can start other programs or use other folders.".into(),
                "Confirm it in the window that opens, but only if you made it yourself.",
            ),
            Self::AlterLauncherLaeuft => (
                "Der alte Launcher ändert gerade seine Daten.".into(),
                "Schließe ihn und starte noch einmal.",
                "The old launcher is changing its data right now.".into(),
                "Close it and start again.",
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

impl From<rusqlite::Error> for Fehler {
    fn from(f: rusqlite::Error) -> Self {
        use rusqlite::ErrorCode::*;
        match f.sqlite_error_code() {
            Some(DatabaseCorrupt | NotADatabase) => Self::DatenbankKaputt,
            Some(DatabaseBusy | DatabaseLocked) => Self::DatenbankBesetzt,
            Some(DiskFull) => Self::Kern(salami_core::Fehler::Voll {
                pfad: "salami.db".into(),
            }),
            _ => Self::Datenbank {
                grund: f.to_string(),
            },
        }
    }
}

/// Hinweis in beiden Sprachen.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Text {
    pub de: String,
    pub en: String,
}

pub(crate) fn text(de: impl Into<String>, en: impl Into<String>) -> Text {
    Text {
        de: de.into(),
        en: en.into(),
    }
}
