//! Teilcodes für Profile. Der Server kennt nur eine Beschreibung, nie Dateien (`server/capes/shares.mjs`).

use crate::fehler::{Code, Ergebnis, Fehler};
use crate::netz::{self, Anfrage, Dienst, JSON_HOECHSTENS};
use crate::{name_erlaubt, sauber, Salami, Spieler, Wer};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use uuid::Uuid;

const ZEICHEN: &str = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const HOECHSTENS_LEUTE: usize = 50;
/// So groß darf die Beschreibung beim Server sein.
const BESCHREIBUNG: usize = 512 << 10;

#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "art", rename_all = "snake_case")]
pub enum Freigabe {
    Alle,
    Freunde,
    Leute { namen: Vec<String> },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Freigabeart {
    Alle,
    Freunde,
    Leute,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Codeart {
    Profile,
    Settings,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Teilcode {
    pub code: String,
    pub kind: Codeart,
    pub name: String,
    pub freigabe: Freigabeart,
    pub leute: Vec<Spieler>,
    pub erstellt: i64,
    pub ablauf: i64,
    pub nutzungen: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Codeliste {
    pub codes: Vec<Teilcode>,
    pub hoechstens: u32,
}

/// Eingelöster Code. `profil` ist fremd und muss durch dieselbe Prüfung wie ein Modpack.
pub struct Geteilt {
    pub name: String,
    pub von: Spieler,
    pub profil: Map<String, Value>,
}

#[derive(Deserialize)]
struct Rohspieler {
    uuid: Uuid,
    #[serde(default)]
    name: String,
}

impl Rohspieler {
    fn spieler(self) -> Spieler {
        Spieler {
            uuid: self.uuid,
            name: sauber(&self.name, 16),
        }
    }
}

#[derive(Deserialize)]
struct Rohcode {
    code: String,
    kind: Codeart,
    name: String,
    access: String,
    #[serde(default)]
    people: Vec<Rohspieler>,
    at: String,
    expires: String,
    #[serde(default)]
    uses: u32,
}

impl Rohcode {
    fn lesen(v: &Value) -> Option<Teilcode> {
        let r = Self::deserialize(v).ok()?;
        Some(Teilcode {
            code: schreibweise(&code_lesen(&r.code)?),
            kind: r.kind,
            name: sauber(&r.name, 64),
            freigabe: match r.access.as_str() {
                "everyone" => Freigabeart::Alle,
                "friends" => Freigabeart::Freunde,
                "people" => Freigabeart::Leute,
                _ => return None,
            },
            leute: r
                .people
                .into_iter()
                .take(HOECHSTENS_LEUTE)
                .map(Rohspieler::spieler)
                .collect(),
            erstellt: crate::zeit(&r.at)?,
            ablauf: crate::zeit(&r.expires)?,
            nutzungen: r.uses,
        })
    }
}

/// Acht Zeichen ohne Trennung, oder `None`
pub(crate) fn code_lesen(text: &str) -> Option<String> {
    let c: String = text
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .take(9)
        .collect::<String>()
        .to_ascii_uppercase();
    (c.len() == 8 && c.chars().all(|c| ZEICHEN.contains(c))).then_some(c)
}

fn schreibweise(c: &str) -> String {
    format!("{}-{}", &c[..4], &c[4..])
}

/// Der Server verrät nicht, welches von beidem es ist.
fn unbekannter_code() -> Fehler {
    Fehler::mit(
        Code::GibtEsNicht,
        [
            "Diesen Code gibt es nicht, oder er ist abgelaufen.",
            "Prüfe, ob du ihn richtig abgeschrieben hast. Sonst frage nach einem neuen.",
            "This code does not exist or has expired.",
            "Check that you typed it correctly, or ask for a new one.",
        ],
    )
}

fn freigabe(f: &Freigabe) -> Ergebnis<Map<String, Value>> {
    let v = match f {
        Freigabe::Alle => json!({ "access": "everyone" }),
        Freigabe::Freunde => json!({ "access": "friends" }),
        Freigabe::Leute { namen } => {
            let namen: Vec<&str> = namen.iter().map(|n| n.trim()).collect();
            let anzahl = (1..=HOECHSTENS_LEUTE).contains(&namen.len());
            if !anzahl || !namen.iter().all(|n| name_erlaubt(n)) {
                return Err(Fehler::mit(
                    Code::PasstNicht,
                    [
                        "Diese Namen gehen so nicht.",
                        "Nenne 1 bis 50 Minecraft-Namen.",
                        "These names do not work.",
                        "Enter 1 to 50 Minecraft names.",
                    ],
                ));
            }
            json!({ "access": "people", "people": namen })
        }
    };
    match v {
        Value::Object(o) => Ok(o),
        _ => unreachable!("oben steht immer ein Objekt"),
    }
}

/// 404 heißt beim Anlegen und Ändern der Freigabe: Ein genannter Spieler ist unbekannt.
fn unbekannte_leute(f: Fehler) -> Fehler {
    f.genauer(
        Code::GibtEsNicht,
        [
            "Einer dieser Spieler nutzt den Salami Client nicht.",
            "Prüfe die Namen.",
            "One of these players does not use the Salami Client.",
            "Check the names.",
        ],
    )
    .genauer(
        Code::PasstNicht,
        [
            "Diese Freigabe geht nicht.",
            "Wähle mindestens einen anderen Spieler aus.",
            "This access setting does not work.",
            "Choose at least one other player.",
        ],
    )
}

impl Salami {
    async fn teilen_post(&self, wer: &Wer, weg: &str, inhalt: Value) -> Ergebnis<Value> {
        let i = &self.0;
        // Nur das Anlegen kennt „voll“: 409 bei 20 eigenen Codes.
        let voll = weg.is_empty().then_some(409);
        let r = i.mit_sitzung(wer, Dienst::Capes, JSON_HOECHSTENS, voll, |_| {
            let weg = format!("/v1/shares{weg}");
            i.netz.an(Method::POST, Dienst::Capes, &weg).inhalt(&inhalt)
        });
        netz::auslesen(&i.fuer(wer, r).await?)
    }

    fn teilcode(v: &Value) -> Ergebnis<Teilcode> {
        Rohcode::lesen(v)
            .ok_or_else(|| Fehler::from(Code::DienstWeg).technisch("Teilcode unverständlich"))
    }

    /// `profil`: Beschreibung wie in einem `.salamipack`, ohne Dateien und Pfade
    pub async fn teilen_erstellen(
        &self,
        name: String,
        f: Freigabe,
        profil: Value,
    ) -> Ergebnis<Teilcode> {
        let wer = self.0.wer()?;
        let mut inhalt = freigabe(&f)?;
        let name = sauber(name.trim(), 64);
        if name.trim().is_empty() {
            return Err(Fehler::mit(
                Code::PasstNicht,
                [
                    "Der Name ist leer.",
                    "Gib dem geteilten Profil einen Namen.",
                    "The name is empty.",
                    "Give the shared profile a name.",
                ],
            ));
        }
        let zu_gross = || {
            Fehler::mit(
                Code::ZuGross,
                [
                    "Das Profil ist zu groß zum Teilen.",
                    "Teile ein Profil mit weniger Mods.",
                    "The profile is too large to share.",
                    "Share a profile with fewer mods.",
                ],
            )
        };
        if profil.to_string().len() > BESCHREIBUNG {
            return Err(zu_gross());
        }
        inhalt.insert("kind".into(), json!("profile"));
        inhalt.insert("name".into(), json!(name));
        inhalt.insert("data".into(), profil);
        let r = self.teilen_post(&wer, "", Value::Object(inhalt)).await;
        let v = r.map_err(|f| {
            unbekannte_leute(f).genauer(
                Code::Voll,
                [
                    "Du hast schon 20 Codes.",
                    "Lösche zuerst einen alten.",
                    "You already have 20 codes.",
                    "Delete an old one first.",
                ],
            )
        })?;
        Self::teilcode(&v)
    }

    pub async fn teilen_liste(&self) -> Ergebnis<Codeliste> {
        #[derive(Deserialize)]
        struct Antwort {
            shares: Vec<Value>,
            #[serde(default)]
            max: Option<u32>,
        }
        let i = &self.0;
        let wer = i.wer()?;
        let r = i.mit_sitzung(&wer, Dienst::Capes, JSON_HOECHSTENS, None, |_| {
            i.netz.an(Method::GET, Dienst::Capes, "/v1/shares")
        });
        let a: Antwort = netz::auslesen(&i.fuer(&wer, r).await?)?;
        Ok(Codeliste {
            codes: a
                .shares
                .iter()
                .take(500)
                .filter_map(Rohcode::lesen)
                .collect(),
            hoechstens: a.max.unwrap_or(20),
        })
    }

    pub async fn teilen_aendern(&self, code: String, f: Freigabe) -> Ergebnis<Teilcode> {
        let wer = self.0.wer()?;
        let mut inhalt = freigabe(&f)?;
        let code = code_lesen(&code).ok_or_else(unbekannter_code)?;
        inhalt.insert("code".into(), json!(code));
        let r = self
            .teilen_post(&wer, "/update", Value::Object(inhalt))
            .await;
        // Nur mit Namen kann 404 auch „Spieler unbekannt“ heißen.
        let v = r.map_err(|e| match &f {
            Freigabe::Leute { .. } => unbekannte_leute(e),
            _ if e.ist(Code::GibtEsNicht) => unbekannter_code(),
            _ => e,
        })?;
        Self::teilcode(&v)
    }

    pub async fn teilen_loeschen(&self, code: String) -> Ergebnis<()> {
        let wer = self.0.wer()?;
        let code = code_lesen(&code).ok_or_else(unbekannter_code)?;
        let inhalt = json!({ "code": code });
        match self.teilen_post(&wer, "/delete", inhalt).await {
            // Schon weg ist auch weg.
            Err(f) if !f.ist(Code::GibtEsNicht) => Err(f),
            _ => Ok(()),
        }
    }

    pub async fn teilen_oeffnen(&self, code: String) -> Ergebnis<Geteilt> {
        #[derive(Deserialize)]
        struct Antwort {
            kind: Codeart,
            name: String,
            from: Rohspieler,
            data: Map<String, Value>,
        }
        let wer = self.0.wer()?;
        let code = code_lesen(&code).ok_or_else(unbekannter_code)?;
        let passt_nicht = || {
            Fehler::mit(
                Code::PasstNicht,
                [
                    "Das ist der Code für ein Einstellungsprofil.",
                    "Gib ihn im Spiel ein: Salami-Menü, „Profile“.",
                    "This code is for a settings profile.",
                    "Enter it in the game: Salami menu, “Profiles”.",
                ],
            )
        };
        let inhalt = json!({ "code": code, "kind": "profile" });
        let v =
            self.teilen_post(&wer, "/open", inhalt)
                .await
                .map_err(|f| match f.dienstcode() {
                    Some(Code::GibtEsNicht) => unbekannter_code(),
                    Some(Code::SchonErledigt) => passt_nicht(),
                    _ => f
                        .genauer(
                            Code::NichtErlaubt,
                            [
                                "Dieser Code ist nicht für dich freigegeben.",
                                "Frage den Spieler, der ihn dir gegeben hat.",
                                "This code is not shared with you.",
                                "Ask the player who gave it to you.",
                            ],
                        )
                        .genauer(
                            Code::ZuVieleAnfragen,
                            [
                                "Das waren zu viele falsche Codes.",
                                "Warte ein paar Minuten.",
                                "Those were too many wrong codes.",
                                "Wait a few minutes.",
                            ],
                        ),
                })?;
        let a: Antwort = Antwort::deserialize(&v).map_err(|_| {
            Fehler::from(Code::DienstWeg).technisch("Geteiltes Profil unverständlich")
        })?;
        if a.kind != Codeart::Profile {
            return Err(passt_nicht());
        }
        Ok(Geteilt {
            name: sauber(&a.name, 64),
            von: a.from.spieler(),
            profil: a.data,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schreibweisen() {
        for t in ["ABCD-EFGH", "abcdefgh", " ab cd-ef gh "] {
            assert_eq!(code_lesen(t).as_deref(), Some("ABCDEFGH"), "{t}");
        }
        // Verwechselbare Zeichen kommen nie vor.
        for t in [
            "",
            "ABCD-EFG",
            "ABCD-EFGHJ",
            "ABCD-EFG0",
            "ABCD-EFGI",
            "ÄBCD-EFGH",
        ] {
            assert_eq!(code_lesen(t), None, "{t}");
        }
    }
}
