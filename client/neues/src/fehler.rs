use salami_core::{Meldung, Sprache};
use std::fmt;

#[derive(Clone, Debug)]
pub enum Fehler {
    /// Datei, Platz auf der Platte
    Kern(salami_core::Fehler),
    /// Kein Netz, Frist um, Serverfehler
    DienstWeg {
        grund: String,
    },
    GibtEsNicht {
        adresse: String,
    },
    /// Der Server hat geantwortet, aber Unbrauchbares.
    Antwort {
        grund: String,
    },
    /// Nicht von uns unterschrieben, unterwegs verändert oder falsch ausgezeichnet
    Signatur {
        grund: String,
    },
    Einbau {
        grund: String,
    },
}

impl Fehler {
    /// Feste Kennung für die Oberfläche
    pub fn code(&self) -> &'static str {
        match self {
            Self::Kern(f) => f.code(),
            Self::DienstWeg { .. } => "dienst_weg",
            Self::GibtEsNicht { .. } => "gibt_es_nicht",
            Self::Antwort { .. } => "antwort",
            Self::Signatur { .. } => "signatur",
            Self::Einbau { .. } => "update_einbau",
        }
    }

    pub fn meldung(&self, sprache: Sprache) -> Meldung {
        let (de, hilfe_de, en, hilfe_en) = match self {
            Self::Kern(f) => return f.meldung(sprache),
            Self::DienstWeg { .. } => (
                "Der Update-Server ist nicht erreichbar.",
                "Du kannst normal weiterspielen. Der Launcher versucht es später noch einmal.",
                "The update server cannot be reached.",
                "You can keep playing. The launcher will try again later.",
            ),
            Self::GibtEsNicht { .. } => (
                "Dieses Update gibt es nicht mehr.",
                "Suche noch einmal nach Updates.",
                "This update is no longer available.",
                "Check for updates again.",
            ),
            Self::Antwort { .. } => (
                "Der Update-Server hat etwas Unbrauchbares geantwortet.",
                "Oft steckt ein WLAN mit Anmeldeseite dahinter. Du kannst normal weiterspielen.",
                "The update server sent an unusable answer.",
                "This is often a Wi-Fi login page. You can keep playing.",
            ),
            Self::Signatur { .. } => (
                "Das Update ist nicht echt oder beschädigt.",
                "Es wurde nicht installiert. Du kannst normal weiterspielen.",
                "The update is not genuine or is damaged.",
                "It was not installed. You can keep playing.",
            ),
            Self::Einbau { .. } => (
                "Das Update ließ sich nicht installieren.",
                "Versuche es noch einmal oder lade den Launcher von der Webseite neu. Deine Profile bleiben erhalten.",
                "The update could not be installed.",
                "Try again or download the launcher from the website. Your profiles are kept.",
            ),
        };
        let (text, hilfe) = match sprache {
            Sprache::Deutsch => (de, hilfe_de),
            Sprache::Englisch => (en, hilfe_en),
        };
        Meldung {
            text: text.into(),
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
