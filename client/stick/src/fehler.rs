use salami_core::{Meldung, Sprache};
use std::path::{Path, PathBuf};

#[derive(Clone, Debug)]
pub enum Fehler {
    Kern(salami_core::Fehler),
    Konto(salami_auth::Fehler),
    Daten(salami_daten::Fehler),
    /// Inzwischen abgezogen oder nie angeboten
    LaufwerkFehlt,
    Schreibgeschuetzt,
    /// In Bytes
    ZuVoll {
        noetig: u64,
        frei: u64,
    },
    /// Was auf dem Stick steht, ist nicht, was geschrieben wurde.
    Pruefung {
        datei: String,
    },
}

impl Fehler {
    pub(crate) fn datei(pfad: &Path, e: std::io::Error) -> Self {
        match e.kind() {
            std::io::ErrorKind::ReadOnlyFilesystem => Self::Schreibgeschuetzt,
            _ => Self::Kern(salami_core::Fehler::datei(pfad, e)),
        }
    }

    pub fn code(&self) -> &'static str {
        match self {
            Self::Kern(f) => f.code(),
            Self::Konto(f) => f.code(),
            Self::Daten(f) => f.code(),
            Self::LaufwerkFehlt => "stick_weg",
            Self::Schreibgeschuetzt => "stick_schreibgeschuetzt",
            Self::ZuVoll { .. } => "stick_voll",
            Self::Pruefung { .. } => "stick_pruefung",
        }
    }

    pub fn meldung(&self, sprache: Sprache) -> Meldung {
        let gb = |b: &u64| (*b as f64 / 1e9 * 10.0).ceil() / 10.0;
        let m = |de: &str, hde: &str, en: &str, hen: &str| {
            let (text, hilfe) = match sprache {
                Sprache::Deutsch => (de, hde),
                Sprache::Englisch => (en, hen),
            };
            Meldung {
                text: text.into(),
                hilfe: hilfe.into(),
            }
        };
        match self {
            Self::Kern(f) => f.meldung(sprache),
            Self::Daten(f) => f.meldung(sprache),
            Self::Konto(f) => {
                let s = match sprache {
                    Sprache::Deutsch => salami_auth::Sprache::Deutsch,
                    Sprache::Englisch => salami_auth::Sprache::Englisch,
                };
                Meldung {
                    text: f.text(s),
                    hilfe: String::new(),
                }
            }
            Self::LaufwerkFehlt => m(
                "Der Stick ist nicht mehr da.",
                "Steck ihn wieder ein und versuche es noch einmal.",
                "The stick is gone.",
                "Plug it back in and try again.",
            ),
            Self::Schreibgeschuetzt => m(
                "Der Stick ist schreibgeschützt.",
                "Manche Sticks haben dafür einen kleinen Schieber. Sonst nimm einen anderen.",
                "The stick is write-protected.",
                "Some sticks have a small switch for this. Otherwise use a different one.",
            ),
            Self::ZuVoll { noetig, frei } => {
                let (n, f) = (gb(noetig), gb(frei));
                let (nk, fk) = (n.to_string().replace('.', ","), f.to_string().replace('.', ","));
                m(
                    "Auf dem Stick ist zu wenig Platz.",
                    &format!("Nötig sind {nk} GB, frei sind {fk} GB. Nimm weniger mit oder mach auf dem Stick Platz."),
                    "There is not enough space on the stick.",
                    &format!("{n} GB are needed, {f} GB are free. Take less with you or free up space on the stick."),
                )
            }
            Self::Pruefung { datei } => m(
                "Der Stick hat nicht richtig gespeichert.",
                &format!("„{datei}“ kam falsch an. Der Stick ist wahrscheinlich kaputt. Nimm lieber einen anderen."),
                "The stick did not save correctly.",
                &format!("“{datei}” arrived damaged. The stick is probably faulty. Better use a different one."),
            ),
        }
    }

    pub fn ist_abbruch(&self) -> bool {
        self.code() == "abgebrochen"
    }

    /// Verschwand der Stick mittendrin, ist das der eigentliche Grund.
    pub(crate) fn oder_weg(self, laufwerk: &PathBuf) -> Self {
        let datei = matches!(self.code(), "datei" | "datenbank" | "stick_pruefung");
        match datei && std::fs::read_dir(laufwerk).is_err() {
            true => Self::LaufwerkFehlt,
            false => self,
        }
    }
}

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
            salami_daten::Fehler::Kern(k) => Self::Kern(k),
            f => Self::Daten(f),
        }
    }
}
