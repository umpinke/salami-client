use serde::{Deserialize, Serialize};
use std::fmt;
use std::io;
use std::path::{Path, PathBuf};

/// Warum nicht aufgenommen oder gespeichert wird. Geht vom Aufnahmeprozess bis in die Oberfläche.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Grund {
    /// Weder Grafikkarte noch Windows bieten einen H.264-Kodierer an.
    KeinKodierer,
    /// Bildschirmaufnahme ist in den Systemeinstellungen nicht erlaubt.
    KeinRecht,
    /// Das System ist zu alt.
    ZuAlt,
    PlatteVoll,
    /// Der Ordner fehlt oder lässt sich nicht beschreiben.
    Ordner,
    /// Es ist noch kein Bild da.
    Leer,
    Pausiert,
    /// Der Aufnahmeprozess ist mehrmals abgestürzt.
    Abgestuerzt,
    Sonstiges,
}

/// Kein Grund, die Aufnahme zu beenden; nur etwas fehlt.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Hinweis {
    /// Ein anderes Programm hat die Taste schon.
    TasteBelegt,
    KeinSpielton,
    KeinMikrofon,
}

#[derive(Debug)]
pub enum Fehler {
    Datei {
        pfad: PathBuf,
        grund: io::Error,
    },
    GibtEsNicht,
    NameBelegt,
    NameUngueltig,
    /// Mit dieser Datei können wir nichts anfangen.
    Unlesbar,
    /// Der gewählte Teil ist zu kurz.
    ZuKurz,
    PlatteVoll,
}

pub type Ergebnis<T> = Result<T, Fehler>;

impl Fehler {
    pub(crate) fn datei(pfad: &Path, e: io::Error) -> Self {
        match e.kind() {
            io::ErrorKind::NotFound => Self::GibtEsNicht,
            io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => Self::PlatteVoll,
            _ => Self::Datei {
                pfad: pfad.into(),
                grund: e,
            },
        }
    }

    /// Feste Kennung für die Oberfläche
    pub fn code(&self) -> &'static str {
        match self {
            Self::Datei { .. } => "datei",
            Self::GibtEsNicht => "gibt_es_nicht",
            Self::NameBelegt => "name_belegt",
            Self::NameUngueltig => "name_ungueltig",
            Self::Unlesbar => "clip_unlesbar",
            Self::ZuKurz => "clip_zu_kurz",
            Self::PlatteVoll => "speicherplatz",
        }
    }

    /// Text und Hilfe
    pub fn meldung(&self, deutsch: bool) -> (&'static str, &'static str) {
        let (de, hilfe_de, en, hilfe_en) = match self {
            Self::Datei { .. } => (
                "Auf die Datei kann nicht zugegriffen werden.",
                "Vielleicht ist der Clip noch in einem anderen Programm offen. Schließe es und versuche es noch einmal.",
                "The file cannot be accessed.",
                "The clip may still be open in another program. Close it and try again.",
            ),
            Self::GibtEsNicht => (
                "Diesen Clip gibt es nicht mehr.",
                "Vielleicht wurde er im Ordner gelöscht oder umbenannt.",
                "This clip no longer exists.",
                "It may have been deleted or renamed in the folder.",
            ),
            Self::NameBelegt => (
                "Einen Clip mit diesem Namen gibt es schon.",
                "Nimm einen anderen Namen.",
                "A clip with this name already exists.",
                "Choose another name.",
            ),
            Self::NameUngueltig => (
                "Dieser Name geht nicht.",
                "Nimm einen kürzeren Namen ohne Sonderzeichen.",
                "This name does not work.",
                "Choose a shorter name without special characters.",
            ),
            Self::Unlesbar => (
                "Dieses Video lässt sich hier nicht schneiden.",
                "Schneiden geht mit MP4-Clips, die der Launcher aufgenommen hat.",
                "This video cannot be cut here.",
                "Cutting works with MP4 clips recorded by the launcher.",
            ),
            Self::ZuKurz => (
                "Der gewählte Teil ist zu kurz.",
                "Lass mindestens eine Sekunde stehen.",
                "The selected part is too short.",
                "Keep at least one second.",
            ),
            Self::PlatteVoll => (
                "Auf der Festplatte ist kein Platz mehr.",
                "Lösche ein paar Clips oder wähle einen anderen Ordner.",
                "There is no space left on the drive.",
                "Delete some clips or choose another folder.",
            ),
        };
        match deutsch {
            true => (de, hilfe_de),
            false => (en, hilfe_en),
        }
    }
}

impl fmt::Display for Fehler {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let (text, hilfe) = self.meldung(true);
        write!(f, "{text} {hilfe}")?;
        match self {
            Self::Datei { pfad, grund } => write!(f, " ({}: {grund})", pfad.display()),
            _ => Ok(()),
        }
    }
}

impl std::error::Error for Fehler {}
