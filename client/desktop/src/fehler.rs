//! Fehler, wie die Oberfläche sie bekommt: fertige Texte in der Sprache des Spielers.

use crate::ablage::Ablage;
use salami_core::protokoll::Schwaerzer;
use salami_core::{Meldung, Sprache};
use salami_daten::Risiko;
use salami_inhalte::plattform::Plattform;
use salami_inhalte::Handladung;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use uuid::Uuid;

pub type R<T> = Result<T, Fehler>;

static ENGLISCH: AtomicBool = AtomicBool::new(false);

pub fn sprache() -> Sprache {
    match ENGLISCH.load(Ordering::Relaxed) {
        true => Sprache::Englisch,
        false => Sprache::Deutsch,
    }
}

pub fn sprache_setzen(neu: Sprache) {
    ENGLISCH.store(neu == Sprache::Englisch, Ordering::Relaxed);
}

/// Text in der Sprache des Spielers
pub fn t(de: impl Into<String>, en: impl Into<String>) -> String {
    match sprache() {
        Sprache::Deutsch => de.into(),
        Sprache::Englisch => en.into(),
    }
}

/// Was der Spieler von Hand laden muss. Die Ziele kommen nie aus der Oberfläche zurück, nur die Kennung.
pub static HAND: Ablage<Vec<Handladung>> = Ablage::neu(16);

#[derive(Clone, Debug, Serialize)]
pub struct Handladungen {
    pub hand: Uuid,
    pub dateien: Vec<Handladung>,
}

impl Handladungen {
    pub fn neu(dateien: Vec<Handladung>) -> Option<Self> {
        (!dateien.is_empty()).then(|| Self {
            hand: HAND.merken(dateien.clone()),
            dateien,
        })
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct Fehler {
    pub code: &'static str,
    pub titel: String,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub technisch: Option<String>,
    pub abbruch: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pfad: Option<PathBuf>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub risiken: Option<Vec<Risiko>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hand: Option<Handladungen>,
    /// Sekunden bis zum nächsten Versuch
    #[serde(skip_serializing_if = "Option::is_none")]
    pub warten: Option<u64>,
}

impl Fehler {
    pub fn neu(code: &'static str, titel: String, text: String) -> Self {
        Self {
            code,
            titel,
            text,
            technisch: None,
            abbruch: false,
            pfad: None,
            risiken: None,
            hand: None,
            warten: None,
        }
    }

    fn aus(code: &'static str, m: Meldung, technisch: &dyn std::fmt::Debug) -> Self {
        // Kein Fehler des Kerns enthält Token; der Benutzername in Pfaden muss trotzdem niemand abfotografieren.
        let technisch = Schwaerzer::neu(vec![]).text(&format!("{technisch:?}"));
        if code != "abgebrochen" && code != "bestaetigung_noetig" {
            log::warn!("{code}: {technisch}");
        }
        Self {
            technisch: Some(technisch),
            ..Self::neu(code, m.text, m.hilfe)
        }
    }

    pub fn eingabe(grund: impl Into<salami_core::Grund>) -> Self {
        salami_core::Fehler::Eingabe {
            grund: grund.into(),
        }
        .into()
    }

    pub fn verfallen() -> Self {
        Self::neu(
            "verfallen",
            t(
                "Das ist nicht mehr aktuell.",
                "This is no longer up to date.",
            ),
            t("Fang den Schritt noch einmal an.", "Start this step again."),
        )
    }

    /// Der Spieler hat in der nativen Rückfrage abgelehnt.
    pub fn abgelehnt(risiken: Vec<Risiko>) -> Self {
        Self {
            abbruch: true,
            risiken: Some(risiken),
            ..Self::neu(
                "bestaetigung_noetig",
                t("Nicht geändert.", "Not changed."),
                t(
                    "Du hast die Rückfrage abgelehnt.",
                    "You declined the confirmation.",
                ),
            )
        }
    }

    pub fn system(grund: impl std::fmt::Display) -> Self {
        log::error!("{grund}");
        Self {
            technisch: Some(grund.to_string()),
            ..Self::neu(
                "system",
                t("Das hat nicht geklappt.", "That did not work."),
                t(
                    "Versuche es noch einmal oder starte den Launcher neu.",
                    "Try again or restart the launcher.",
                ),
            )
        }
    }
}

impl From<salami_app_kern::Fehler> for Fehler {
    fn from(f: salami_app_kern::Fehler) -> Self {
        use salami_app_kern::Fehler as F;
        let mut m = f.meldung(sprache());
        // Die Anmeldung liefert einen einzigen Text mit Ursache und Abhilfe.
        if let F::Konto(_) = f {
            m = Meldung {
                text: t("Das Konto macht Probleme.", "There is an account problem."),
                hilfe: m.text,
            };
        }
        let mut raus = Self::aus(f.code(), m, &f);
        raus.abbruch = f.ist_abbruch();
        match f {
            F::OrdnerFehlt { pfad } => raus.pfad = Some(pfad),
            F::Daten(salami_daten::Fehler::BestaetigungNoetig { risiken }) => {
                raus.risiken = Some(risiken);
            }
            F::Dienste(salami_dienste::Fehler::Dienst(d)) => {
                raus.warten = d.warten;
                raus.technisch = d.technisch;
            }
            F::VonHand(l) => {
                raus.technisch = None;
                raus.hand = Handladungen::neu(l);
            }
            _ => {}
        }
        raus
    }
}

macro_rules! ueber_die_app {
    ($($paket:ident),*) => {$(
        impl From<$paket::Fehler> for Fehler {
            fn from(f: $paket::Fehler) -> Self {
                salami_app_kern::Fehler::from(f).into()
            }
        }
    )*};
}
ueber_die_app!(
    salami_core,
    salami_auth,
    salami_daten,
    salami_dienste,
    salami_inhalte,
    salami_umzug,
    salami_welten
);

impl From<salami_neues::Fehler> for Fehler {
    fn from(f: salami_neues::Fehler) -> Self {
        Self::aus(f.code(), f.meldung(sprache()), &f)
    }
}

impl From<salami_clips::Fehler> for Fehler {
    fn from(f: salami_clips::Fehler) -> Self {
        let (text, hilfe) = f.meldung(sprache() == Sprache::Deutsch);
        let m = Meldung {
            text: text.into(),
            hilfe: hilfe.into(),
        };
        Self::aus(f.code(), m, &f)
    }
}

impl From<salami_stick::Fehler> for Fehler {
    fn from(f: salami_stick::Fehler) -> Self {
        use salami_stick::Fehler as F;
        match f {
            F::Kern(f) => f.into(),
            F::Konto(f) => f.into(),
            F::Daten(f) => f.into(),
            f => Self::aus(f.code(), f.meldung(sprache()), &f),
        }
    }
}

#[derive(Debug, Serialize)]
pub struct Plattformfehler {
    pub plattform: Plattform,
    pub fehler: Fehler,
}

pub fn plattformfehler(l: Vec<(Plattform, salami_inhalte::Fehler)>) -> Vec<Plattformfehler> {
    l.into_iter()
        .map(|(plattform, f)| Plattformfehler {
            plattform,
            fehler: f.into(),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use salami_core::Fehler as Kern;
    use serde_json::{json, Value};

    fn form(f: impl Into<Fehler>) -> Value {
        serde_json::to_value(f.into()).unwrap()
    }

    /// Eine einzige Prüfung, weil die Sprache für das ganze Programm gilt.
    #[test]
    fn form_und_sprache() {
        let f = form(salami_daten::Fehler::OrdnerFehlt {
            pfad: "/weg".into(),
        });
        assert_eq!(f["code"], "ordner_fehlt");
        assert_eq!(f["pfad"], "/weg");
        assert_eq!(f["abbruch"], false);
        assert!(f["titel"].as_str().unwrap().contains("nicht da"), "{f}");

        let f = form(salami_inhalte::Fehler::Kern(Kern::Abgebrochen));
        assert_eq!(
            (&f["code"], &f["abbruch"]),
            (&json!("abgebrochen"), &json!(true))
        );
        assert_eq!(
            form(salami_welten::Fehler::Kern(Kern::Abgebrochen))["abbruch"],
            true
        );

        let kind = form(salami_auth::Fehler::Kinderkonto);
        assert_eq!(kind["code"], "kinderkonto");
        assert!(kind["text"].as_str().unwrap().len() > 20);
        for f in [
            form(salami_auth::Fehler::NeuanmeldungNoetig),
            form(Kern::AnmeldungAbgelaufen),
        ] {
            assert_eq!(f["code"], "neuanmeldung_noetig");
        }

        let f = form(salami_daten::Fehler::BestaetigungNoetig {
            risiken: vec![Risiko {
                art: salami_daten::RisikoArt::Java,
                wert: "/x/java".into(),
            }],
        });
        assert_eq!(f["risiken"], json!([{"art": "java", "wert": "/x/java"}]));

        let h = Handladung {
            inhalt: Uuid::nil(),
            titel: "A".into(),
            link: None,
            dateiname: "a.jar".into(),
            groesse: None,
            sha1: "00".into(),
            ziel: "/z/a.jar".into(),
        };
        let f = form(salami_app_kern::Fehler::VonHand(vec![h.clone()]));
        assert_eq!(f["code"], "handladung");
        assert_eq!(f["hand"]["dateien"][0]["dateiname"], "a.jar");
        let marke = serde_json::from_value(f["hand"]["hand"].clone()).unwrap();
        assert_eq!(HAND.holen(marke).unwrap(), [h]);

        sprache_setzen(Sprache::Englisch);
        let f = form(salami_app_kern::Fehler::SpielLaeuft);
        sprache_setzen(Sprache::Deutsch);
        assert!(f["titel"].as_str().unwrap().contains("game is running"));
        assert!(f.get("pfad").is_none() && f.get("hand").is_none());
    }
}
