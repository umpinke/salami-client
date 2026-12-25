use salami_core::Meldung;
use salami_core::Sprache;
use std::fmt;

/// Codes aus `bruecke/dienste.ts`
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Code {
    /// Freunde oder Quests sind ausgeschaltet.
    DienstAus,
    DienstWeg,
    ZuVieleAnfragen,
    Voll,
    NichtErlaubt,
    GibtEsNicht,
    SchonErledigt,
    ZuGross,
    PasstNicht,
    KeinKonto,
    NeuanmeldungNoetig,
    Abgebrochen,
}

impl Code {
    pub fn name(self) -> &'static str {
        match self {
            Self::DienstAus => "dienst_aus",
            Self::DienstWeg => "dienst_weg",
            Self::ZuVieleAnfragen => "zu_viele_anfragen",
            Self::Voll => "voll",
            Self::NichtErlaubt => "nicht_erlaubt",
            Self::GibtEsNicht => "gibt_es_nicht",
            Self::SchonErledigt => "schon_erledigt",
            Self::ZuGross => "zu_gross",
            Self::PasstNicht => "passt_nicht",
            Self::KeinKonto => "kein_konto",
            Self::NeuanmeldungNoetig => "neuanmeldung_noetig",
            Self::Abgebrochen => "abgebrochen",
        }
    }

    /// Titel und Hilfe, wenn die Stelle nichts Genaueres weiß: deutsch, dann englisch.
    fn vorgabe(self) -> [&'static str; 4] {
        match self {
            Self::DienstAus => [
                "Das ist ausgeschaltet.",
                "Schalte es ein und versuche es noch einmal.",
                "This is turned off.",
                "Turn it on and try again.",
            ],
            Self::DienstWeg => [
                "Der Salami-Server antwortet gerade nicht.",
                "Prüfe deine Internetverbindung und versuche es gleich noch einmal. Spielen geht trotzdem.",
                "The Salami server is not answering right now.",
                "Check your internet connection and try again in a moment. You can still play.",
            ],
            Self::ZuVieleAnfragen => [
                "Das war gerade zu oft.",
                "Warte einen Moment und versuche es dann noch einmal.",
                "That was too often.",
                "Wait a moment, then try again.",
            ],
            Self::Voll => [
                "Beim Salami-Server ist dafür gerade kein Platz.",
                "Versuche es später noch einmal.",
                "The Salami server has no room for this right now.",
                "Try again later.",
            ],
            Self::NichtErlaubt => [
                "Das darfst du nicht.",
                "",
                "You are not allowed to do this.",
                "",
            ],
            Self::GibtEsNicht => [
                "Das gibt es nicht mehr.",
                "",
                "This no longer exists.",
                "",
            ],
            Self::SchonErledigt => ["Das ist schon erledigt.", "", "This is already done.", ""],
            Self::ZuGross => [
                "Die Datei ist zu groß.",
                "Nimm eine kleinere.",
                "The file is too large.",
                "Use a smaller one.",
            ],
            Self::PasstNicht => [
                "Das hat der Salami-Server nicht angenommen.",
                "Prüfe deine Eingabe.",
                "The Salami server did not accept this.",
                "Check your input.",
            ],
            Self::KeinKonto => [
                "Dafür musst du angemeldet sein.",
                "Melde dich mit deinem Minecraft-Konto an.",
                "You have to be signed in for this.",
                "Sign in with your Minecraft account.",
            ],
            Self::NeuanmeldungNoetig => [
                "Deine Anmeldung ist abgelaufen.",
                "Melde dich mit diesem Konto noch einmal an.",
                "Your sign-in has expired.",
                "Sign in to this account again.",
            ],
            Self::Abgebrochen => ["Abgebrochen.", "", "Canceled.", ""],
        }
    }
}

/// Enthält nie ein Token. Was ein Server als Text geschickt hat, steht nur in `technisch`.
#[derive(Clone, Debug)]
pub enum Fehler {
    Dienst(Box<Dienstfehler>),
    /// Dateien, Speicherplatz
    Kern(salami_core::Fehler),
    /// Anmeldung bei Microsoft oder die Kontodatei
    Konto(salami_auth::Fehler),
}

#[derive(Clone, Debug)]
pub struct Dienstfehler {
    pub code: Code,
    /// Titel und Hilfe, deutsch, dann englisch
    pub text: [String; 4],
    /// Sekunden bis zum nächsten Versuch
    pub warten: Option<u64>,
    pub technisch: Option<String>,
}

pub type Ergebnis<T> = Result<T, Fehler>;

impl From<Code> for Fehler {
    fn from(code: Code) -> Self {
        Self::mit(code, code.vorgabe())
    }
}

impl Fehler {
    /// Titel und Hilfe, deutsch, dann englisch
    pub fn mit(code: Code, text: [&str; 4]) -> Self {
        Self::Dienst(Box::new(Dienstfehler {
            code,
            text: text.map(Into::into),
            warten: None,
            technisch: None,
        }))
    }

    pub(crate) fn technisch(mut self, was: impl Into<String>) -> Self {
        if let Self::Dienst(d) = &mut self {
            d.technisch = Some(was.into());
        }
        self
    }

    pub(crate) fn warten(mut self, sekunden: Option<u64>) -> Self {
        if let Self::Dienst(d) = &mut self {
            d.warten = sekunden;
        }
        self
    }

    /// Ersetzt Titel und Hilfe, wenn der Fehler diesen Code hat.
    pub(crate) fn genauer(self, code: Code, text: [&str; 4]) -> Self {
        match self {
            Self::Dienst(d) if d.code == code => Self::Dienst(Box::new(Dienstfehler {
                text: text.map(Into::into),
                ..*d
            })),
            f => f,
        }
    }

    pub fn dienstcode(&self) -> Option<Code> {
        match self {
            Self::Dienst(d) => Some(d.code),
            _ => None,
        }
    }

    pub(crate) fn ist(&self, code: Code) -> bool {
        self.dienstcode() == Some(code)
    }

    pub fn ist_abbruch(&self) -> bool {
        self.ist(Code::Abgebrochen) || matches!(self, Self::Kern(salami_core::Fehler::Abgebrochen))
    }

    pub fn code(&self) -> &'static str {
        match self {
            Self::Dienst(d) => d.code.name(),
            Self::Kern(f) => f.code(),
            Self::Konto(f) => f.code(),
        }
    }

    pub fn meldung(&self, sprache: Sprache) -> Meldung {
        match self {
            Self::Dienst(d) => {
                let ab = match sprache {
                    Sprache::Deutsch => 0,
                    Sprache::Englisch => 2,
                };
                Meldung {
                    text: d.text[ab].clone(),
                    hilfe: d.text[ab + 1].clone(),
                }
            }
            Self::Kern(f) => f.meldung(sprache),
            Self::Konto(f) => Meldung {
                text: f.text(match sprache {
                    Sprache::Deutsch => salami_auth::Sprache::Deutsch,
                    Sprache::Englisch => salami_auth::Sprache::Englisch,
                }),
                hilfe: String::new(),
            },
        }
    }
}

impl fmt::Display for Fehler {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let m = self.meldung(Sprache::Deutsch);
        write!(f, "{} {}", m.text, m.hilfe)?;
        match self {
            Self::Dienst(d) if d.technisch.is_some() => {
                write!(f, " [{}]", d.technisch.as_deref().unwrap_or(""))
            }
            _ => Ok(()),
        }
    }
}

impl std::error::Error for Fehler {}

impl From<salami_core::Fehler> for Fehler {
    fn from(f: salami_core::Fehler) -> Self {
        match f {
            salami_core::Fehler::Abgebrochen => Code::Abgebrochen.into(),
            f => Self::Kern(f),
        }
    }
}

impl From<salami_auth::Fehler> for Fehler {
    fn from(f: salami_auth::Fehler) -> Self {
        use salami_auth::Fehler as A;
        match f {
            A::KeinKonto => Code::KeinKonto.into(),
            A::NeuanmeldungNoetig => Code::NeuanmeldungNoetig.into(),
            A::Abgebrochen => Code::Abgebrochen.into(),
            A::ZuVieleAnfragen => Code::ZuVieleAnfragen.into(),
            f if f.voruebergehend() => {
                let t = |s| f.text(s);
                Self::mit(
                    Code::DienstWeg,
                    [
                        &t(salami_auth::Sprache::Deutsch),
                        "",
                        &t(salami_auth::Sprache::Englisch),
                        "",
                    ],
                )
            }
            f => Self::Konto(f),
        }
    }
}
